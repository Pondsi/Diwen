// 从 GitHub 仓库快照还原大体积数据：私有仓库把 ≥40MB 的数据文件以 `<原文件名>.gz` 上传
// （GitHub Data API 单 blob 约 100MB 上限，owl/candidates-bulk 紧凑化后 base64 仍达 135–148MB，只有 gzip 放得下）。
// 用法：node scripts/unpack-data.mjs [目录，默认 data]
// 校验：解包后 sha256 必须等于清单记录值，不符即中止（防半截/错版本文件被当成真数据使用）。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, process.argv[2] || 'data');
const mfPath = path.join(DIR, 'GZ-MANIFEST.json');
if (!fs.existsSync(mfPath)) { console.log('无 GZ-MANIFEST.json，数据已是明文，无需还原'); process.exit(0); }
const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
let restored = 0;
for (const [rel, sha] of Object.entries(mf.files || {})) {
  const gz = path.join(ROOT, rel + '.gz'), dst = path.join(ROOT, rel);
  if (!fs.existsSync(gz)) { console.log('缺 gz：', rel + '.gz'); process.exit(1); }
  const buf = zlib.gunzipSync(fs.readFileSync(gz));
  const got = crypto.createHash('sha256').update(buf).digest('hex');
  if (got !== sha) { console.log('SHA256 不符：', rel, '期望', sha.slice(0, 12), '实得', got.slice(0, 12)); process.exit(1); }
  fs.writeFileSync(dst, buf);
  console.log('还原', rel, (buf.length / 1048576).toFixed(1) + 'MB');
  restored++;
}
console.log('unpack-data: 还原', restored, '个文件');
