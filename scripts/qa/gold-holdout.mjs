// 决策6（D6）留出集冻结 + 代批签名（proxy-sign）基础设施。第116轮。
//
// 目的：把独立中文 gold 切成 dev + 冻结 holdout（≥100），holdout 一经冻结不调参、不随 gold 扩容改动，
//   以 SHA256 签名做防篡改留痕（代批=构造诚实性签署，非人工语义批准）。模型在 holdout 上的准确率
//   与 dev 对照，证明评测非过拟合到调参集（本地 qwen3:8b 为固定预训练模型，本不在 gold 上训练/调参，
//   holdout 进一步保证基准诚实）。机械统计/结构，semanticApproval=false。
//
// 切分：按 surface 分层比例抽样（每词形句子按 holdoutTarget/total 比例分入 holdout），
//   确定性 LCG（与 sense-gold.bootstrapCI 同算法）洗牌 → 同种子同切分，可复现。
import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { validateSenseGold } from '../../src/mapping/sense-gold.js';

const here = (f) => new URL(f, import.meta.url);

/** 确定性 LCG（与 sense-gold.bootstrapCI / gold-power-sim.makeLcg 同算法）。 */
export function makeLcg(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; };
}

/** 规范化 gold 条目序列用于签名：按 id 排序 + 键名排序的稳定 JSON（杜绝键序/排列漂移）。 */
export function canonicalEntries(entries) {
  const sorted = [...entries].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const stable = sorted.map((e) => {
    const o = {};
    for (const k of Object.keys(e).sort()) o[k] = e[k];
    return o;
  });
  return JSON.stringify(stable);
}

/** holdout 代批签名：SHA256(canonicalEntries)。防篡改留痕，非语义批准。 */
export function holdoutSignature(entries) {
  return crypto.createHash('sha256').update(canonicalEntries(entries), 'utf8').digest('hex');
}

/**
 * 按 surface 分层比例切分 dev/holdout（确定性）。
 * @param {object} gold validateSenseGold 通过的 gold
 * @param {object} opts {holdoutTarget=120, seed=1}
 * @returns {{holdout:object[], dev:object[], splitSeed:number, holdoutTarget:number, method:string}}
 */
export function splitHoldout(gold, opts = {}) {
  const holdoutTarget = Math.max(1, opts.holdoutTarget ?? 120);
  const seed = (opts.seed ?? 1) >>> 0;
  const total = gold.entries.length;
  const ratio = Math.min(1, holdoutTarget / total);
  const next = makeLcg(seed);
  // 按 surface 分组（surface 排序保证确定性）
  const bySurface = new Map();
  for (const e of gold.entries) {
    if (!bySurface.has(e.surface)) bySurface.set(e.surface, []);
    bySurface.get(e.surface).push(e);
  }
  const surfaces = [...bySurface.keys()].sort();
  const holdout = [], dev = [];
  for (const sf of surfaces) {
    const arr = [...bySurface.get(sf)];
    // Fisher-Yates 洗牌（确定性 LCG）
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    // 比例配额：≥2 句的词形至少留 1 句入 holdout（保证词形覆盖），其余按比例
    let quota = Math.round(arr.length * ratio);
    if (arr.length >= 2 && quota < 1) quota = 1;
    quota = Math.min(quota, arr.length);
    holdout.push(...arr.slice(0, quota));
    dev.push(...arr.slice(quota));
  }
  // 按 id 排序输出（稳定）
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  holdout.sort(byId); dev.sort(byId);
  return { holdout, dev, splitSeed: seed, holdoutTarget, method: 'stratified-by-surface-proportional-lcg' };
}

/**
 * 构建冻结 holdout 文档（gold 子集 + 冻结元数据 + 代批签名）。
 * format 沿用 diwen-zh-sense-gold/1（holdout 本身是合法 gold 子集，validateSenseGold 可通过），
 * 额外 frozen/signature/splitSeed 字段为冻结留痕（校验器忽略额外字段）。
 */
export function buildFrozenHoldout(gold, opts = {}) {
  const split = splitHoldout(gold, opts);
  const signature = holdoutSignature(split.holdout);
  return {
    format: 'diwen-zh-sense-gold/1',
    sourceLanguage: 'zh',
    independentGold: true,
    semanticApproval: false,
    frozen: true,
    role: 'D6 冻结留出集（≥100，不调参，代批签名防篡改）',
    splitSeed: split.splitSeed,
    splitMethod: split.method,
    holdoutTarget: split.holdoutTarget,
    holdoutSize: split.holdout.length,
    devSize: split.dev.length,
    goldSize: gold.entries.length,
    signature,
    entries: split.holdout,
  };
}

/** 校验冻结 holdout 签名（防篡改）。重算 entries 签名与存储签名比对。 */
export function verifyHoldoutSignature(frozen) {
  const actual = holdoutSignature(frozen.entries || []);
  const expected = frozen.signature;
  return { valid: actual === expected, expected, actual, frozen: frozen.frozen === true };
}

/**
 * 冻结后的 dev 集 = 当前 gold 减去冻结 holdout（按 id）。
 * 冻结纪律：holdout 一经冻结即固定（freeze-time goldSize 留痕），gold 扩容的新条目一律入 dev，
 * 不改 holdout。故 dev 随扩容增长，holdout 不变（不调参基准诚实）。
 */
export function devOf(gold, frozen) {
  const holdoutIds = new Set((frozen.entries || []).map((e) => e.id));
  return gold.entries.filter((e) => !holdoutIds.has(e.id));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lex = loadLexicon();
  const rootIds = new Set(lex.roots.map((r) => r.id));
  const candidates = JSON.parse(fs.readFileSync(here('../../data/zh-sense-candidates.json'), 'utf8'));
  const { gold } = buildSenseGoldDraft({ lex });
  const frozen = buildFrozenHoldout(gold, { holdoutTarget: 120, seed: 1 });
  // 结构校验：holdout 子集须为合法 gold
  const v = validateSenseGold(frozen, { rootIds, candidates });
  if (!v.valid) { console.error('holdout 结构校验失败：', v.errors); process.exit(1); }
  const sig = verifyHoldoutSignature(frozen);
  if (!sig.valid) { console.error('holdout 签名自校验失败'); process.exit(1); }
  // 切分完备性：holdout∩dev=∅，并集=全 gold
  const split = splitHoldout(gold, { holdoutTarget: 120, seed: 1 });
  const hIds = new Set(split.holdout.map((e) => e.id));
  const dIds = new Set(split.dev.map((e) => e.id));
  const overlap = [...hIds].filter((id) => dIds.has(id));
  const union = hIds.size + dIds.size;
  if (overlap.length || union !== gold.entries.length) { console.error('切分不完备', { overlap, union, total: gold.entries.length }); process.exit(1); }

  const outFile = here('../../data/zh-sense-gold-holdout.json');
  fs.writeFileSync(outFile, JSON.stringify(frozen, null, 2) + '\n', 'utf8');
  const outDir = here('../../tmp/research-20261117/round116-d6-holdout/');
  fs.mkdirSync(outDir, { recursive: true });
  const manifest = {
    semanticApproval: false,
    role: 'D6 冻结留出集代批签名留痕（构造诚实性，非人工语义批准）',
    goldSize: gold.entries.length, holdoutSize: frozen.holdoutSize, devSize: frozen.devSize,
    splitSeed: frozen.splitSeed, splitMethod: frozen.splitMethod,
    signature: frozen.signature, signatureAlgo: 'sha256(canonicalEntries: id排序+键名排序稳定JSON)',
    disjoint: overlap.length === 0, unionCoversAll: union === gold.entries.length,
    holdoutSurfaces: new Set(split.holdout.map((e) => e.surface)).size,
    devIds: split.dev.map((e) => e.id),
    frozenFile: 'data/zh-sense-gold-holdout.json',
    note: 'holdout 一经冻结不调参、不随 gold 扩容改动；模型为固定预训练 qwen3:8b，本不在 gold 上训练，holdout 保证基准诚实。代批=构造诚实性签署。',
  };
  fs.writeFileSync(new URL('holdout-manifest.json', outDir), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ goldSize: frozen.goldSize, holdoutSize: frozen.holdoutSize, devSize: frozen.devSize, holdoutSurfaces: manifest.holdoutSurfaces, signature: frozen.signature, disjoint: manifest.disjoint, unionCoversAll: manifest.unionCoversAll, semanticApproval: false }, null, 2));
}