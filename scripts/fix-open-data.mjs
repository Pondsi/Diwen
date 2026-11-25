// fix-open-data.mjs — 把 data.gz 规范化：解到明文后只 gzip 一层（幂等）
// 用法: node scripts/fix-open-data.mjs [--target=<dist 路径>]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const argOf = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const DIST = argOf('target', path.join(ROOT, '..', 'dsh-diwen', 'packages', 'diwen', 'dist'));
const p = path.join(DIST, 'data.gz');
const c = JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString('utf8'));
let fixed = 0;
for (const [rel, o] of Object.entries(c.files)) {
  let buf = Buffer.from(o.data, 'base64');
  let layers = 0;
  while (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) { buf = zlib.gunzipSync(buf); layers++; }
  const plain = buf;
  const sha = crypto.createHash('sha256').update(plain).digest('hex');
  if (o.sha256 && o.sha256 !== sha) console.warn('sha 不匹配: ' + rel);
  c.files[rel] = { pack: 'gzip', sha256: sha, data: zlib.gzipSync(plain, { level: 9 }).toString('base64') };
  if (layers !== 1) fixed++;
}
const out = zlib.gzipSync(Buffer.from(JSON.stringify(c), 'utf8'), { level: 9 });
fs.writeFileSync(p, out);
console.log(`data.gz 规范化完成：${Object.keys(c.files).length} 个文件（修正 ${fixed} 个），体积 ${(out.length / 1048576).toFixed(1)} MB`);
