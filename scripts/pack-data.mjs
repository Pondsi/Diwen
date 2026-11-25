// pack-data.mjs — 把 ≥40MB 数据工件压成 <原文件名>.gz，并生成 data/GZ-MANIFEST.json（含 sha256）
// 与远端约定一致：脚本 unpack-data.mjs 可还原并校验。raw 文件保留在本地但不再入库。
// 用法: node scripts/pack-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data');
const THRESHOLD = 40 * 1024 * 1024;
const CANDIDATES = fs.readdirSync(DIR)
  .filter((f) => /\.(json|yaml|owl)$/.test(f) && !f.endsWith('.gz'))
  .map((f) => path.join(DIR, f))
  .filter((p) => fs.statSync(p).size >= THRESHOLD);
const mfPath = path.join(DIR, 'GZ-MANIFEST.json');
const mf = fs.existsSync(mfPath) ? JSON.parse(fs.readFileSync(mfPath, 'utf8')) : { note: '', thresholdBytes: THRESHOLD, files: {} };
mf.note = '≥40MB 工件以 .gz 发布（GitHub 单 blob 上限）；克隆后运行 node scripts/unpack-data.mjs 还原并校验 sha256';
mf.thresholdBytes = THRESHOLD;
const files = {};
let packed = 0;
for (const abs of CANDIDATES) {
  const rel = 'data/' + path.basename(abs);
  const raw = fs.readFileSync(abs);
  const sha = crypto.createHash('sha256').update(raw).digest('hex');
  const gz = zlib.gzipSync(raw, { level: 9 });
  fs.writeFileSync(abs + '.gz', gz);
  files[rel] = sha;
  packed++;
  console.log(`${rel}  raw ${(raw.length / 1048576).toFixed(1)} MB → gz ${(gz.length / 1048576).toFixed(1)} MB  sha256 ${sha.slice(0, 12)}…`);
}
// 保留清单中仍存在 raw 的旧条目（例如本次未达阈但清单里有的）
for (const k of Object.keys(mf.files || {})) if (!files[k] && fs.existsSync(path.join(ROOT, k))) files[k] = mf.files[k];
mf.files = files;
fs.writeFileSync(mfPath, JSON.stringify(mf, null, 1) + '\n');
console.log(`已打包 ${packed} 个文件；清单 ${Object.keys(files).length} 条 → data/GZ-MANIFEST.json`);
