// serve-perf.mjs —— 字义服务响应缓存与导出格式回归
//
// 分两部分：
//   A. ResponseCache 单元：条目/字节双上限、回调淘汰、超预算不缓存
//   B. HTTP 端到端：命中与未命中字节一致、ETag 稳定、304、参数夹紧共享缓存、
//      format=csv/tsv/jsonl 的列与行数契约
//
// 只对「缓存确实省掉了重活」做时序断言：/find?limit=500 的未命中要序列化 500 行，
// 命中直接复用缓冲，差距是数量级的，不会被机器噪声翻转。

import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, ResponseCache, cacheStats } from '../src/server.mjs';
import { FIND_COLUMNS } from '../src/find-view.mjs';

let passed = 0;
const ok = () => { passed += 1; };

// ── A. LRU 单元 ───────────────────────────────────────────────
{
  const c = new ResponseCache({ maxEntries: 2, maxBytes: 1000 });
  const mk = (s) => ({ bytes: Buffer.byteLength(s), buf: Buffer.from(s) });
  c.set('a', mk('aaa'));
  c.set('b', mk('bbb'));
  assert.equal(c.get('a').buf.toString(), 'aaa', 'a 应命中');
  c.set('c', mk('ccc'));           // 超条目上限，淘汰最久未用的 b
  assert.equal(c.get('b'), null, 'b 应已被淘汰');
  assert.equal(c.get('a').buf.toString(), 'aaa', 'a 刚被访问过，不该被淘汰');
  assert.equal(c.get('c').buf.toString(), 'ccc');
  assert.equal(c.stats().entries, 2);
  assert.equal(c.stats().evictions, 1);
  ok();
}
{
  const c = new ResponseCache({ maxEntries: 100, maxBytes: 100 });
  c.set('a', { bytes: 60, buf: Buffer.from('x'.repeat(60)) });
  c.set('b', { bytes: 60, buf: Buffer.from('y'.repeat(60)) });   // 会挤掉 a
  assert.equal(c.stats().bytes, 60, '总字节不得超过上限');
  assert.equal(c.get('a'), null);
  ok();
}
{
  const c = new ResponseCache({ maxEntries: 100, maxBytes: 100 });
  c.set('huge', { bytes: 500, buf: Buffer.from('z'.repeat(10)) });
  assert.equal(c.stats().entries, 0, '单条超总预算时不该入缓存');
  ok();
}

// ── B. HTTP 端到端 ────────────────────────────────────────────
const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
const port = Number(url.match(/:(\d+)\//)[1]);
const agent = new http.Agent({ keepAlive: true, maxSockets: 4 });

function raw(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint();
    const req = http.request({ host: '127.0.0.1', port, path, agent, headers, method: 'GET' }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          text: buf.toString('utf8'),
          bytes: buf.length,
          ms: Number(Number(process.hrtime.bigint() - t0) / 1e6),
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}
const json = async (path, headers) => {
  const r = await raw(path, headers);
  let body = null;
  try { body = JSON.parse(r.text); } catch { body = r.text; }
  return { ...r, body };
};

try {
  // 1) 首次 MISS、第二次 HIT，两次字节完全一致
  const p1 = '/char/' + encodeURIComponent('水');
  const a = await raw(p1);
  const b = await raw(p1);
  assert.equal(a.status, 200);
  assert.equal(a.headers['x-cache'], 'MISS');
  assert.equal(b.headers['x-cache'], 'HIT');
  assert.equal(a.text, b.text, '命中与未命中的响应体必须逐字节相同');
  assert.equal(a.headers.etag, b.headers.etag, 'ETag 必须稳定');
  ok();

  // 2) 条件请求拿 304，且不带响应体
  const c = await raw(p1, { 'if-none-match': b.headers.etag });
  assert.equal(c.status, 304);
  assert.equal(c.bytes, 0, '304 不得带响应体');
  ok();

  // 3) pretty 是独立缓存条目：缩进版更大，且不与默认（紧凑）共用缓存
  const indented = await raw(p1 + '?pretty=1');
  assert.equal(indented.status, 200);
  assert.ok(indented.bytes > a.bytes, '缩进 JSON 应比默认紧凑版更大');
  assert.equal(indented.headers['x-cache'], 'MISS', 'pretty 不同不得复用紧凑版的缓存');
  assert.notEqual(indented.headers.etag, a.headers.etag);
  ok();

  // 4) limit 被夹紧后共享缓存：9999 与 500 是同一个条目
  const l1 = await raw('/find?radical=' + encodeURIComponent('水') + '&limit=9999');
  const l2 = await raw('/find?radical=' + encodeURIComponent('水') + '&limit=500');
  assert.equal(l1.status, 200);
  assert.equal(l2.headers['x-cache'], 'HIT', '夹紧后的 limit 应命中同一缓存条目');
  assert.equal(l1.text, l2.text);
  ok();

  // 5) 不同筛选条件不得串缓存
  const other = await raw('/find?radical=' + encodeURIComponent('火') + '&limit=500');
  assert.notEqual(other.text, l1.text);
  ok();

  // 6) 缓存真的跳过了重活：同一路径请求 10 次，只能触发 1 次构建（misses 只 +1）
  //    这比测时序严谨——时序会被机器噪声翻转，构建次数不会。
  const before = cacheStats();
  const repeatPath = '/find?radical=' + encodeURIComponent('水') + '&limit=500&offset=2500';
  for (let i = 0; i < 10; i += 1) {
    const r = await raw(repeatPath);
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-cache'], i === 0 ? 'MISS' : 'HIT');
  }
  const after = cacheStats();
  assert.equal(after.misses - before.misses, 1, '10 次相同请求只该有 1 次回源');
  assert.equal(after.hits - before.hits, 9, '其余 9 次必须全走缓存');
  ok();

  // 7) /health 的缓存计数与真实请求吻合
  const h = await json('/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.semanticApproval, false);
  assert.ok(h.body.cache.hits > 0 && h.body.cache.misses > 0);
  assert.ok(h.body.cache.hitRate >= 0 && h.body.cache.hitRate <= 1);
  assert.ok(cacheStats().entries > 0);
  ok();

  // 8) format=csv：列头、附件头、行数与 returned 对齐
  const csv = await raw('/find?radical=' + encodeURIComponent('水') + '&format=csv&limit=7');
  assert.equal(csv.status, 200);
  assert.ok(String(csv.headers['content-type']).includes('text/csv'));
  assert.ok(String(csv.headers['content-disposition']).includes('attachment'));
  const csvLines = csv.text.replace(/\r\n$/, '').split('\r\n');
  assert.equal(csvLines.length, 8, 'CSV = 1 行表头 + 7 行数据');
  assert.equal(csvLines[0].split(',').length, FIND_COLUMNS.length, 'CSV 列数必须等于共享列定义');
  ok();

  // 9) format=tsv：制表符分隔，列数一致
  const tsv = await raw('/find?radical=' + encodeURIComponent('水') + '&format=tsv&limit=7');
  assert.ok(String(tsv.headers['content-type']).includes('tab-separated-values'));
  const tsvLines = tsv.text.replace(/\n$/, '').split('\n');
  assert.equal(tsvLines.length, 8);
  assert.equal(tsvLines[0].split('\t').length, FIND_COLUMNS.length);
  ok();

  // 10) format=jsonl：每行一个 JSON，义阙行 meaning 必须为 null
  const jsonl = await raw('/find?radical=' + encodeURIComponent('水') + '&gap=1&format=jsonl&limit=5');
  const lines = jsonl.text.replace(/\n$/, '').split('\n');
  assert.equal(lines.length, 5);
  for (const line of lines) {
    const row = JSON.parse(line);
    assert.equal(row.gap, true);
    assert.equal(row.meaning, null, '义阙行不得出现释义');
    assert.ok(row.char);
  }
  ok();

  // 11) 导出格式不给 limit 时导出全部命中（默认 50 会静默截断文件）
  const gapTotal = (await json('/find?radical=' + encodeURIComponent('水') + '&gap=1&limit=1')).body.total;
  const allTsv = await raw('/find?radical=' + encodeURIComponent('水') + '&gap=1&format=tsv');
  const allLines = allTsv.text.replace(/\n$/, '').split('\n');
  assert.equal(allLines.length, gapTotal + 1, `应导出全部 ${gapTotal} 字 + 表头`);
  ok();

  // 12) format 非法被拒
  const bad = await json('/find?radical=' + encodeURIComponent('水') + '&format=xlsx');
  assert.equal(bad.status, 400);
  assert.ok(Array.isArray(bad.body.available));
  ok();
} finally {
  agent.destroy();
  await new Promise((res) => server.close(res));
}

console.log(`响应缓存与导出格式通过 ${passed} 项`);
if (passed !== 15) { console.error(`期望 15 项，实为 ${passed} 项`); process.exit(1); }
