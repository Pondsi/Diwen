// safe-io 机械自测：原子写可用、URL 入参可用、撕裂读会重试并最终抛错、成功后不留 .writing。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeAtomic, readJsonRetry, copyJsonAtomic } from './safe-io.mjs';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'tmp/fullcoverage');
const f = path.join(dir, '_safeio-selftest.json');
const g = path.join(dir, '_safeio-selftest2.json');
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };

const payload = { n: 3, results: { a: 1, b: '中' } };
writeAtomic(f, JSON.stringify(payload));
ok(JSON.stringify(readJsonRetry(f)) === JSON.stringify(payload), '原子写后读回一致');
ok(!fs.existsSync(f + '.writing'), '成功后不留 .writing');
writeAtomic(new URL('file:///' + f.replace(/\\/g, '/')), JSON.stringify(payload));
ok(JSON.stringify(readJsonRetry(new URL('file:///' + f.replace(/\\/g, '/')))) === JSON.stringify(payload), 'URL 入参可用');
copyJsonAtomic(f, g);
ok(JSON.stringify(readJsonRetry(g)) === JSON.stringify(payload), '快照副本可解析且等值');

// 撕裂读：只有半截 JSON 的文件必须重试到超时后抛错（而不是静默返回）
const torn = path.join(dir, '_safeio-torn.json');
fs.writeFileSync(torn, '{"results":{"a":1,"b"');
const t0 = Date.now();
let threw = false;
try { readJsonRetry(torn, { tries: 2, waitMs: 400 }); } catch (e) { threw = true; }
const spent = Date.now() - t0;
ok(threw, '半截 JSON 必须抛错而非静默');
ok(spent >= 800, '重试确实等待过（实测 ' + spent + 'ms）');
for (const p of [f, g, torn]) { try { fs.unlinkSync(p); } catch (e) { /* 已清 */ } }
console.log(bad ? 'SAFE-IO SELFTEST FAIL ' + bad : 'SAFE-IO SELFTEST OK 7 例');
process.exit(bad ? 1 : 0);
