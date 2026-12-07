// Merkle Tree（RFC 6962 域分隔，SHA-256）构建 + 完整性验证 API。
//
// 规范：
//   叶:   H_leaf(e)  = SHA256( 0x00 || canonicalJSON(e) )
//   内部: H_int(a,b) = SHA256( 0x01 || a || b )          a,b 为 32 字节摘要
//   叶序: 记录数组下标顺序（roots.json 数组顺序）
//   填充: 叶数补到 2^h，补位叶 = SHA256( 0x00 || "DIEWEN-MERKLE-PAD" )
//
// 产物（data/merkle/，由 scripts/pack-data.mjs 生成）：
//   merkle-manifest.json   根哈希 + 树参数 + 规范说明 + 各产物字节数
//   merkle-levels.bin      各层节点哈希（level 0 = 叶，…，level h = 根）
//   merkle-leaves.bin      全部叶哈希（32B×N）
//   merkle-paths.bin       全部叶的显式验证路径（每叶 height×32B 兄弟哈希，自底向上）
//   merkle-paths-sample.json  若干显式路径（人类可读样例）
//
// 完整性验证 API（同步、无外部依赖）：
//   loadManifest / getRootHash / computeLeafHash
//   getProof / verifyProof / verifyEntry
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { dataDir } from './data-dir.js';

export const HASH_LEN = 32;
export const MERKLE_ALGO = 'sha256';
export const PAD_LEAF_PREIMAGE = 'DIEWEN-MERKLE-PAD';

/** 规范 JSON：递归按键排序、无空白，保证键序无关的确定性序列化 */
export function canonicalJSON(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJSON).join(',') + ']';
  const keys = Object.keys(v).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJSON(v[k])).join(',') + '}';
}

function sha256(...parts) {
  const h = createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest();
}

/** 叶哈希：SHA256(0x00 || canonicalJSON(entry)) */
export function computeLeafHash(entry) {
  return sha256(Buffer.from([0x00]), Buffer.from(canonicalJSON(entry), 'utf8'));
}

/** 内部节点：SHA256(0x01 || left32 || right32) */
export function computeInternalHash(left, right) {
  return sha256(Buffer.from([0x01]), left, right);
}

/** 补位叶哈希（叶数补到 2 的幂时使用） */
export function padLeafHash() {
  return sha256(Buffer.from([0x00]), Buffer.from(PAD_LEAF_PREIMAGE, 'utf8'));
}

/** 产物目录（默认 data/merkle/） */
export function merkleDir() {
  return path.join(dataDir(), 'merkle');
}

function manifestPath(dir) { return path.join(dir, 'merkle-manifest.json'); }

/** 读取 merkle-manifest.json */
export function loadManifest(dir = merkleDir()) {
  return JSON.parse(fs.readFileSync(manifestPath(dir), 'utf8'));
}

/** 根哈希（hex） */
export function getRootHash(dir = merkleDir()) {
  return loadManifest(dir).rootHash;
}

/**
 * 从记录流/数组构建 Merkle Tree 并写入 outDir。
 * recordSource: 记录数组，或产出记录的异步可迭代对象（流式，常驻内存只有叶哈希）。
 * 返回 manifest 对象。
 */
export async function buildMerkleTree(recordSource, outDir, opts = {}) {
  const t0 = Date.now();
  const leafHashes = [];
  const isAsync = recordSource != null && typeof recordSource[Symbol.asyncIterator] === 'function';
  const isSync = recordSource != null && typeof recordSource[Symbol.iterator] === 'function';
  if (!isAsync && !isSync) throw new Error('buildMerkleTree: recordSource 须为数组或异步可迭代对象');
  for await (const rec of (isAsync ? recordSource : (async function* () { yield* recordSource; })())) {
    leafHashes.push(computeLeafHash(rec));
  }
  const tLeaf = Date.now();

  const N = leafHashes.length;
  let capacity = 1;
  let height = 0;
  while (capacity < N) { capacity <<= 1; height++; }
  const pad = padLeafHash();
  const leaves = Buffer.alloc(capacity * HASH_LEN);
  for (let i = 0; i < N; i++) leafHashes[i].copy(leaves, i * HASH_LEN);
  for (let i = N; i < capacity; i++) pad.copy(leaves, i * HASH_LEN);

  // 自底向上建树
  const levels = [leaves];
  let cur = leaves;
  while (cur.length > HASH_LEN) {
    const n = cur.length / HASH_LEN;
    const next = Buffer.alloc((n >> 1) * HASH_LEN);
    for (let i = 0; i < n; i += 2) {
      computeInternalHash(
        cur.subarray(i * HASH_LEN, (i + 1) * HASH_LEN),
        cur.subarray((i + 1) * HASH_LEN, (i + 2) * HASH_LEN)
      ).copy(next, (i >> 1) * HASH_LEN);
    }
    levels.push(next);
    cur = next;
  }
  const rootHash = levels[levels.length - 1];
  const tTree = Date.now();

  fs.mkdirSync(outDir, { recursive: true });
  const levelsBin = Buffer.concat(levels);
  fs.writeFileSync(path.join(outDir, 'merkle-levels.bin'), levelsBin);
  fs.writeFileSync(path.join(outDir, 'merkle-leaves.bin'), leaves.subarray(0, N * HASH_LEN));

  // 显式验证路径：每叶 height 个兄弟哈希，自底向上；兄弟侧由下标比特推导
  const levelOffset = [];
  {
    let acc = 0;
    for (const lv of levels) { levelOffset.push(acc); acc += lv.length; }
  }
  const pathsBin = Buffer.alloc(N * height * HASH_LEN);
  for (let i = 0; i < N; i++) {
    let idx = i;
    for (let lv = 0; lv < height; lv++) {
      const sibling = idx ^ 1;
      const src = levelOffset[lv] + sibling * HASH_LEN;
      levelsBin.copy(pathsBin, (i * height + lv) * HASH_LEN, src, src + HASH_LEN);
      idx >>= 1;
    }
  }
  fs.writeFileSync(path.join(outDir, 'merkle-paths.bin'), pathsBin);

  // 人类可读样例路径：首、中、尾 + 少量散布
  const sampleIdx = [...new Set([0, Math.floor(N / 2), N - 1, 1, 42, 7777, 123456]
    .filter((x) => x >= 0 && x < N))];
  const samples = sampleIdx.map((i) => {
    const proof = readProofFromBin(pathsBin, i, height);
    return {
      index: i,
      rootHash: rootHash.toString('hex'),
      path: proof.path.map((h, lv) => ({
        level: lv,
        siblingHash: h,
        siblingSide: ((i >> lv) & 1) === 0 ? 'right' : 'left',
      })),
    };
  });
  fs.writeFileSync(path.join(outDir, 'merkle-paths-sample.json'),
    JSON.stringify({ note: '样例验证路径（人类可读）', height, samples }, null, 2));

  const tOut = Date.now();
  const source = opts.source || null;
  const manifest = {
    algo: MERKLE_ALGO,
    construction: 'RFC6962-style with domain separation',
    leafPreimage: '0x00 || canonicalJSON(entry)  // 键递归排序、无空白',
    internalPreimage: '0x01 || left32 || right32',
    padLeaf: pad.toString('hex') + `  // SHA256(0x00 || "${PAD_LEAF_PREIMAGE}")`,
    leafCount: N,
    capacity,
    height,
    rootHash: rootHash.toString('hex'),
    source,
    builtAt: new Date().toISOString(),
    timingsMs: { leafHash: tLeaf - t0, treeBuild: tTree - tLeaf, writeArtifacts: tOut - tTree },
    files: {
      'merkle-leaves.bin': { bytes: N * HASH_LEN, desc: '叶哈希 32B×N' },
      'merkle-levels.bin': { bytes: levelsBin.length, desc: '各层哈希，可推导任意验证路径' },
      'merkle-paths.bin': { bytes: pathsBin.length, desc: `显式验证路径 32B×N×height（height=${height}）` },
      'merkle-paths-sample.json': { bytes: fs.statSync(path.join(outDir, 'merkle-paths-sample.json')).size, desc: '样例路径（人类可读）' },
    },
  };
  fs.writeFileSync(manifestPath(outDir), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

function readProofFromBin(pathsBin, index, height) {
  const start = index * height * HASH_LEN;
  const path = [];
  for (let lv = 0; lv < height; lv++) {
    path.push(pathsBin.subarray(start + lv * HASH_LEN, start + (lv + 1) * HASH_LEN).toString('hex'));
  }
  return { path };
}

/**
 * 取单条记录的验证路径（兄弟哈希链，自底向上，hex）。
 * O(1) 磁盘 seek，只读该叶对应的 height×32B。
 */
export function getProof(index, dir = merkleDir()) {
  const manifest = loadManifest(dir);
  const N = manifest.leafCount;
  const height = manifest.height;
  if (!Number.isInteger(index) || index < 0 || index >= N) {
    throw new Error(`getProof: index ${index} 超出范围 [0, ${N})`);
  }
  const fd = fs.openSync(path.join(dir, 'merkle-paths.bin'), 'r');
  try {
    const buf = Buffer.alloc(height * HASH_LEN);
    fs.readSync(fd, buf, 0, buf.length, index * height * HASH_LEN);
    return {
      index,
      leafCount: N,
      height,
      rootHash: manifest.rootHash,
      path: Array.from({ length: height }, (_, lv) =>
        buf.subarray(lv * HASH_LEN, (lv + 1) * HASH_LEN).toString('hex')),
    };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * 验证单条记录（不接触产物文件，纯计算）。
 * entry: 记录对象；proof: getProof 返回值（或 {path: [hex...]}）；
 * rootHash: 期望根哈希（默认取自 proof.rootHash 或 manifest）。
 */
export function verifyProof(index, entry, proof, rootHash) {
  const path = proof?.path;
  if (!Array.isArray(path)) throw new Error('verifyProof: proof.path 必须是 hex 数组');
  const expected = Buffer.from(rootHash || proof.rootHash || '', 'hex');
  if (expected.length !== HASH_LEN) throw new Error('verifyProof: rootHash 缺失或非法');
  let node = computeLeafHash(entry);
  let idx = index;
  for (const hexSib of path) {
    const sib = Buffer.from(hexSib, 'hex');
    if (sib.length !== HASH_LEN) throw new Error('verifyProof: 兄弟哈希必须是 32 字节 hex');
    node = (idx & 1) === 0 ? computeInternalHash(node, sib) : computeInternalHash(sib, node);
    idx >>= 1;
  }
  return node.equals(expected);
}

/**
 * 验证单条记录（按数组下标），路径从 merkle-paths.bin O(1) 读取。
 * 记录内容或位置被篡改都会失败。
 */
export function verifyEntry(index, entry, dir = merkleDir()) {
  return verifyProof(index, entry, getProof(index, dir));
}

/**
 * Merkle 工件可用性 + 根信息（round273 P2：收据端点的探测面）。
 * 只读 manifest（1KB 级），不触碰 7–125MB 的二进制路径文件。
 * npm 包内没有 merkle 工件（data.enc 只装 .json），故必须能优雅降级。
 */
export function merkleInfo(dir = merkleDir()) {
  try {
    const m = loadManifest(dir);
    return {
      available: true,
      algo: m.algo,
      construction: m.construction,
      leafCount: m.leafCount,
      capacity: m.capacity,
      height: m.height,
      rootHash: m.rootHash,
      source: m.source,
      builtAt: m.builtAt,
    };
  } catch (e) {
    return { available: false, reason: String((e && e.message) || e) };
  }
}
