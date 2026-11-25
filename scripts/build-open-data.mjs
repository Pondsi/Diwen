// build-open-data.mjs — 把当前 data.enc（v3 加密容器）转成开放数据包 data.gz（不再加密）
// 说明：完全开源后数据不再保密，data.gz 仅为减小体积；任何人可解压查看。
// 用法: node scripts/build-open-data.mjs [--target=<dist 路径>]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const argOf = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const DIST = argOf('target', path.join(ROOT, '..', 'dsh-diwen', 'packages', 'diwen', 'dist'));
const encPath = path.join(DIST, 'data.enc');
const cek = Buffer.from(JSON.parse(fs.readFileSync(path.join(ROOT, 'licenses', '_content-key.json'), 'utf8')).cek, 'base64');
if (!fs.existsSync(encPath)) { console.error('找不到 data.enc'); process.exit(1); }
const container = JSON.parse(zlib.gunzipSync(fs.readFileSync(encPath)).toString('utf8'));
const files = {};
let n = 0;
for (const [rel, o] of Object.entries(container.files)) {
  const d = crypto.createDecipheriv('aes-256-gcm', cek, Buffer.from(o.iv, 'base64'));
  d.setAuthTag(Buffer.from(o.tag, 'base64'));
  const ct = Buffer.concat([d.update(Buffer.from(o.ct, 'base64')), d.final()]);
  let pt = o.pack === 'gzip' ? zlib.gunzipSync(ct) : ct;
  while (pt.length > 2 && pt[0] === 0x1f && pt[1] === 0x8b) pt = zlib.gunzipSync(pt); // 兼容历史双层 gzip
  files[rel] = { pack: 'gzip', sha256: crypto.createHash('sha256').update(pt).digest('hex'), data: zlib.gzipSync(pt, { level: 9 }).toString('base64') };
  n++;
}
const out = zlib.gzipSync(Buffer.from(JSON.stringify({ v: 4, license: '署名即用（Pondsi）', createdAt: new Date().toISOString(), files }), 'utf8'), { level: 9 });
fs.writeFileSync(path.join(DIST, 'data.gz'), out);
console.log(`开放数据包: ${n} 个文件 → data.gz（${(out.length / 1048576).toFixed(1)} MB）`);
