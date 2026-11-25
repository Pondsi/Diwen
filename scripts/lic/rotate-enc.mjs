// rotate-enc.mjs — 把现有 data.enc 从「内嵌密钥」方案重加密到「CEK + 许可证」方案（v3 容器）
// 用法: node scripts/lic/rotate-enc.mjs [--target=<data.enc 路径>]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { b64, sha256 } from './common.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argOf = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const TARGET = argOf('target', path.join(ROOT, '..', 'dsh-diwen', 'packages', 'diwen', 'dist', 'data.enc'));
const cekInfo = JSON.parse(fs.readFileSync(path.join(ROOT, 'licenses', '_content-key.json'), 'utf8'));
const cek = Buffer.from(cekInfo.cek, 'base64');
// 旧方案：MASKED ⊕ MASK（仅用于本次迁移，迁移后删除该常量）
const MASK = Buffer.from('X88HpKVzmNOsYYb+nyOdSa4uclby94cYTXsHXhZGWx0=', 'base64');
const MASKED = Buffer.from('teQDMSki3RXm1lbzbtIn+NWJ+63ozR94xVVShcOjSyc=', 'base64');
const legacyKey = Buffer.from(MASKED.map((b, i) => b ^ MASK[i]));
if (!fs.existsSync(TARGET)) { console.error('找不到 data.enc: ' + TARGET); process.exit(1); }
const raw = fs.readFileSync(TARGET);
const old = JSON.parse(zlib.gunzipSync(raw).toString('utf8'));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
fs.writeFileSync(TARGET + '.legacy-' + stamp, raw);
const files = {};
let n = 0;
for (const [rel, o] of Object.entries(old)) {
  const d = crypto.createDecipheriv('aes-256-gcm', legacyKey, Buffer.from(o.iv, 'base64'));
  d.setAuthTag(Buffer.from(o.tag, 'base64'));
  const pt = Buffer.concat([d.update(Buffer.from(o.ct, 'base64')), d.final()]);
  const packed = o.pack === 'gzip' ? zlib.gzipSync(pt) : pt;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', cek, iv);
  const ct = Buffer.concat([c.update(packed), c.final()]);
  files[rel] = { iv: b64(iv), tag: b64(c.getAuthTag()), ct: b64(ct), pack: o.pack === 'gzip' ? 'gzip' : 'raw', ptSha256: sha256(pt) };
  n++;
}
const container = { v: 3, kid: cekInfo.kid, createdAt: new Date().toISOString(), scheme: 'aes-256-gcm/cek+license', files };
const out = zlib.gzipSync(Buffer.from(JSON.stringify(container), 'utf8'), { level: 9 });
fs.writeFileSync(TARGET, out);
console.log(`已重加密 ${n} 个文件 → ${path.relative(ROOT, TARGET)}`);
console.log(`体积 ${(raw.length / 1048576).toFixed(1)} MB → ${(out.length / 1048576).toFixed(1)} MB | kid=${cekInfo.kid}`);
