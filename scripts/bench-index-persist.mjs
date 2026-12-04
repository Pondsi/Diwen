// bench-index-persist.mjs —— find 索引落盘到底划不划算
//
//   node scripts/bench-index-persist.mjs [--rounds 5] [--json] [--out docs/bench-index-persist.json]
//
// 背景：ROADMAP P3 记着「索引持久化」这条待办。它看起来是笔白捡的收益——
// 每次进程启动都要重新排 55,000 条再分桶。但「看起来」不算数，这里把两条路都量出来：
//
//   建表：buildFindIndex（排序 + 单趟分桶）
//   落盘：指纹(fnv over chars) + v8.serialize 写盘  →  读盘 + v8.deserialize + 下标映回记录
//
// 落盘路径必须连「指纹计算」一起算：不知道数据有没有变，就不能信任缓存。
// 只报读回时间、把指纹成本藏起来，是最常见的自欺方式。
//
// 结论（本轮）：不划算，见 docs/ROUND251-STATUS.md。这个脚本留着，等数据规模或
// 启动预算变了可以重跑，而不是凭印象翻案。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import { loadLangBase, findIndexFor } from '../src/grounding.mjs';

const argv = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const ROUNDS = Number(argOf('--rounds', 5));
const OUT = argOf('--out', null);
const AS_JSON = argv.includes('--json') || Boolean(OUT);

const median = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const ms = (t0) => Number(process.hrtime.bigint() - t0) / 1e6;

const base = loadLangBase('zh');
const idx = findIndexFor();
const buildMs = idx.builtMs;

// ── 指纹：只遍历记录本身（不哈希 51MB 原始文件——那要 150ms 量级，落盘就没意义了）──
function fingerprint(all) {
  let h = 0x811c9dc5;
  for (const rec of all) {
    const c = rec.char;
    for (let i = 0; i < c.length; i += 1) { h ^= c.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    h ^= rec.source ? rec.source.length : 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const fpMs = [];
for (let i = 0; i < ROUNDS; i += 1) {
  const t = process.hrtime.bigint();
  fingerprint(idx.all);
  fpMs.push(ms(t));
}
const fp = fingerprint(idx.all);

// ── 打包 + 序列化（只在数据变了之后做一次）──
const tPack = process.hrtime.bigint();
const chars = idx.all.map(r => r.char);
const pos = new Map(chars.map((c, i) => [c, i]));
const pack = (list) => Uint32Array.from(list, r => pos.get(r.char));
const buckets = {
  byClass: {}, byRadical: {}, byPhonetic: {}, byCompositionFrom: {}, byLiushu: {}, byLiushuSource: {},
};
for (const [k, l] of idx.byClass) buckets.byClass[k] = pack(l);
for (const [k, l] of idx.byRadical) buckets.byRadical[k] = pack(l);
for (const [k, l] of idx.byPhonetic) buckets.byPhonetic[k] = pack(l);
for (const [k, l] of idx.byCompositionFrom) buckets.byCompositionFrom[k] = pack(l);
for (const [k, l] of idx.byLiushu) buckets.byLiushu[k] = pack(l);
for (const [k, l] of idx.byLiushuSource) buckets.byLiushuSource[k] = pack(l);
buckets.gap = pack(idx.gap);
buckets.meaning = pack(idx.meaning);
buckets.scopeMain = pack(idx.scopeMain);
buckets.scopeExt = pack(idx.scopeExt);
const packMs = ms(tPack);

const tSer = process.hrtime.bigint();
const buf = v8.serialize({ version: 1, fingerprint: fp, chars, buckets });
const serializeMs = ms(tSer);

const file = path.join(os.tmpdir(), `diwen-index-persist-${process.pid}.bin`);
fs.writeFileSync(file, buf);
const fileBytes = fs.statSync(file).size;

// ── 读回：反序列化 + 下标映回记录 ──
function loadFromFile() {
  const obj = v8.deserialize(fs.readFileSync(file));
  const all = obj.chars.map(c => base.meaningMap.get(c));
  const rebuild = (m) => new Map(Object.entries(m).map(([k, arr]) => [k, Array.from(arr, i => all[i])]));
  return {
    fingerprint: obj.fingerprint,
    idx: {
      all,
      byClass: rebuild(obj.buckets.byClass),
      byRadical: rebuild(obj.buckets.byRadical),
      byPhonetic: rebuild(obj.buckets.byPhonetic),
      byCompositionFrom: rebuild(obj.buckets.byCompositionFrom),
      byLiushu: rebuild(obj.buckets.byLiushu),
      byLiushuSource: rebuild(obj.buckets.byLiushuSource),
      gap: Array.from(obj.buckets.gap, i => all[i]),
      meaning: Array.from(obj.buckets.meaning, i => all[i]),
      scopeMain: Array.from(obj.buckets.scopeMain, i => all[i]),
      scopeExt: Array.from(obj.buckets.scopeExt, i => all[i]),
      meaningScope: base.meaningScope,
      builtMs: 0,
    },
  };
}

const loadMs = [];
let sameAsMemory = null;
for (let i = 0; i < ROUNDS; i += 1) {
  const t = process.hrtime.bigint();
  const loaded = loadFromFile();
  loadMs.push(ms(t));
  if (sameAsMemory === null) {
    sameAsMemory = loaded.fingerprint === fp
      && loaded.idx.all.length === idx.all.length
      && ['形声', '会意', '象形'].every(t => (loaded.idx.byLiushu.get(t) || []).length === (idx.byLiushu.get(t) || []).length)
      && (loaded.idx.byRadical.get('水') || []).every((r, k) => r.char === idx.byRadical.get('水')[k].char)
      && loaded.idx.gap.length === idx.gap.length;
  }
}
fs.unlinkSync(file);

const result = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: `${process.platform} ${process.arch}`,
  rounds: ROUNDS,
  records: idx.all.length,
  buildMs: Number(buildMs.toFixed(1)),
  fingerprintMs: Number(median(fpMs).toFixed(1)),
  loadMs: Number(median(loadMs).toFixed(1)),
  loadPlusFingerprintMs: Number((median(loadMs) + median(fpMs)).toFixed(1)),
  packMs: Number(packMs.toFixed(1)),
  serializeMs: Number(serializeMs.toFixed(1)),
  fileBytes,
  firstRunExtraMs: Number((packMs + serializeMs).toFixed(1)),
  savedPerStartMs: Number((buildMs - (median(loadMs) + median(fpMs))).toFixed(1)),
  loadedMatchesMemory: sameAsMemory,
  note: '落盘路径的成本必须含指纹计算；只报读回时间会高估收益。savedPerStartMs 为负即表示落盘更慢。',
};

if (OUT) {
  const abs = path.resolve(OUT);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(result, null, 1) + '\n', 'utf8');
  console.log(`已写入 ${abs}`);
} else if (AS_JSON) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`建表 ${result.buildMs}ms | 指纹 ${result.fingerprintMs}ms | 读回 ${result.loadMs}ms | 读回+指纹 ${result.loadPlusFingerprintMs}ms`);
  console.log(`首次额外成本（打包+序列化）${result.firstRunExtraMs}ms | 文件 ${(fileBytes / 1048576).toFixed(1)}MB | 每次启动净省 ${result.savedPerStartMs}ms`);
  console.log(`读回结果与内存索引一致：${result.loadedMatchesMemory}`);
}
