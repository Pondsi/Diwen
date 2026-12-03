// bench-pretty.mjs —— pretty=1（缩进）与 pretty=0（紧凑）的配对对照
//
//   node scripts/bench-pretty.mjs [--pairs 200] [--json] [--out docs/bench-pretty.json]
//
// round249 试过同一件事，两轮结论相反，原因是拿「两轮各跑 80 次的平均值」在噪声里比。
// 这里改成配对取样：同一轮里先后请求同一查询的两种格式，比较这一对内部的延迟差。
// 成对比较把「这一刻机器有多忙」这个共同项抵消掉了，剩下的才是格式本身的差异。
//
// 两个路径分别量：
//   冷路径（MISS）：每轮换一个 offset，逼服务端真的序列化一次 500 条
//   热路径（HIT）：固定查询，缓存命中，只差传输字节
// 再给出符号检验：有多少对是紧凑版更快。若胜负接近一半，就是「无差异」，
// 不该拿它去改默认值。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, resetCache } from '../src/server.mjs';

const argv = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const PAIRS = Number(argOf('--pairs', 200));
const OUT = argOf('--out', null);
const AS_JSON = argv.includes('--json') || Boolean(OUT);

const QUERY = '/find?meaning=1&scope=main&limit=500';

const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
const port = Number(url.match(/:(\d+)\//)[1]);
const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });

function fetchOnce(query) {
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint();
    const req = http.request({ host: '127.0.0.1', port, path: query, agent, method: 'GET' }, (res) => {
      let bytes = 0;
      res.on('data', (c) => { bytes += c.length; });
      res.on('end', () => resolve({
        ms: Number(Number(process.hrtime.bigint() - t0) / 1e6),
        bytes,
        cache: res.headers['x-cache'],
        status: res.statusCode,
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

function median(xs) {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// 符号检验的胜负数统计（不引统计库：这里只需要「像不像系统性差异」）
function signTest(wins, losses) {
  const n = wins + losses;
  if (!n) return { n: 0, wins, losses, p: null };
  // 双侧二项检验，正态近似（n 大时足够）：z = (wins - n/2) / (sqrt(n)/2)
  const z = Math.abs(wins - n / 2) / (Math.sqrt(n) / 2);
  // 正态尾概率的粗近似
  const p = 2 * (1 - 0.5 * (1 + erf(z / Math.SQRT2)));
  return { n, wins, losses, z: Number(z.toFixed(2)), p: Number(Math.min(1, p).toFixed(4)) };
}

function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}

async function run(label, makeQuery) {
  const rows = [];
  let wins = 0, losses = 0, ties = 0;
  for (let i = 0; i < PAIRS; i += 1) {
    const q = makeQuery(i);
    // ABBA 交替：奇数轮先紧凑后缩进，偶数轮反过来，抵消「谁先谁占便宜」
    const order = i % 2 === 0 ? ['compact', 'pretty'] : ['pretty', 'compact'];
    const got = {};
    for (const kind of order) {
      // 两种格式都显式传参：别依赖默认值——默认值本身就是被测对象之一，
      // 靠「不带参数」代表某一侧，会在默认值改动当天悄悄变成两边测同一个东西。
      got[kind] = await fetchOnce(q + (kind === 'compact' ? '&pretty=0' : '&pretty=1'));
    }
    const d = got.pretty.ms - got.compact.ms;   // >0 表示紧凑更快
    if (d > 0.05) wins += 1;
    else if (d < -0.05) losses += 1;
    else ties += 1;
    rows.push({ pretty: got.pretty, compact: got.compact, diffMs: d });
  }
  const prettyBytes = median(rows.map(r => r.pretty.bytes));
  const compactBytes = median(rows.map(r => r.compact.bytes));
  const prettyMs = median(rows.map(r => r.pretty.ms));
  const compactMs = median(rows.map(r => r.compact.ms));
  return {
    label,
    pairs: PAIRS,
    prettyMs: Number(prettyMs.toFixed(3)),
    compactMs: Number(compactMs.toFixed(3)),
    medianDiffMs: Number(median(rows.map(r => r.diffMs)).toFixed(3)),
    prettyBytes,
    compactBytes,
    bytesSavedPct: Number((100 * (1 - compactBytes / prettyBytes)).toFixed(1)),
    compactWins: wins,
    compactLosses: losses,
    ties,
    signTest: signTest(wins, losses),
  };
}

try {
  // 冷路径：每轮换 offset，强制 MISS（缓存里没有该 offset 的条目）
  const cold = await run('cold-MISS', (i) => `${QUERY}&offset=${(i * 7) % 3000}`);
  // 热路径：固定查询，先预热一次让两种格式都进缓存
  await fetchOnce(`${QUERY}&pretty=1`);
  await fetchOnce(`${QUERY}&pretty=0`);
  const hot = await run('hot-HIT', () => QUERY);

  const payload = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    query: QUERY,
    note: '配对取样：同一轮内先后请求两种格式，比较对内的延迟差。diffMs>0 表示紧凑版更快。'
      + 'signTest 是紧凑版胜/负的符号检验，p 大说明胜负接近一半=没有系统性差异。',
    results: [cold, hot],
  };

  if (OUT) {
    const abs = path.resolve(OUT);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, JSON.stringify(payload, null, 1) + '\n', 'utf8');
    console.log(`已写入 ${abs}`);
  } else if (AS_JSON) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(`查询 ${QUERY}，${PAIRS} 对，ABBA 交替\n`);
    const head = ['路径', '缩进 ms', '紧凑 ms', '差中位数 ms', '缩进字节', '紧凑字节', '省字节', '紧凑胜/负/平', 'p'];
    console.log(head.join('\t'));
    for (const r of [cold, hot]) {
      console.log([r.label, r.prettyMs, r.compactMs, r.medianDiffMs, r.prettyBytes, r.compactBytes,
        r.bytesSavedPct + '%', `${r.compactWins}/${r.compactLosses}/${r.ties}`, r.signTest.p].join('\t'));
    }
  }
} finally {
  agent.destroy();
  await new Promise((res) => server.close(res));
}
