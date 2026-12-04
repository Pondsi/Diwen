// bench-serve.mjs —— 字义服务的压测基线
//
// 用法：
//   node scripts/bench-serve.mjs [--port 0] [--duration 3000] [--concurrency 8] [--repeat 3] [--json] [--out f.json]
//
// 四个场景分别量：
//   char-hot    20 个常用字轮转（全部命中 LRU）
//   char-cold   500 个不同字各请求一次（全部未命中）
//   find-hot    5 条固定检索查询轮转（命中）
//   find-unique 义类 + 偏移组合（绝大多数未命中）
//
// 同时给出冷启动耗时（首次请求要读 51MB 释义表）、倒排索引建表耗时与响应字节量，
// 便于判断瓶颈是扫描、序列化还是传输。
//
// --repeat N 会把整套场景跑 N 轮，报告取各指标中位数并给出极差。
// 这台机器上同一份代码连跑两次，char-hot 的 QPS 能在 11,562 与 13,219 之间跳
// （差 14%），单跑一次就下结论必然翻车——round249 关于 pretty=0 的两轮相反结论就是这么来的。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, cacheStats } from '../src/server.mjs';
import { findChars, findIndexInfo } from '../src/grounding.mjs';

const argv = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const DURATION = Number(argOf('--duration', 3000));
const CONCURRENCY = Number(argOf('--concurrency', 8));
const REPEAT = Math.max(1, Number(argOf('--repeat', 1)));
const OUT = argOf('--out', null);
const AS_JSON = argv.includes('--json') || Boolean(OUT);

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}

// 中位数（偶数个取中间两个的均值）；样本够小，直接排序
function median(xs) {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Number(((s[m - 1] + s[m]) / 2).toFixed(2));
}

function agentFor(port) {
  return new http.Agent({ keepAlive: true, maxSockets: CONCURRENCY, keepAliveMsecs: 30000 });
}

function one(port, agent, path) {
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint();
    const req = http.request({ host: '127.0.0.1', port, path, agent, method: 'GET' }, (res) => {
      let bytes = 0;
      res.on('data', (c) => { bytes += c.length; });
      res.on('end', () => resolve({
        ms: Number(process.hrtime.bigint() - t0) / 1e6,
        bytes,
        status: res.statusCode,
        cache: res.headers['x-cache'] || null,
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function runScenario(name, port, makePath, durationMs) {
  const agent = agentFor(port);
  const lat = [];
  const sizes = [];
  let hits = 0, misses = 0, errors = 0;
  const deadline = Date.now() + durationMs;

  const worker = async (workerId) => {
    let n = 0;
    while (Date.now() < deadline) {
      let r;
      try { r = await one(port, agent, makePath(workerId * 100003 + n, n)); }
      catch { errors += 1; n += 1; continue; }
      n += 1;
      if (r.status !== 200) { errors += 1; continue; }
      lat.push(r.ms);
      sizes.push(r.bytes);
      if (r.cache === 'HIT') hits += 1;
      else if (r.cache === 'MISS') misses += 1;
    }
  };

  const t0 = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, (_, i) => worker(i)));
  const elapsed = (Date.now() - t0) / 1000;
  agent.destroy();

  lat.sort((a, b) => a - b);
  const total = lat.length;
  const sumBytes = sizes.reduce((a, b) => a + b, 0);
  return {
    scenario: name,
    concurrency: CONCURRENCY,
    requests: total,
    errors,
    qps: Number((total / elapsed).toFixed(1)),
    p50: Number(pct(lat, 50).toFixed(2)),
    p95: Number(pct(lat, 95).toFixed(2)),
    p99: Number(pct(lat, 99).toFixed(2)),
    meanMs: Number((lat.reduce((a, b) => a + b, 0) / (total || 1)).toFixed(2)),
    avgBytes: total ? Math.round(sumBytes / total) : 0,
    cacheHits: hits,
    cacheMisses: misses,
  };
}

const { server, port } = await startServer({ port: 0, host: '127.0.0.1' });
const agent = agentFor(port);

try {
  // 冷启动：第一次请求要加载 51MB 释义表
  const cold0 = process.hrtime.bigint();
  const cold = await one(port, agent, '/health');
  const coldStartMs = Number(Number(process.hrtime.bigint() - cold0) / 1e6);
  console.log(`冷启动 ${coldStartMs.toFixed(0)}ms（首次请求，含读 51MB 释义表）  响应 ${cold.bytes}B`);

  // 倒排索引：第一次 find 才建，单独计时（这段成本不该混进冷启动或 QPS 里）
  const idx0 = process.hrtime.bigint();
  const allChars = findChars({}).chars.map(c => c.char);
  const indexBuildMs = Number(Number(process.hrtime.bigint() - idx0) / 1e6);
  const indexInfo = findIndexInfo();
  console.log(`倒排索引建表 ${indexBuildMs.toFixed(0)}ms（首次 find，含全表 55,000 条排序 + 分桶）`);

  // 取样本字与样本查询
  const hotChars = [...'的一是不了在人有我他这个们中来上大为和国地到以说时要就出会可也你对生能而子那得于着下自']
    .concat([...'之年过发后作里用道行所然家种事成方多经么去法学如都同现当没动面起看定天分还进好小部其些主样理心']);
  const hotFind = [
    '/find?radical=' + encodeURIComponent('水') + '&limit=50',
    '/find?class=' + encodeURIComponent('自然·水火') + '&limit=50',
    '/find?liushu=' + encodeURIComponent('形声') + '&limit=50',
    '/find?gap=1&scope=ext&limit=50',
    '/find?meaning=1&scope=main&limit=500',
  ];
  const mixedClasses = ['自然·水火', '人体·形躯', '心理·情志', '动作·行为', '工具·器用', '社会·人群'];
  // 聚合查询：groupBy 不出行、只出计数，走的是「桶就是答案」的快路径
  const hotGroup = [
    '/find?groupBy=class',
    '/find?groupBy=liushu',
    '/find?radical=' + encodeURIComponent('水') + '&groupBy=liushu',
    '/find?gap=1&groupBy=class',
  ];
  // 非默认排序：每次都要在备用有序数组上扫一遍全表（O(55,000)），是这条路径的固定成本
  const hotSorted = [
    '/find?radical=' + encodeURIComponent('水') + '&limit=50&sort=cp',
    '/find?class=' + encodeURIComponent('自然·水火') + '&limit=50&sort=char',
    '/find?meaning=1&limit=50&sort=meaning-first',
  ];
  // 同轴多值「或」
  const hotMulti = [
    '/find?class=' + encodeURIComponent('自然·水火,植物') + '&limit=50',
    '/find?liushu=' + encodeURIComponent('形声,会意') + '&limit=50',
  ];

  console.log(`并发 ${CONCURRENCY}，每场景 ${DURATION}ms，${REPEAT} 轮取中位数，字表 ${allChars.length} 字\n`);

  const scenarios = [
    ['char-hot', (_, n) => '/char/' + encodeURIComponent(hotChars[n % hotChars.length])],
    // 每次取不同字：几乎全部未命中，代表最坏情况
    ['char-cold', (w, n) => '/char/' + encodeURIComponent(allChars[(w * 5 + n * 997) % allChars.length])],
    ['find-hot', (_, n) => hotFind[n % hotFind.length]],
    ['find-unique', (w, n) => '/find?class=' + encodeURIComponent(mixedClasses[(w + n) % mixedClasses.length]) + '&limit=50&offset=' + ((w * 7 + n) % 40) * 50],
    ['find-group', (_, n) => hotGroup[n % hotGroup.length]],
    ['find-sorted', (_, n) => hotSorted[n % hotSorted.length]],
    ['find-multi', (_, n) => hotMulti[n % hotMulti.length]],
  ];

  const passes = [];
  for (let r = 0; r < REPEAT; r += 1) {
    const pass = [];
    for (const [name, make] of scenarios) pass.push(await runScenario(name, port, make, DURATION));
    passes.push(pass);
    if (REPEAT > 1) {
      console.log(`第 ${r + 1} 轮：` + pass.map(p => `${p.scenario}=${p.qps}QPS`).join('  '));
    }
  }

  // 汇总：每个场景每项指标取中位数，并记下极差（诚实标注噪声幅度）
  const results = scenarios.map(([name], i) => {
    const rows = passes.map(p => p[i]);
    const med = (key) => median(rows.map(r => r[key]));
    const spread = (key) => {
      const xs = rows.map(r => r[key]);
      return [Math.min(...xs), Math.max(...xs)];
    };
    return {
      scenario: name,
      concurrency: CONCURRENCY,
      requests: Math.round(med('requests')),
      errors: rows.reduce((a, r) => a + r.errors, 0),
      qps: med('qps'),
      qpsSpread: spread('qps'),
      p50: med('p50'),
      p95: med('p95'),
      p99: med('p99'),
      meanMs: med('meanMs'),
      avgBytes: Math.round(med('avgBytes')),
      cacheHits: Math.round(med('cacheHits')),
      cacheMisses: Math.round(med('cacheMisses')),
    };
  });

  const stats = cacheStats();
  const payload = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    coldStartMs: Number(coldStartMs.toFixed(1)),
    indexBuildMs: Number(indexBuildMs.toFixed(1)),
    index: indexInfo,
    concurrency: CONCURRENCY,
    durationMs: DURATION,
    repeat: REPEAT,
    scenarios: results,
    cache: stats,
  };
  if (OUT) {
    // 自己写 UTF-8，别经 PowerShell 重定向（PS 5.1 的 > 是 UTF-16LE）
    const abs = path.resolve(OUT);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, JSON.stringify(payload, null, 1) + '\n', 'utf8');
    console.log(`已写入 ${abs}`);
  } else if (AS_JSON) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    const head = ['场景', '请求', 'QPS', 'P50', 'P95', 'P99', '均值', '平均字节', '命中', '未命中', '错误'];
    console.log(head.join('\t'));
    for (const r of results) {
      console.log([r.scenario, r.requests, r.qps, r.p50, r.p95, r.p99, r.meanMs, r.avgBytes, r.cacheHits, r.cacheMisses, r.errors].join('\t'));
    }
    console.log(`\n进程内 LRU：条目 ${stats.entries}，字节 ${stats.bytes}，命中率 ${(stats.hitRate * 100).toFixed(1)}%，淘汰 ${stats.evictions}`);
    if (REPEAT > 1) {
      console.log(REPEAT + ' 轮 QPS 极差：' + results.map(r => `${r.scenario} ${r.qpsSpread[0]}–${r.qpsSpread[1]}`).join('  '));
    }
    console.log('延迟单位 ms。char-cold 几乎全未命中，代表最坏情况。');
  }
} finally {
  agent.destroy();
  await new Promise((res) => server.close(res));
}
