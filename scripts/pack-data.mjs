// pack-data.mjs — 数据打包 + 性能化工件构建（流式）：
//   1. GZ：≥40MB 工件流式压成 <原文件名>.gz（读/压缩/sha256 全程流式，不整体驻留），
//      并生成 data/GZ-MANIFEST.json（含 sha256）。与远端约定一致：
//      脚本 unpack-data.mjs 可还原并校验。raw 文件保留在本地但不再入库。
//   2. LMDB：流式构建 data/lmdb/（roots: id→记录 点查；fields: field→id 倒排），
//      供 src/data-loader.mjs 优先加载（免 112MB JSON 全量解析）。
//   3. Merkle：流式构建 data/merkle/（RFC6962 域分隔 SHA-256 树 + 验证路径），
//      完整性验证 API 见 src/merkle.mjs。
// 用法: node scripts/pack-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseJsonArrayStream, createMemMonitor, mb } from './lib/json-array-stream.mjs';
import { buildMerkleTree } from '../src/merkle.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'data');
const SRC = path.join(DIR, 'roots.json');
const LMDB_DIR = path.join(DIR, 'lmdb');
const MERKLE_DIR = path.join(DIR, 'merkle');
const THRESHOLD = 40 * 1024 * 1024;

// ---------------------------------------------------------------- 1. GZ 流式打包
async function packGz() {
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
    const rawBytes = fs.statSync(abs).size;
    const sha = crypto.createHash('sha256');
    const tap = new Transform({
      transform(chunk, _enc, cb) { sha.update(chunk); cb(null, chunk); },
    });
    await pipeline(
      fs.createReadStream(abs),
      tap,
      zlib.createGzip({ level: 9 }),
      fs.createWriteStream(abs + '.gz')
    );
    const digest = sha.digest('hex');
    const gzBytes = fs.statSync(abs + '.gz').size;
    files[rel] = digest;
    packed++;
    console.log(`${rel}  raw ${(rawBytes / 1048576).toFixed(1)} MB → gz ${(gzBytes / 1048576).toFixed(1)} MB  sha256 ${digest.slice(0, 12)}…`);
  }
  // 保留清单中仍存在 raw 的旧条目（例如本次未达阈但清单里有的）
  for (const k of Object.keys(mf.files || {})) if (!files[k] && fs.existsSync(path.join(ROOT, k))) files[k] = mf.files[k];
  mf.files = files;
  fs.writeFileSync(mfPath, JSON.stringify(mf, null, 1) + '\n');
  console.log(`已打包 ${packed} 个文件；清单 ${Object.keys(files).length} 条 → data/GZ-MANIFEST.json`);
}

// ---------------------------------------------------------------- 2. LMDB 流式构建
async function buildLmdb() {
  let open;
  try {
    ({ open } = await import('lmdb'));
  } catch {
    console.log('lmdb 未安装，跳过 data/lmdb/ 构建');
    return null;
  }
  const t0 = performance.now();
  const mem = createMemMonitor();
  fs.rmSync(LMDB_DIR, { recursive: true, force: true });
  fs.mkdirSync(LMDB_DIR, { recursive: true });

  const roots = open({ path: path.join(LMDB_DIR, 'roots'), encoding: 'msgpack' });
  const fields = open({ path: path.join(LMDB_DIR, 'fields'), encoding: 'msgpack', dupSort: true });

  let count = 0;
  let minId = Infinity;
  let maxId = -Infinity;
  let idOrderAscending = true;
  const fieldCounts = new Map();
  const pending = [];
  const BATCH = 5000;

  for await (const rec of parseJsonArrayStream(SRC)) {
    const id = rec.id;
    if (typeof id !== 'number') throw new Error(`record ${count} has non-numeric id: ${id}`);
    if (id !== count + 1) idOrderAscending = false;
    if (id < minId) minId = id;
    if (id > maxId) maxId = id;
    const field = rec.field ?? '(none)';
    fieldCounts.set(field, (fieldCounts.get(field) || 0) + 1);

    pending.push(roots.put(id, rec));
    pending.push(fields.put(field, id));
    count++;
    if (count % BATCH === 0) {
      await Promise.all(pending);
      pending.length = 0;
      mem.sample();
    }
  }
  await Promise.all(pending);
  await roots.flushed;
  await fields.flushed;

  const summary = {
    source: 'data/roots.json',
    sourceBytes: fs.statSync(SRC).size,
    records: count,
    minId,
    maxId,
    // ascending: 按键升序遍历即可还原 roots.json 数组顺序（src/data-loader.mjs 依赖此约定）
    idOrder: idOrderAscending ? 'ascending' : 'unsorted',
    distinctFields: fieldCounts.size,
    fieldCounts: Object.fromEntries([...fieldCounts.entries()].sort((a, b) => b[1] - a[1])),
    buildMs: Math.round(performance.now() - t0),
    buildPeakRss: mem.peak.rss,
    buildPeakHeapUsed: mem.peak.heapUsed,
  };
  roots.close();
  fields.close();

  function dirSize(p) {
    let total = 0;
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const fp = path.join(p, e.name);
      total += e.isDirectory() ? dirSize(fp) : fs.statSync(fp).size;
    }
    return total;
  }
  summary.lmdbDiskBytes = dirSize(LMDB_DIR);
  fs.writeFileSync(path.join(LMDB_DIR, 'build-summary.json'), JSON.stringify(summary, null, 2));
  mem.stop();
  console.log(`data/lmdb/  records=${count} fields=${summary.distinctFields} idOrder=${summary.idOrder} ` +
    `disk ${mb(summary.lmdbDiskBytes)} (${(summary.buildMs / 1000).toFixed(2)} s)`);
  return summary;
}

// ---------------------------------------------------------------- 3. Merkle 流式构建
async function buildMerkle() {
  const t0 = performance.now();
  const manifest = await buildMerkleTree(parseJsonArrayStream(SRC), MERKLE_DIR, { source: 'data/roots.json' });
  console.log(`data/merkle/  leaves=${manifest.leafCount} height=${manifest.height} ` +
    `root=${manifest.rootHash.slice(0, 16)}… (${((performance.now() - t0) / 1000).toFixed(2)} s)`);
  return manifest;
}

// ---------------------------------------------------------------- 主流程
console.log('=== pack-data ===');
await packGz();
if (fs.existsSync(SRC)) {
  await buildLmdb();
  await buildMerkle();
} else {
  console.log(`缺少 ${path.relative(ROOT, SRC)}，跳过 LMDB / Merkle 构建`);
}
