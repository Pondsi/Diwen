// bench-serve.mjs —— 字义服务的压测基线
//
// 用法：
//   node scripts/bench-serve.mjs [--port 0] [--duration 3000] [--concurrency 8] [--json]
//
// 四个场景分别量：
//   char-hot    20 个常用字轮转（全部命中 LRU）
//   char-cold   500 个不同字各请求一次（全部未命中）
//   find-hot    5 条固定检索查询轮转（命中）
//   find-mixed  随机筛选条件（基本未命中）
//
// 同时给出冷启动耗时（首次请求要读 51MB 释义表）与响应字节量，便于判断
// 瓶颈是序列化还是扫描。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, cacheStats } from '../src/server.mjs';
import { findChars } from '../src/grounding.mjs';

const argv = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const DURATION = Number(argOf('--duration', 3000));
const CONCURRENCY = Number(argOf('--concurrency', 8));
const OUT = argOf('--out', null);
const AS_JSON = argv.includes('--json') || Boolean(OUT);

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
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

  // 取样本字与样本查询
  const hotChars = [...'的一是不了在人有我他这个们中来上大为和国地到以说时要就出会可也你对生能而子那得于着下自']
    .concat([...'之年过发后作里用道行所然家种事成方多经么去法学如都同现当没动面起看定天分还进好小部其些主样理心']);
  // 全字表当冷池：55,000 字里随机取，短时间内不会重复命中
  const allChars = findChars({}).chars.map(c => c.char);
  const hotFind = [
    '/find?radical=' + encodeURIComponent('水') + '&limit=50',
    '/find?class=' + encodeURIComponent('自然·水火') + '&limit=50',
    '/find?liushu=' + encodeURIComponent('形声') + '&limit=50',
    '/find?gap=1&scope=ext&limit=50',
    '/find?meaning=1&scope=main&limit=500',
  ];
  const mixedClasses = ['自然·水火', '人体·形躯', '心理·情志', '动作·行为', '工具·器用', '社会·人群'];

  console.log(`并发 ${CONCURRENCY}，每场景 ${DURATION}ms，字表 ${allChars.length} 字\n`);

  const results = [];
  results.push(await runScenario('char-hot', port, (_, n) => '/char/' + encodeURIComponent(hotChars[n % hotChars.length]), DURATION));
  // 每次取不同字：几乎全部未命中，代表最坏情况
  results.push(await runScenario('char-cold', port, (w, n) => '/char/' + encodeURIComponent(allChars[(w * 5 + n * 997) % allChars.length]), DURATION));
  results.push(await runScenario('find-hot', port, (_, n) => hotFind[n % hotFind.length], DURATION));
  results.push(await runScenario('find-unique', port,
    (w, n) => '/find?class=' + encodeURIComponent(mixedClasses[(w + n) % mixedClasses.length]) + '&limit=50&offset=' + ((w * 7 + n) % 40) * 50,
    DURATION));

  const stats = cacheStats();
  const payload = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    coldStartMs: Number(coldStartMs.toFixed(1)),
    concurrency: CONCURRENCY,
    durationMs: DURATION,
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
    console.log('延迟单位 ms。char-cold 几乎全未命中，代表最坏情况。');
  }
} finally {
  agent.destroy();
  await new Promise((res) => server.close(res));
}
