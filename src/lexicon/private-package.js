// 私有迪文包（Private Diwen Package）—— 主线待审草稿（round181 §11 架构）
// 规范：docs/PRIVATE-PACKAGE-SPEC.md（§3 冲突裁决 / §4 接口 / §5 存储B / §6 校验 / §7 卸载 / §11 pristine+确定性重算）
//
// 核心架构（§11）：
//   1) pristine 存储：每包按作者原样存 <privateDir>/<namespace>/{manifest,concepts,candidates,enhance}.json，
//      不做任何冲突改写；<privateDir>/order.json 记导入序（seq 递增）。
//   2) computeMergedPrivate(baseRoots, orderedPackages[, baseCtx]) 是**纯函数**：按导入序 fold pristine 包，
//      应用 §3 冲突规则，输出合并私有视图 {roots, candidates, enhance, idMap, ...}。无副作用、不写盘、不 mutate 输入。
//   3) import = 校验（撞基础整包拒）→ 存 pristine + 分配 order → 重算。
//      uninstall = 删包目录 + 移 order 条目 → 重算（冲突自动重新裁决到当前正确态，无需记历史/逆向）。
//   4) baseRoots 永不动：任何写盘路径都不触碰基础；卸载做 baseRootsHash 不变断言。
//
// 私有概念字形：无 s3a/s3b（合并视图置 null，共用默认字形）。
// semanticApproval=false 恒成立；本模块只做机械规范，不声称语义正确。
//
// 【主线集成注意】本文件位于 tmp/，故 import 路径为 '../src/...'。
//   迁到 src/lexicon/private-package.js 时改为：
//     '../core/constants.js' / '../core/codespace-policy.js' / '../core/rootcode.js'
//     '../validate/pinyin-guard.js' / '../data-dir.js'
//   详见 tmp/private-package-draft-notes.md。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { BFO, NSM_BY_ID } from '../core/constants.js';
import { CUSTOM_START } from '../core/codespace-policy.js';
import { ROOT_SPACE } from '../core/rootcode.js';
import { isValidPinyin } from '../validate/pinyin-guard.js';
import { dataDir } from '../data-dir.js';
import { loadRoots } from '../data-loader.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PACKAGE_FORMAT = 'diwen-private-package/1';
export const ORDER_FORMAT = 'diwen-private-order/1';
export const CANDIDATES_FORMAT = 'diwen-zh-sense-candidates/1';
export const PRIVATE_ID_MIN = CUSTOM_START;          // 699051
export const PRIVATE_ID_MAX = ROOT_SPACE - 1;        // 1048575
export const PRIVATE_CAPACITY = ROOT_SPACE - CUSTOM_START; // 349525
export const NAMESPACE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
// round274 身份规范：私有包必须带作者名与版本号；名字/作者有长度上限；
// 版本每段 ≤2 位数字（上限 99.99.99），到顶循环回 00.00.01。
export const PKG_NAME_MAX = 64;        // 包名（manifest.name）最长 64 字符
export const PKG_AUTHOR_MAX = 32;       // 作者名最长 32 字符
export const PKG_AUTHOR_DEFAULT = 'Pondsi'; // 导出缺省作者（项目署名）
export const PKG_VERSION_RE = /^\d{1,2}\.\d{1,2}\.\d{1,2}$/; // 每段 1–2 位数字（≤99）

/** 版本循环：next('1.0.0')='01.00.01'；next('99.99.99')='00.00.01'（顶格回绕）。
 *  生成的新版本一律零填充两位——「00.00.01」即规范形；解析接受 1–2 位混合写法。
 */
export function nextPrivateVersion(v) {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/.exec(String(v ?? ''));
  if (!m) throw new Error('版本须为 x.y.z（每段 1–2 位数字）: ' + JSON.stringify(v));
  let ma = +m[1], mi = +m[2], pa = +m[3];
  pa += 1;
  if (pa > 99) { pa = 0; mi += 1; }
  if (mi > 99) { mi = 0; ma += 1; }
  if (ma > 99) { ma = 0; mi = 0; pa = 1; } // 99.99.99 → 00.00.01
  const pad = (n) => String(n).padStart(2, '0');
  return pad(ma) + '.' + pad(mi) + '.' + pad(pa);
}
const SEP = '\u0000';
const SEM_SEP = '\u0001';

// ---------------------------------------------------------------------------
// 0. 通用小工具（全部纯函数）
// ---------------------------------------------------------------------------

/** JSON 深拷贝（包数据均为 JSON 可序列化 plain data）。 */
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

/** 规范化 JSON（键排序）——用于指纹/确定性比较。 */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    const s = JSON.stringify(value);
    return s === undefined ? 'null' : s;
  }
  if (Array.isArray(value)) return '[' + value.map((v) => canonicalJson(v)).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

/** 基础词库指纹（sha256，规范化 JSON）。import/uninstall 全程比对，基础零丢失断言用。 */
export function baseRootsHash(baseRoots) {
  return 'sha256:' + createHash('sha256').update(canonicalJson(baseRoots ?? []), 'utf8').digest('hex');
}

const senseKeyOf = (surface, key) => `${surface}${SEP}${key}`;

/** 方案 B 判重键：lemma_zh + field + bfo_type + nsm 集合等价 + place 结构等价（有序 role:type 序列）。 */
export function semanticKeyOf(c) {
  const nsm = [...new Set((Array.isArray(c?.nsm) ? c.nsm : []).filter((x) => typeof x === 'string'))].sort();
  const place = (Array.isArray(c?.place) ? c.place : []).map((p) => `${p?.role}:${p?.type}`).join('|');
  return [c?.lemma_zh ?? '', c?.field ?? '', c?.bfo_type ?? '', nsm.join(','), place].join(SEM_SEP);
}

/** 从候选文档（{entries:[{surface,senses:[{sense_key}]}]} 或数组）取义项键集合。 */
export function senseKeysOfCandidates(candidates) {
  const set = new Set();
  const entries = Array.isArray(candidates) ? candidates : (candidates?.entries || []);
  for (const e of entries) {
    if (!e || typeof e.surface !== 'string') continue;
    for (const s of (Array.isArray(e.senses) ? e.senses : [])) {
      if (s && typeof s.sense_key === 'string') set.add(senseKeyOf(e.surface, s.sense_key));
    }
  }
  return set;
}

/** 私有目录：opts.privateDir > DIWEN_PRIVATE_DIR > ~/.diwen/private。 */
export function resolvePrivateDir(opts = {}) {
  return opts.privateDir || process.env.DIWEN_PRIVATE_DIR || path.join(os.homedir(), '.diwen', 'private');
}

/** namespace 合法性 + 目录逃逸防护。 */
export function assertSafeNamespace(ns, privateDir) {
  if (typeof ns !== 'string' || !NAMESPACE_RE.test(ns) || ns.includes('..')) {
    throw new Error(`非法 namespace（须匹配 ${NAMESPACE_RE}，禁路径分隔/..）: ${JSON.stringify(ns)}`);
  }
  if (privateDir) {
    const dir = path.resolve(privateDir, ns);
    const root = path.resolve(privateDir);
    if (dir !== root && !dir.startsWith(root + path.sep)) throw new Error(`namespace 目录逃逸: ${ns}`);
  }
  return ns;
}

/** 当前 diwen 版本（读 package.json；失败返回 null，范围校验降级为告警）。 */
export function currentDiwenVersion() {
  for (const p of [path.join(__dirname, '..', 'package.json'), path.join(__dirname, '..', '..', 'package.json')]) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')).version || null; } catch { /* 试下一个 */ }
  }
  return null;
}

function parseVer(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v ?? ''));
  return m ? [+m[1], +m[2], +m[3]] : null;
}
function cmpVer(a, b) { for (let i = 0; i < 3; i += 1) { if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; } return 0; }
/** 极简 semver 范围：* / =x / >=x / >x / <=x / <x / ^x / ~x。 */
export function satisfiesVersion(version, range) {
  if (!range || range === '*') return true;
  const v = parseVer(version);
  if (!v) return false;
  const m = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(String(range).trim());
  if (!m) return false;
  const op = m[1] || '=';
  const r = parseVer(m[2]);
  if (!r) return false;
  const c = cmpVer(v, r);
  switch (op) {
    case '>=': return c >= 0;
    case '>': return c > 0;
    case '<=': return c <= 0;
    case '<': return c < 0;
    case '^': return v[0] === r[0] && c >= 0;
    case '~': return v[0] === r[0] && v[1] === r[1] && c >= 0;
    default: return c === 0;
  }
}

const SECRET_PATTERNS = [
  /(?:api[_-]?key|apikey|secret|passwd|password|access[_-]?token|credential)["']?\s*[:=]\s*["'][^"']{8,}/i,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bsk-[A-Za-z0-9]{20,}\b/,
];

// ---------------------------------------------------------------------------
// 1. 包规范化（不改写内容，只统一外形）
// ---------------------------------------------------------------------------

/** 统一为 {manifest, concepts, candidates:{entries}, enhance}（深拷贝，输入不动）。 */
export function normalizePackage(pkg) {
  if (!pkg || typeof pkg !== 'object') throw new Error('包必须是对象 {manifest,concepts,candidates?,enhance?}');
  const manifest = clone(pkg.manifest) || {};
  const concepts = clone(Array.isArray(pkg.concepts) ? pkg.concepts : []);
  const rawCand = pkg.candidates;
  const entries = Array.isArray(rawCand) ? rawCand : (rawCand?.entries || []);
  const candidates = { format: rawCand?.format || CANDIDATES_FORMAT, sourceLanguage: rawCand?.sourceLanguage || 'zh', entries: clone(entries) || [] };
  const enhance = clone(pkg.enhance && typeof pkg.enhance === 'object' ? pkg.enhance : {}) || {};
  return { manifest, concepts, candidates, enhance };
}

const namespaceOf = (pkg, fallback) => pkg?.manifest?.namespace || pkg?.namespace || fallback;

/** 把 orderedPackages 归一为 [{namespace, seq, pkg}] 并按 (seq, namespace) 确定性排序。
 *  接受：pristine 包数组（数组序即导入序）或 {namespace, seq, pkg} 条目数组。 */
function normalizeOrder(orderedPackages) {
  const items = (Array.isArray(orderedPackages) ? orderedPackages : []).map((it, i) => {
    const p = it && it.pkg ? it.pkg : it;
    const seq = Number.isFinite(it?.seq) ? it.seq : (Number.isFinite(it?.order) ? it.order : i);
    return { namespace: namespaceOf(p, `pkg${i}`), seq, pkg: p, index: i };
  });
  items.sort((a, b) => (a.seq - b.seq) || (a.namespace < b.namespace ? -1 : a.namespace > b.namespace ? 1 : 0) || (a.index - b.index));
  return items;
}

// ---------------------------------------------------------------------------
// 2. 核心：computeMergedPrivate（纯函数，§11.2）
// ---------------------------------------------------------------------------

/**
 * 按导入序 fold pristine 包，应用 §3 冲突规则，输出合并私有视图。
 *
 * @param {Array} baseRoots 基础概念（只读，永不改写）
 * @param {Array} orderedPackages pristine 包数组（数组序=导入序）或 [{namespace,seq,pkg}]
 * @param {object} [baseCtx] { candidates: 基础候选文档, enhance: 基础增强, keepCoordinates: false }
 *   - candidates 提供时才能检测「义项键撞基础」（§3 整包拒绝）；缺省则跳过该项并告警。
 *   - keepCoordinates=true 仅用于兼容旧 DIWEN_PRIVATE_LEXICON（保留作者坐标）；默认 false → s3a/s3b=null。
 * @returns {{roots:Array, candidates:object, enhance:object, idMap:object,
 *            remaps:Array, dedup:Array, overrides:Array, enhanceOverrides:Array,
 *            rejected:Array, dangling:Array, warnings:Array, stats:object}}
 *
 * 确定性保证：无 Date/随机/fs；Map 插入序 + 显式比较器排序；空闲 id 用单调游标取最小可用位。
 * 相同 (baseRoots, orderedPackages, baseCtx) 必得逐字节相同输出。
 */
export function computeMergedPrivate(baseRoots, orderedPackages, baseCtx = {}) {
  const base = Array.isArray(baseRoots) ? baseRoots : [];
  const baseIds = new Set(base.map((r) => r?.id));
  const baseLemmaZh = new Set(base.map((r) => r?.lemma_zh).filter((x) => typeof x === 'string' && x));
  const baseLemmaEn = new Set(base.map((r) => r?.lemma_en).filter((x) => typeof x === 'string' && x));
  const baseSenseKeys = senseKeysOfCandidates(baseCtx?.candidates);
  const warnings = [];
  if (!baseCtx?.candidates) warnings.push('未提供 baseCtx.candidates：跳过「义项键撞基础」检测（主线 loadLexicon 须传基础候选表）');

  const pkgs = normalizeOrder(orderedPackages);

  const roots = [];                       // 合并私有概念
  const occupied = new Set(baseIds);      // 已占用 id（基础 + 已合并私有）
  const ownerOf = new Map();              // id -> namespace（'__base__' 表示基础）
  for (const id of baseIds) ownerOf.set(id, '__base__');
  let cursor = PRIVATE_ID_MIN;            // 单调游标：fold 期间 id 只增不减 → 最小空闲位分配确定
  const bySem = new Map();                // 方案B 语义键 -> 已合并 root（真重复去重）
  const byId = new Map();                 // 合并后 id -> root
  const lemmaZhIndex = new Map();         // lemma_zh -> [id]（同形多义共存）
  const surfaces = new Map();             // surface -> Map(sense_key -> {sense, namespace, seq})
  const enh = new Map();                  // surface -> {contrastive:Map, fewshot:[], notes, namespaces:Set}
  const idMap = {};                       // namespace -> { 原建议id: 合并后id }
  const remaps = [];
  const dedup = [];
  const overrides = [];
  const enhanceOverrides = [];
  const rejected = [];
  const dangling = [];
  const coexist = { lemmaZh: [], lemmaEn: [] };

  const nextFreeId = () => {
    while (occupied.has(cursor)) cursor += 1;
    if (cursor > PRIVATE_ID_MAX) throw new Error(`私有分区已耗尽（${PRIVATE_ID_MIN}..${PRIVATE_ID_MAX}）`);
    return cursor;
  };

  for (const item of pkgs) {
    const ns = item.namespace;
    const norm = normalizePackage(item.pkg);
    const errors = [];

    // ── 2.1 整包合法性预检（撞基础 / id 越界 → 整包拒绝，不部分合并）
    if (!Array.isArray(item.pkg?.concepts)) errors.push('concepts 必须是数组');
    norm.concepts.forEach((c, i) => {
      const p = `concepts[${i}]`;
      if (!Number.isInteger(c?.id)) errors.push(`${p}.id 非整数: ${c?.id}`);
      else if (c.id < PRIVATE_ID_MIN || c.id > PRIVATE_ID_MAX) errors.push(`${p}.id 越界（须 ${PRIVATE_ID_MIN}..${PRIVATE_ID_MAX}）: ${c.id}`);
      else if (baseIds.has(c.id)) errors.push(`${p}.id 撞基础: ${c.id}`);
      if (typeof c?.lemma_zh === 'string' && baseLemmaZh.has(c.lemma_zh)) errors.push(`${p}.lemma_zh 撞基础: ${c.lemma_zh}`);
      if (typeof c?.lemma_en === 'string' && c.lemma_en && baseLemmaEn.has(c.lemma_en)) errors.push(`${p}.lemma_en 撞基础: ${c.lemma_en}`);
    });
    for (const e of norm.candidates.entries) {
      if (!e || typeof e.surface !== 'string') { errors.push('candidates.entries[].surface 缺失'); continue; }
      for (const s of (Array.isArray(e.senses) ? e.senses : [])) {
        if (!s || typeof s.sense_key !== 'string') { errors.push(`candidates「${e.surface}」sense_key 缺失`); continue; }
        if (baseSenseKeys.has(senseKeyOf(e.surface, s.sense_key))) errors.push(`义项键撞基础（整包拒绝）: ${e.surface}/${s.sense_key}`);
      }
    }
    for (const [sf, e] of Object.entries(norm.enhance)) {
      for (const k of Object.keys(e?.contrastive || {})) {
        if (baseSenseKeys.has(senseKeyOf(sf, k))) errors.push(`enhance contrastive 键撞基础义项: ${sf}/${k}`);
      }
    }
    if (errors.length) { rejected.push({ namespace: ns, seq: item.seq, errors }); continue; }

    idMap[ns] = idMap[ns] || {};

    // ── 2.2 概念 fold：方案B 去重 → id 碰撞重映射 → 同名共存
    for (const c of norm.concepts) {
      const semKey = semanticKeyOf(c);
      const prev = bySem.get(semKey);
      if (prev) {
        // 真重复（lemma_zh+field+bfo_type+nsm集合+place结构 全同）→ 去重，引用重定向到既有概念
        idMap[ns][String(c.id)] = prev.id;
        dedup.push({ namespace: ns, suggestedId: c.id, duplicateOf: prev.id, lemma_zh: c.lemma_zh, keptNamespace: prev.namespace });
        continue;
      }
      let finalId = c.id;
      if (occupied.has(finalId)) {
        const from = finalId;
        finalId = nextFreeId();
        remaps.push({ namespace: ns, from, to: finalId, reason: 'private-id-collision', collidedWith: ownerOf.get(from) ?? null });
      }
      occupied.add(finalId);
      ownerOf.set(finalId, ns);
      if (finalId >= cursor) cursor = finalId + 1;
      const root = {
        ...clone(c),
        id: finalId,
        s3a: baseCtx?.keepCoordinates && Number.isInteger(c?.s3a) ? c.s3a : null,
        s3b: baseCtx?.keepCoordinates && Number.isInteger(c?.s3b) ? c.s3b : null,
        private: true,
        namespace: ns,
      };
      roots.push(root);
      bySem.set(semKey, root);
      byId.set(finalId, root);
      idMap[ns][String(c.id)] = finalId;
      if (!lemmaZhIndex.has(root.lemma_zh)) lemmaZhIndex.set(root.lemma_zh, []);
      lemmaZhIndex.get(root.lemma_zh).push(finalId);
    }

    // ── 2.3 候选 fold：私有间义项键碰撞 → 后导入覆盖先导入（按 order）
    for (const e of norm.candidates.entries) {
      if (!surfaces.has(e.surface)) surfaces.set(e.surface, new Map());
      const bucket = surfaces.get(e.surface);
      for (const s of (Array.isArray(e.senses) ? e.senses : [])) {
        const orig = s.concept;
        let concept = null;
        if (orig === null || orig === undefined) concept = null;               // verbatim 义项（公理④）
        else if (Object.prototype.hasOwnProperty.call(idMap[ns], String(orig))) concept = idMap[ns][String(orig)];
        else if (baseIds.has(orig)) { concept = orig; warnings.push(`「${e.surface}/${s.sense_key}」引用基础概念 ${orig}（跨分区引用，${ns}）`); }
        else if (byId.has(orig)) { concept = orig; warnings.push(`「${e.surface}/${s.sense_key}」跨包引用私有概念 ${orig}（${ns}）`); }
        else {
          concept = null;
          dangling.push({ namespace: ns, surface: e.surface, sense_key: s.sense_key, concept: orig, fix: 'null-ed' });
          warnings.push(`悬空引用已修（concept→null）: ${ns}「${e.surface}/${s.sense_key}」→ ${orig}`);
        }
        const out = { ...clone(s), concept, private: true, namespace: ns };
        const prev = bucket.get(s.sense_key);
        if (prev) overrides.push({ surface: e.surface, sense_key: s.sense_key, from: prev.namespace, to: ns, seq: item.seq });
        bucket.set(s.sense_key, { sense: out, namespace: ns, seq: item.seq }); // Map.set 保留原插入位置 → 顺序确定
      }
    }

    // ── 2.4 增强 fold：contrastive 按键后覆前；fewshot 去重合并；notes 后覆前
    for (const [sf, e] of Object.entries(norm.enhance)) {
      if (!enh.has(sf)) enh.set(sf, { contrastive: new Map(), fewshot: [], fewshotIndex: new Map(), notes: '', namespaces: new Set() });
      const b = enh.get(sf);
      b.namespaces.add(ns);
      for (const [k, v] of Object.entries(e?.contrastive || {})) {
        if (baseSenseKeys.has(senseKeyOf(sf, k))) continue; // 防御：撞基础键不并入（导入已拒）
        if (b.contrastive.has(k)) enhanceOverrides.push({ surface: sf, sense_key: k, to: ns });
        b.contrastive.set(k, v);
      }
      for (const f of (Array.isArray(e?.fewshot) ? e.fewshot : [])) {
        if (!f || typeof f.sentence !== 'string') continue;
        const fk = `${f.sense_key}${SEP}${f.sentence}`;
        const rec = { ...clone(f), namespace: ns };
        if (b.fewshotIndex.has(fk)) b.fewshot[b.fewshotIndex.get(fk)] = rec;
        else { b.fewshotIndex.set(fk, b.fewshot.length); b.fewshot.push(rec); }
      }
      if (typeof e?.notes === 'string' && e.notes) b.notes = e.notes;
    }
  }

  // ── 2.5 同名共存登记（私有间 lemma_zh/lemma_en 同名不报错）
  for (const [lemma, ids] of lemmaZhIndex) if (ids.length > 1) coexist.lemmaZh.push({ lemma_zh: lemma, ids: [...ids] });
  const enIndex = new Map();
  for (const r of roots) {
    if (typeof r.lemma_en !== 'string' || !r.lemma_en) continue;
    if (!enIndex.has(r.lemma_en)) enIndex.set(r.lemma_en, []);
    enIndex.get(r.lemma_en).push(r.id);
  }
  for (const [lemma, ids] of enIndex) if (ids.length > 1) coexist.lemmaEn.push({ lemma_en: lemma, ids: [...ids] });

  // ── 2.6 输出候选（surface 首现序 / sense_key 首现序，覆盖内容原位替换）
  const entries = [];
  let senseCount = 0;
  for (const [surface, bucket] of surfaces) {
    const senses = [...bucket.values()].map((v) => v.sense);
    senseCount += senses.length;
    entries.push({ surface, senses, private: true, namespaces: [...new Set([...bucket.values()].map((v) => v.namespace))] });
  }
  const candidates = { format: CANDIDATES_FORMAT, sourceLanguage: 'zh', private: true, semanticApproval: false, entries };

  // ── 2.7 输出增强（剪孤儿：无剩余私有义项的面/键/few-shot 剔除；覆盖缺口告警）
  const enhance = {};
  for (const [sf, b] of enh) {
    const bucket = surfaces.get(sf);
    if (!bucket || bucket.size === 0) { warnings.push(`enhance 面「${sf}」无剩余私有义项 → 剔除（卸载后自动）`); continue; }
    const keys = new Set(bucket.keys());
    const contrastive = {};
    for (const [k, v] of b.contrastive) {
      if (!keys.has(k)) { warnings.push(`enhance contrastive 孤儿键「${sf}/${k}」→ 剔除`); continue; }
      contrastive[k] = v;
    }
    const fewshot = [];
    for (const f of b.fewshot) {
      if (!keys.has(f.sense_key)) { warnings.push(`enhance few-shot 孤儿义项「${sf}/${f.sense_key}」→ 剔除`); continue; }
      fewshot.push(f);
    }
    for (const k of keys) if (!(k in contrastive)) warnings.push(`enhance 覆盖缺口「${sf}/${k}」（覆盖不变式告警）`);
    enhance[sf] = { contrastive, fewshot, notes: b.notes || '', private: true, namespaces: [...b.namespaces] };
  }

  return {
    roots,
    candidates,
    enhance,
    idMap,
    remaps,
    dedup,
    overrides,
    enhanceOverrides,
    rejected,
    dangling,
    coexist,
    warnings,
    stats: {
      packages: pkgs.length,
      accepted: pkgs.length - rejected.length,
      rejected: rejected.length,
      concepts: roots.length,
      senses: senseCount,
      enhanceSurfaces: Object.keys(enhance).length,
      remapped: remaps.length,
      deduped: dedup.length,
      overridden: overrides.length,
    },
  };
}

// ---------------------------------------------------------------------------
// 3. 校验层（§6）
// ---------------------------------------------------------------------------

/** installedPrivate 归一为「已合并私有视图」：可传 pristine 数组 / {namespace,seq,pkg} 数组 / 已合并视图。 */
function mergedInstalled(baseRoots, installedPrivate, baseCtx) {
  if (!installedPrivate) return computeMergedPrivate(baseRoots, [], baseCtx);
  if (Array.isArray(installedPrivate)) return computeMergedPrivate(baseRoots, installedPrivate, baseCtx);
  if (Array.isArray(installedPrivate.roots) || installedPrivate.candidates) return installedPrivate;
  return computeMergedPrivate(baseRoots, [], baseCtx);
}

function loadHoldout(opts = {}) {
  if (opts.holdout) return Array.isArray(opts.holdout) ? opts.holdout : (opts.holdout.entries || []);
  if (opts.holdout === null) return [];
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(dataDir(), 'zh-sense-gold-holdout.json'), 'utf8'));
    return doc.entries || [];
  } catch { return []; }
}

const normSentence = (s) => String(s ?? '').replace(/\s+/g, '').replace(/[，。！？；：、,.!?;:"'“”‘’（）()【】\[\]~—-]/g, '');

/**
 * 校验私有包（结构/语义/基础兼容/碰撞/引用完整性/公理④⑤/安全）。
 * @returns {{valid:boolean, errors:string[], warnings:string[], conflicts:object}}
 * conflicts: {baseConflicts, idCollisions, lemmaZhCoexist, lemmaEnCoexist, senseKeyOverrides, duplicates, namespace}
 */
export function validatePrivatePackage(pkg, baseRoots, installedPrivate = null, opts = {}) {
  const errors = [];
  const warnings = [];
  const conflicts = {
    baseConflicts: [], idCollisions: [], lemmaZhCoexist: [], lemmaEnCoexist: [],
    senseKeyOverrides: [], duplicates: [], namespace: null,
  };
  let norm;
  try { norm = normalizePackage(pkg); } catch (e) { return { valid: false, errors: [e.message], warnings, conflicts }; }
  const base = Array.isArray(baseRoots) ? baseRoots : [];
  const baseCtx = opts.baseCtx || { candidates: opts.baseCandidates || null, enhance: opts.baseEnhance || null };
  const merged = mergedInstalled(base, installedPrivate, baseCtx);
  const m = norm.manifest || {};

  // ── 3.1 结构
  if (m.format !== PACKAGE_FORMAT) errors.push(`manifest.format 须为 ${PACKAGE_FORMAT}（当前 ${JSON.stringify(m.format)}）`);
  const ns = m.namespace;
  if (typeof ns !== 'string' || !NAMESPACE_RE.test(ns) || ns.includes('..')) errors.push(`manifest.namespace 非法: ${JSON.stringify(ns)}`);
  else conflicts.namespace = ns;
  if (typeof m.version !== 'string' || !parseVer(m.version)) errors.push(`manifest.version 须为 semver（当前 ${JSON.stringify(m.version)}）`);
  // round274 身份规范：名字 ≤64、作者非空且 ≤32、版本每段 ≤2 位（上限 99.99.99）
  if (typeof m.name !== 'string' || !m.name.trim() || m.name.length > PKG_NAME_MAX) errors.push(`manifest.name 须非空且 ≤${PKG_NAME_MAX} 字符（当前 ${JSON.stringify(m.name)}）`);
  if (typeof m.author !== 'string' || !m.author.trim()) errors.push('manifest.author 缺失（私有包必须带作者名）');
  else if (m.author.length > PKG_AUTHOR_MAX) errors.push(`manifest.author 超长（${m.author.length} > ${PKG_AUTHOR_MAX}）`);
  if (typeof m.version === 'string' && !PKG_VERSION_RE.test(m.version)) errors.push(`manifest.version 每段须 ≤2 位数字（上限 99.99.99，当前 ${JSON.stringify(m.version)}）`);
  if (!Array.isArray(pkg?.concepts)) errors.push('concepts 必须是数组');
  if (norm.concepts.length === 0) warnings.push('concepts 为空包（导入 no-op）');
  if (norm.concepts.length > PRIVATE_CAPACITY) errors.push(`concepts 数 ${norm.concepts.length} 超私有分区容量 ${PRIVATE_CAPACITY}`);
  if (m.semanticApproval === true) errors.push('semanticApproval 必须为 false（机械规范≠语义批准）');
  if (m.signature != null) warnings.push('signature 非空：本实现不验签（主线可选接入）');

  // ── 3.2 安全（禁密钥/凭据）
  const blob = canonicalJson(norm);
  for (const re of SECRET_PATTERNS) if (re.test(blob)) { errors.push(`包内疑似密钥/凭据（拒绝导入）: ${re}`); break; }

  // ── 3.3 基础兼容
  const bc = m.baseCompatibility || {};
  const actualHash = baseRootsHash(base);
  if (bc.baseRootsHash && bc.baseRootsHash !== actualHash) {
    warnings.push(`baseRootsHash 漂移（包 ${bc.baseRootsHash} ≠ 当前 ${actualHash}）→ 按当前基础重新检测碰撞`);
  }
  if (bc.customStart !== undefined && bc.customStart !== PRIVATE_ID_MIN) warnings.push(`baseCompatibility.customStart=${bc.customStart} ≠ 当前 ${PRIVATE_ID_MIN}`);
  const ver = opts.diwenVersion || currentDiwenVersion();
  if (bc.diwenVersion && ver && !satisfiesVersion(ver, bc.diwenVersion)) warnings.push(`diwenVersion 范围不满足: 需 ${bc.diwenVersion}，当前 ${ver}`);
  if (bc.diwenVersion && !ver) warnings.push('无法读取当前 diwen 版本，跳过 diwenVersion 范围校验');

  // ── 3.4 逐概念语义校验 + 碰撞
  const baseIds = new Set(base.map((r) => r?.id));
  const baseLemmaZh = new Set(base.map((r) => r?.lemma_zh).filter(Boolean));
  const baseLemmaEn = new Set(base.map((r) => r?.lemma_en).filter(Boolean));
  const baseSenseKeys = senseKeysOfCandidates(baseCtx.candidates);
  const mergedIds = new Set((merged.roots || []).map((r) => r.id));
  const mergedOwner = new Map((merged.roots || []).map((r) => [r.id, r.namespace]));
  const mergedSem = new Map((merged.roots || []).map((r) => [semanticKeyOf(r), r]));
  const mergedLemmaZh = new Map();
  const mergedLemmaEn = new Map();
  for (const r of (merged.roots || [])) {
    if (r.lemma_zh) mergedLemmaZh.set(r.lemma_zh, (mergedLemmaZh.get(r.lemma_zh) || 0) + 1);
    if (r.lemma_en) mergedLemmaEn.set(r.lemma_en, (mergedLemmaEn.get(r.lemma_en) || 0) + 1);
  }
  const mergedSenseKeys = new Map();
  for (const e of (merged.candidates?.entries || [])) {
    for (const s of (e.senses || [])) mergedSenseKeys.set(senseKeyOf(e.surface, s.sense_key), s.namespace);
  }

  const seenIds = new Set();
  const pkgIds = new Set();
  norm.concepts.forEach((c, i) => {
    const p = `concepts[${i}]`;
    // id 分区
    if (!Number.isInteger(c?.id)) errors.push(`${p}.id 必须是整数`);
    else if (c.id < PRIVATE_ID_MIN || c.id > PRIVATE_ID_MAX) {
      errors.push(`${p}.id 越界（须 ${PRIVATE_ID_MIN}..${PRIVATE_ID_MAX}）: ${c.id}`);
      conflicts.baseConflicts.push({ kind: 'id-out-of-range', id: c.id });
    } else if (baseIds.has(c.id)) {
      errors.push(`${p}.id 撞基础概念: ${c.id}`);
      conflicts.baseConflicts.push({ kind: 'id-base', id: c.id });
    } else if (seenIds.has(c.id)) errors.push(`${p}.id 包内重复: ${c.id}`);
    else {
      seenIds.add(c.id);
      pkgIds.add(c.id);
      if (mergedIds.has(c.id)) conflicts.idCollisions.push({ id: c.id, occupiedBy: mergedOwner.get(c.id) ?? null, action: 'remap' });
    }
    // lemma_zh（公理⑤锚：纯文本禁下划线/控制字符）
    if (typeof c?.lemma_zh !== 'string' || !c.lemma_zh) errors.push(`${p}.lemma_zh 缺失（公理⑤锚）`);
    else {
      if (c.lemma_zh.includes('_')) errors.push(`${p}.lemma_zh 含内部标记下划线: ${c.lemma_zh}`);
      if (/[\u0000-\u001f\ufffd]/.test(c.lemma_zh)) errors.push(`${p}.lemma_zh 含控制字符/替换字符`);
      if (baseLemmaZh.has(c.lemma_zh)) {
        errors.push(`${p}.lemma_zh 撞基础（整包拒绝）: ${c.lemma_zh}`);
        conflicts.baseConflicts.push({ kind: 'lemma_zh-base', lemma_zh: c.lemma_zh });
      } else if (mergedLemmaZh.has(c.lemma_zh)) {
        const semPrev = mergedSem.get(semanticKeyOf(c));
        if (semPrev) conflicts.duplicates.push({ lemma_zh: c.lemma_zh, suggestedId: c.id, duplicateOf: semPrev.id, namespace: semPrev.namespace, action: 'dedup' });
        else conflicts.lemmaZhCoexist.push({ lemma_zh: c.lemma_zh, action: 'coexist' });
      }
    }
    // lemma_en（可选技术标识）
    if (c?.lemma_en != null && c.lemma_en !== '') {
      if (typeof c.lemma_en !== 'string') errors.push(`${p}.lemma_en 须为字符串`);
      else if (baseLemmaEn.has(c.lemma_en)) {
        errors.push(`${p}.lemma_en 撞基础（整包拒绝）: ${c.lemma_en}`);
        conflicts.baseConflicts.push({ kind: 'lemma_en-base', lemma_en: c.lemma_en });
      } else if (mergedLemmaEn.has(c.lemma_en)) conflicts.lemmaEnCoexist.push({ lemma_en: c.lemma_en, action: 'coexist' });
    }
    // field / bfo / place / nsm
    if (typeof c?.field !== 'string' || !c.field) errors.push(`${p}.field 缺失`);
    if (!c?.bfo_type || !BFO[c.bfo_type]) errors.push(`${p}.bfo_type 非法: ${c?.bfo_type}`);
    if (!Array.isArray(c?.place) || c.place.length === 0) errors.push(`${p}.place 须为非空数组`);
    else c.place.forEach((pl, j) => {
      if (!/^[CLSTVXMKN]$/.test(pl?.role ?? '')) errors.push(`${p}.place[${j}].role 非法: ${pl?.role}`);
      if (!pl?.type || (!BFO[pl.type] && pl.type !== 'Any')) errors.push(`${p}.place[${j}].type 非法: ${pl?.type}`);
    });
    if (c?.nsm != null) {
      if (!Array.isArray(c.nsm)) errors.push(`${p}.nsm 须为数组`);
      else c.nsm.forEach((n) => { if (!NSM_BY_ID[n]) errors.push(`${p}.nsm 含未知原语: ${n}（库存 NSM_BY_ID ${Object.keys(NSM_BY_ID).length} 条）`); });
    }
    // pinyin 逐字带调
    const chars = typeof c?.lemma_zh === 'string' ? Array.from(c.lemma_zh) : [];
    if (!Array.isArray(c?.pinyin) || c.pinyin.length === 0) errors.push(`${p}.pinyin 缺失（须逐字带调）`);
    else {
      if (chars.length && c.pinyin.length !== chars.length) errors.push(`${p}.pinyin 音节数 ${c.pinyin.length} ≠ lemma_zh 字数 ${chars.length}`);
      c.pinyin.forEach((sy, j) => {
        if (!isValidPinyin(sy)) errors.push(`${p}.pinyin[${j}] 非法（小写+调符，禁数字调/大写/v/空格）: ${JSON.stringify(sy)}`);
        else if (!/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(sy)) warnings.push(`${p}.pinyin[${j}] 无调符（轻声?）: ${sy}`);
      });
    }
    // definitionZh（公理④不伪造）
    if (typeof c?.definitionZh !== 'string' || !c.definitionZh.trim()) errors.push(`${p}.definitionZh 缺失（公理④）`);
    else if (c.definitionZh.trim() === c.lemma_zh) warnings.push(`${p}.definitionZh 与 lemma_zh 相同（循环释义）`);
    // 字形：私有概念不应带坐标
    if (c?.s3a != null || c?.s3b != null) warnings.push(`${p} 含字形坐标 s3a/s3b（私有包不应有；合并视图置 null 共用默认字形）`);
    if (c?.namespace && ns && c.namespace !== ns) warnings.push(`${p}.namespace=${c.namespace} 与 manifest.namespace=${ns} 不一致`);
    if (c?.private === false) warnings.push(`${p}.private=false（合并视图将标 private:true）`);
  });

  // ── 3.5 候选：结构 + 义项键碰撞 + 引用完整性
  const pkgSenseKeys = new Map(); // surface -> Set(sense_key)
  for (const e of norm.candidates.entries) {
    if (!e || typeof e.surface !== 'string' || !e.surface) { errors.push('candidates.entries[].surface 缺失'); continue; }
    if (!Array.isArray(e.senses)) { errors.push(`candidates「${e.surface}」.senses 须为数组`); continue; }
    if (!pkgSenseKeys.has(e.surface)) pkgSenseKeys.set(e.surface, new Set());
    const keys = pkgSenseKeys.get(e.surface);
    for (const s of e.senses) {
      if (!s || typeof s.sense_key !== 'string' || !s.sense_key) { errors.push(`candidates「${e.surface}」sense_key 缺失`); continue; }
      const sk = senseKeyOf(e.surface, s.sense_key);
      if (keys.has(s.sense_key)) errors.push(`candidates「${e.surface}」sense_key 包内重复: ${s.sense_key}`);
      keys.add(s.sense_key);
      if (baseSenseKeys.has(sk)) {
        errors.push(`义项键撞基础（整包拒绝，不污染基础）: ${e.surface}/${s.sense_key}`);
        conflicts.baseConflicts.push({ kind: 'sense-key-base', surface: e.surface, sense_key: s.sense_key });
      } else if (mergedSenseKeys.has(sk)) {
        conflicts.senseKeyOverrides.push({ surface: e.surface, sense_key: s.sense_key, from: mergedSenseKeys.get(sk), to: ns, action: 'override' });
      }
      if (s.concept === null || s.concept === undefined) warnings.push(`candidates「${e.surface}/${s.sense_key}」concept=null（verbatim 义项，公理④）`);
      else if (!Number.isInteger(s.concept)) errors.push(`candidates「${e.surface}/${s.sense_key}」.concept 须为整数或 null`);
      else if (!pkgIds.has(s.concept)) {
        if (baseIds.has(s.concept)) warnings.push(`candidates「${e.surface}/${s.sense_key}」引用基础概念 ${s.concept}（跨分区引用）`);
        else if (mergedIds.has(s.concept)) warnings.push(`candidates「${e.surface}/${s.sense_key}」跨包引用私有概念 ${s.concept}（卸载该包可能悬空）`);
        else errors.push(`candidates「${e.surface}/${s.sense_key}」.concept 引用无效 id: ${s.concept}`);
      }
      if (typeof s.definitionZh !== 'string' || !s.definitionZh.trim()) warnings.push(`candidates「${e.surface}/${s.sense_key}」缺 definitionZh`);
      if (s.pinyin != null && !isValidPinyin(s.pinyin)) errors.push(`candidates「${e.surface}/${s.sense_key}」.pinyin 非法: ${JSON.stringify(s.pinyin)}`);
    }
  }

  // ── 3.6 增强：覆盖不变式 + few-shot 零 holdout 泄漏 + 孤儿
  const holdout = loadHoldout(opts);
  const holdoutTexts = holdout.map((h) => normSentence(h?.text)).filter((t) => t.length >= 6);
  for (const [sf, e] of Object.entries(norm.enhance)) {
    const keys = pkgSenseKeys.get(sf);
    if (!keys || keys.size === 0) { errors.push(`enhance 面「${sf}」在包候选中不存在（孤儿）`); continue; }
    const contrastive = e?.contrastive || {};
    for (const k of keys) if (!(k in contrastive)) errors.push(`enhance「${sf}」contrastive 未覆盖义项 ${k}（覆盖不变式）`);
    for (const k of Object.keys(contrastive)) {
      if (baseSenseKeys.has(senseKeyOf(sf, k))) {
        errors.push(`enhance「${sf}/${k}」键撞基础义项（整包拒绝）`);
        conflicts.baseConflicts.push({ kind: 'enhance-key-base', surface: sf, sense_key: k });
      } else if (!keys.has(k)) warnings.push(`enhance「${sf}/${k}」非本包义项（合并时剪除）`);
      if (typeof contrastive[k] !== 'string' || !contrastive[k].trim()) errors.push(`enhance「${sf}/${k}」contrastive 须为非空字符串`);
    }
    for (const f of (Array.isArray(e?.fewshot) ? e.fewshot : [])) {
      if (!f || typeof f.sentence !== 'string' || !f.sentence.trim()) { errors.push(`enhance「${sf}」fewshot.sentence 缺失`); continue; }
      if (!keys.has(f.sense_key)) errors.push(`enhance「${sf}」fewshot.sense_key 非本包义项: ${f.sense_key}`);
      const ns2 = normSentence(f.sentence);
      if (holdoutTexts.some((t) => t === ns2)) errors.push(`enhance「${sf}」few-shot 与 holdout 句子完全相同（泄漏，拒绝）: ${f.sentence}`);
      else if (holdoutTexts.some((t) => ns2.includes(t) || t.includes(ns2))) warnings.push(`enhance「${sf}」few-shot 与 holdout 句子高度重叠（疑似泄漏）: ${f.sentence}`);
      if (f.source === 'holdout') errors.push(`enhance「${sf}」fewshot.source=holdout（泄漏，拒绝）`);
    }
    if (e?.notes != null && typeof e.notes !== 'string') errors.push(`enhance「${sf}」.notes 须为字符串`);
  }

  // ── 3.7 依赖 / counts / 命名空间生命周期
  for (const d of (Array.isArray(m.dependencies) ? m.dependencies : [])) {
    if (typeof d !== 'string') { errors.push(`manifest.dependencies 项须为字符串 namespace@version: ${JSON.stringify(d)}`); continue; }
    const depNs = d.split('@')[0];
    const installed = (merged.roots || []).some((r) => r.namespace === depNs);
    if (!installed) warnings.push(`依赖包未安装: ${d}（主线可选硬门禁）`);
  }
  if (m.counts) {
    const actual = { concepts: norm.concepts.length, senses: norm.candidates.entries.reduce((n, e) => n + (e.senses?.length || 0), 0), enhance: Object.keys(norm.enhance).length };
    for (const k of ['concepts', 'senses', 'enhance']) {
      if (m.counts[k] !== undefined && m.counts[k] !== actual[k]) warnings.push(`manifest.counts.${k}=${m.counts[k]} ≠ 实际 ${actual[k]}`);
    }
  }
  if (ns) {
    const installedNs = new Set((merged.roots || []).map((r) => r.namespace));
    const prevEntries = Array.isArray(installedPrivate) ? installedPrivate : [];
    const prevPkg = prevEntries.map((it) => (it && it.pkg ? it.pkg : it)).find((p) => p?.manifest?.namespace === ns);
    if (installedNs.has(ns) || prevPkg) {
      if (prevPkg && prevPkg.manifest?.version === m.version) warnings.push(`同 namespace+version 已安装（幂等导入 no-op）: ${ns}@${m.version}`);
      else warnings.push(`同 namespace 已安装（升级：先卸旧再装新）: ${ns}`);
    }
  }

  return { valid: errors.length === 0, errors, warnings, conflicts };
}

// ---------------------------------------------------------------------------
// 4. 导出（§4.2 exportPrivatePackage）
// ---------------------------------------------------------------------------

function readJsonSafe(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }

/**
 * 从词库导出私有包（只取私有概念 id≥CUSTOM_START 或 private:true）。
 * @param {object|Array} lex buildIndex 结果或 roots 数组
 * @param {object} opts {namespace*, name, version, author, license, description, ids, fields,
 *                       candidates:doc|true, enhance:doc|true, baseRoots, diwenVersion, dependencies, createdAt}
 */
export function exportPrivatePackage(lex, opts = {}) {
  const allRoots = Array.isArray(lex) ? lex : (lex?.roots || []);
  const ns = opts.namespace || 'local.private';
  assertSafeNamespace(ns);
  const baseRoots = opts.baseRoots || allRoots.filter((r) => Number.isInteger(r?.id) && r.id < PRIVATE_ID_MIN);
  let priv = allRoots.filter((r) => r && (r.private === true || (Number.isInteger(r.id) && r.id >= PRIVATE_ID_MIN)));
  if (Array.isArray(opts.ids) && opts.ids.length) { const s = new Set(opts.ids); priv = priv.filter((r) => s.has(r.id)); }
  if (Array.isArray(opts.fields) && opts.fields.length) { const s = new Set(opts.fields); priv = priv.filter((r) => s.has(r.field)); }
  const ids = new Set(priv.map((r) => r.id));

  const concepts = priv.map((r) => {
    const c = clone(r);
    delete c.s3a; delete c.s3b; delete c.private;      // 私有包不含字形坐标（§1/§2.2）
    c.namespace = ns;
    return c;
  });

  // 候选：只带私有概念相关义项
  let candDoc = null;
  if (opts.candidates === true) candDoc = readJsonSafe(path.join(dataDir(), 'zh-sense-candidates.json'));
  else if (opts.candidates && typeof opts.candidates === 'object') candDoc = opts.candidates;
  const entries = [];
  const exportedKeys = new Map();
  for (const e of (candDoc?.entries || [])) {
    const senses = (e.senses || []).filter((s) => s && s.concept != null && ids.has(s.concept)).map((s) => {
      const out = clone(s); delete out.private; return out;
    });
    if (!senses.length) continue;
    entries.push({ surface: e.surface, senses });
    exportedKeys.set(e.surface, new Set(senses.map((s) => s.sense_key)));
  }
  const candidates = { format: CANDIDATES_FORMAT, sourceLanguage: 'zh', private: true, semanticApproval: false, entries };

  // 增强：只带导出面，contrastive/fewshot 收敛到导出义项键
  let enhDoc = null;
  if (opts.enhance === true) enhDoc = readJsonSafe(path.join(dataDir(), 'wsd-enhance.json'));
  else if (opts.enhance && typeof opts.enhance === 'object') enhDoc = opts.enhance;
  const enhance = {};
  const exportWarnings = [];
  for (const [sf, keys] of exportedKeys) {
    const src = enhDoc?.[sf];
    if (!src) { exportWarnings.push(`enhance 缺面「${sf}」（覆盖不变式需补 contrastive）`); continue; }
    const contrastive = {};
    for (const k of keys) {
      if (typeof src.contrastive?.[k] === 'string') contrastive[k] = src.contrastive[k];
      else exportWarnings.push(`enhance「${sf}/${k}」缺 contrastive（需补）`);
    }
    const fewshot = (src.fewshot || []).filter((f) => keys.has(f.sense_key)).map((f) => { const o = clone(f); delete o.private; return o; });
    enhance[sf] = { contrastive, fewshot, notes: src.notes || '' };
  }

  // round274 身份规范：作者缺省为项目署名；名字超长/版本非法在导出期即拒（不写盘）
  const author = (opts.author && String(opts.author).trim()) || PKG_AUTHOR_DEFAULT;
  if (String(author).length > PKG_AUTHOR_MAX) throw new Error('author 超长（' + author.length + ' > ' + PKG_AUTHOR_MAX + '）');
  const name = opts.name || ns;
  if (typeof name !== 'string' || !name.trim() || name.length > PKG_NAME_MAX) throw new Error('name 须非空且 ≤' + PKG_NAME_MAX + ' 字符（当前 ' + JSON.stringify(name) + '）');
  const version = opts.version || '1.0.0';
  if (!PKG_VERSION_RE.test(version)) throw new Error('version 须为 x.y.z（每段 ≤2 位数字，上限 99.99.99）: ' + JSON.stringify(version));
  const ver = opts.diwenVersion || currentDiwenVersion() || '0.0.0';
  const manifest = {
    format: PACKAGE_FORMAT,
    name: opts.name || ns,
    namespace: ns,
    version: opts.version || '1.0.0',
    author,
    license: opts.license || '',
    description: opts.description || '',
    createdAt: opts.createdAt || new Date().toISOString(),
    baseCompatibility: { diwenVersion: `>=${ver}`, baseRootsHash: baseRootsHash(baseRoots), customStart: PRIVATE_ID_MIN },
    counts: { concepts: concepts.length, senses: entries.reduce((n, e) => n + e.senses.length, 0), enhance: Object.keys(enhance).length },
    dependencies: Array.isArray(opts.dependencies) ? [...opts.dependencies] : [],
    signature: null,
    semanticApproval: false,
  };
  return { manifest, concepts, candidates, enhance, warnings: exportWarnings };
}

// ---------------------------------------------------------------------------
// 5. 存储（§5 方案B 目录；zip 可选）
// ---------------------------------------------------------------------------

const PKG_FILES = ['manifest.json', 'concepts.json', 'candidates.json', 'enhance.json'];

/** 写包：目录模式（默认）或 zip（.diwenpkg）。只写包内容，不触碰基础/order。 */
export function writePrivatePackage(target, pkg, opts = {}) {
  const norm = normalizePackage(pkg);
  const files = {
    'manifest.json': JSON.stringify(norm.manifest, null, 2) + '\n',
    'concepts.json': JSON.stringify(norm.concepts, null, 2) + '\n',
    'candidates.json': JSON.stringify(norm.candidates, null, 2) + '\n',
    'enhance.json': JSON.stringify(norm.enhance, null, 2) + '\n',
  };
  if (opts.zip) {
    fs.mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
    fs.writeFileSync(target, zipPack(files));
    return;
  }
  fs.mkdirSync(target, { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(target, name), content, 'utf8');
  if (typeof pkg?.readme === 'string') fs.writeFileSync(path.join(target, 'README.md'), pkg.readme, 'utf8');
}

/** 读包：目录或 .diwenpkg(zip)。返回 {manifest,concepts,candidates,enhance}（作者原样）。 */
export function readPrivatePackage(target) {
  const st = fs.existsSync(target) ? fs.statSync(target) : null;
  if (!st) throw new Error(`包路径不存在: ${target}`);
  let files;
  if (st.isDirectory()) {
    files = {};
    for (const name of PKG_FILES) {
      const p = path.join(target, name);
      if (!fs.existsSync(p)) { if (name === 'manifest.json' || name === 'concepts.json') throw new Error(`包缺必需文件: ${p}`); continue; }
      files[name] = fs.readFileSync(p, 'utf8');
    }
  } else {
    files = zipUnpack(fs.readFileSync(target));
  }
  const parse = (name, fallback) => {
    if (files[name] === undefined) return fallback;
    try { return JSON.parse(files[name]); } catch (e) { throw new Error(`${name} 不是合法 JSON: ${e.message}`); }
  };
  return {
    manifest: parse('manifest.json', {}),
    concepts: parse('concepts.json', []),
    candidates: parse('candidates.json', { entries: [] }),
    enhance: parse('enhance.json', {}),
  };
}

// ── 5.1 极简 ZIP（store/deflate，无外部依赖；主线可换 lib）
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; }
  return t;
})();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function dosDateTime(d) {
  return { time: ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, date: (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF };
}
function zipPack(files) {
  const now = dosDateTime(new Date());
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.from(content, 'utf8');
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(method, 8); lh.writeUInt16LE(now.time, 10); lh.writeUInt16LE(now.date, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(method, 10); ch.writeUInt16LE(now.time, 12); ch.writeUInt16LE(now.date, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
function zipUnpack(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65536; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是合法 ZIP（缺 EOCD）');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');
    const lNameLen = buf.readUInt16LE(lho + 26);
    const lExtraLen = buf.readUInt16LE(lho + 28);
    const start = lho + 30 + lNameLen + lExtraLen;
    const body = buf.slice(start, start + compSize);
    if (method === 0) out[name] = body.toString('utf8');
    else if (method === 8) out[name] = inflateRawSync(body).toString('utf8');
    else throw new Error(`不支持的 ZIP 压缩方法: ${method}`);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

// ── 5.2 order.json + pristine 读取
function orderPath(privateDir) { return path.join(privateDir, 'order.json'); }

function readOrder(privateDir) {
  const doc = readJsonSafe(orderPath(privateDir));
  const entries = Array.isArray(doc?.entries) ? doc.entries.filter((e) => e && typeof e.namespace === 'string') : [];
  return { format: ORDER_FORMAT, entries };
}
function writeOrder(privateDir, order) {
  fs.mkdirSync(privateDir, { recursive: true });
  fs.writeFileSync(orderPath(privateDir), JSON.stringify({ format: ORDER_FORMAT, entries: order.entries }, null, 2) + '\n', 'utf8');
}

/** 读全部已装 pristine 包（按 order.json 序；未登记的目录按 namespace 追加末尾，确定性恢复）。 */
export function readInstalledPrivate(privateDir = resolvePrivateDir()) {
  if (!fs.existsSync(privateDir)) return [];
  const order = readOrder(privateDir);
  const seqOf = new Map(order.entries.map((e, i) => [e.namespace, Number.isFinite(e.seq) ? e.seq : i]));
  const dirs = fs.readdirSync(privateDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
    .map((d) => d.name)
    .filter((ns) => fs.existsSync(path.join(privateDir, ns, 'manifest.json')))
    .sort();
  const items = dirs.map((ns, i) => ({
    namespace: ns,
    seq: seqOf.has(ns) ? seqOf.get(ns) : (Number.MAX_SAFE_INTEGER - dirs.length + i),
    pkg: readPrivatePackage(path.join(privateDir, ns)),
    importedAt: order.entries.find((e) => e.namespace === ns)?.importedAt ?? null,
  }));
  items.sort((a, b) => (a.seq - b.seq) || (a.namespace < b.namespace ? -1 : a.namespace > b.namespace ? 1 : 0));
  return items.map((it, i) => ({ ...it, seq: i }));  // 重编号为稠密 0..n-1（确定性）
}

/** 列出已装包（namespace/version/counts + 导入序）。 */
export function listPrivatePackages(privateDir = resolvePrivateDir()) {
  return readInstalledPrivate(privateDir).map((it) => {
    const norm = normalizePackage(it.pkg);
    const m = norm.manifest || {};
    return {
      namespace: it.namespace,
      name: m.name || it.namespace,
      version: m.version || null,
      author: m.author || null,
      seq: it.seq,
      importedAt: it.importedAt,
      counts: {
        concepts: norm.concepts.length,
        senses: norm.candidates.entries.reduce((n, e) => n + (Array.isArray(e.senses) ? e.senses.length : 0), 0),
        enhance: Object.keys(norm.enhance).length,
      },
      path: path.join(privateDir, it.namespace),
    };
  });
}

/** 旧 DIWEN_PRIVATE_LEXICON 单文件 → 伪包（无 namespace 包，§5 兼容；主线可选接入）。 */
export function legacyPrivatePackage(rootsPath, candidatesPath = null, namespace = '__legacy__') {
  const roots = readJsonSafe(rootsPath);
  if (!Array.isArray(roots)) throw new Error(`旧私有词库须为数组: ${rootsPath}`);
  const cand = candidatesPath ? readJsonSafe(candidatesPath) : null;
  return {
    manifest: {
      format: PACKAGE_FORMAT, name: namespace, namespace, version: '0.0.0-legacy',
      baseCompatibility: { customStart: PRIVATE_ID_MIN }, counts: { concepts: roots.length }, semanticApproval: false,
    },
    concepts: roots,
    candidates: cand ? (Array.isArray(cand) ? { entries: cand } : cand) : { entries: [] },
    enhance: {},
  };
}

// ---------------------------------------------------------------------------
// 6. import（校验 → 存 pristine + order → 重算）
// ---------------------------------------------------------------------------

/**
 * @param {object|string} pkg 包对象或包路径（目录/.diwenpkg）
 * @param {Array} baseRoots 基础概念（只读）
 * @param {Array|null} installedPrivate 已装 pristine（null → 从 privateDir 读）
 * @param {object} opts {privateDir, dry, force, order:'append'|'preserve', baseCtx, diwenVersion, holdout, now}
 * @returns {{added, remapped, rejected, conflicts, namespaces, ...}}
 */
export function importPrivatePackage(pkg, baseRoots, installedPrivate = null, opts = {}) {
  const privateDir = resolvePrivateDir(opts);
  const base = Array.isArray(baseRoots) ? baseRoots : [];
  const baseHashBefore = baseRootsHash(base);
  const source = typeof pkg === 'string' ? readPrivatePackage(pkg) : pkg;
  const norm = normalizePackage(source);
  const ns = norm.manifest?.namespace;
  const installed = installedPrivate == null ? readInstalledPrivate(privateDir) : normalizeOrder(installedPrivate);
  const baseCtx = opts.baseCtx || { candidates: opts.baseCandidates || null, enhance: opts.baseEnhance || null };

  const v = validatePrivatePackage(source, base, installed, { ...opts, baseCtx });
  if (!ns || !v.valid) {
    return {
      added: 0, remapped: 0, rejected: 1, conflicts: v.conflicts, namespaces: installed.map((i) => i.namespace),
      errors: v.errors.concat(ns ? [] : ['manifest.namespace 缺失/非法，无法定位存储目录']),
      warnings: v.warnings, dry: !!opts.dry, noop: false, privateDir,
    };
  }
  assertSafeNamespace(ns, privateDir);

  const prevMerged = computeMergedPrivate(base, installed, baseCtx);
  const prevEntry = installed.find((i) => i.namespace === ns);
  const sameVersion = prevEntry && prevEntry.pkg?.manifest?.version === norm.manifest.version;
  if (sameVersion && !opts.force) {
    return {
      added: 0, remapped: 0, rejected: 0, conflicts: v.conflicts, namespaces: installed.map((i) => i.namespace),
      errors: [], warnings: v.warnings.concat([`幂等导入 no-op: ${ns}@${norm.manifest.version}`]),
      dry: !!opts.dry, noop: true, privateDir, merged: prevMerged,
    };
  }

  // 计划 order（升级：先卸旧再装新；preserve 保留原 seq）
  const kept = installed.filter((i) => i.namespace !== ns);
  const maxSeq = kept.reduce((m2, i) => Math.max(m2, i.seq), -1);
  const seq = (opts.order === 'preserve' && prevEntry) ? prevEntry.seq : maxSeq + 1;
  const nextInstalled = [...kept, { namespace: ns, seq, pkg: clone(source) }]
    .sort((a, b) => (a.seq - b.seq) || (a.namespace < b.namespace ? -1 : 1));
  const nextMerged = computeMergedPrivate(base, nextInstalled, baseCtx);
  const myRemaps = nextMerged.remaps.filter((r) => r.namespace === ns);
  const myDedup = nextMerged.dedup.filter((r) => r.namespace === ns);
  const result = {
    added: nextMerged.roots.length - prevMerged.roots.length,
    addedSenses: nextMerged.stats.senses - prevMerged.stats.senses,
    remapped: myRemaps.length,
    deduped: myDedup.length,
    rejected: nextMerged.rejected.some((r) => r.namespace === ns) ? 1 : 0,
    conflicts: v.conflicts,
    namespaces: nextInstalled.map((i) => i.namespace),
    errors: [], warnings: v.warnings, dry: !!opts.dry, noop: false, privateDir,
    upgradedFrom: prevEntry ? prevEntry.pkg?.manifest?.version ?? null : null,
    seq, remaps: myRemaps, dedup: myDedup, merged: nextMerged,
  };
  if (result.rejected) { result.errors.push('合并期判定该包非法（撞基础/越界）→ 拒绝存储'); return result; }
  if (opts.dry) return result;

  // ── 写盘（只写私有目录 + order；基础永不动）
  if (prevEntry) fs.rmSync(path.join(privateDir, ns), { recursive: true, force: true });
  writePrivatePackage(path.join(privateDir, ns), source);
  const now = opts.now || new Date().toISOString();
  const entries = kept.map((i) => ({ namespace: i.namespace, seq: i.seq, version: i.pkg?.manifest?.version ?? null, importedAt: i.importedAt ?? null }));
  entries.push({ namespace: ns, seq, version: norm.manifest.version, importedAt: now });
  entries.sort((a, b) => (a.seq - b.seq) || (a.namespace < b.namespace ? -1 : 1));
  writeOrder(privateDir, { entries });

  if (baseRootsHash(base) !== baseHashBefore) throw new Error('断言失败：import 改动了基础词库');
  return result;
}

// ---------------------------------------------------------------------------
// 7. uninstall（删目录 + 移 order + 重算；基础零丢失断言）
// ---------------------------------------------------------------------------

function countEnhance(enhance) {
  let surfaces = 0, keys = 0, fewshot = 0;
  for (const e of Object.values(enhance || {})) {
    surfaces += 1;
    keys += Object.keys(e?.contrastive || {}).length;
    fewshot += (e?.fewshot || []).length;
  }
  return { surfaces, keys, fewshot };
}
function countSenses(candidates) {
  return (candidates?.entries || []).reduce((n, e) => n + (e.senses?.length || 0), 0);
}

/**
 * @param {string} namespace 卸载定位键
 * @param {object} opts {privateDir, baseRoots, dry, backup, baseCtx, strictDependencies}
 * @returns {{removedConcepts, removedSenses, removedEnhance, baseIntact, danglingFixed, ...}}
 */
export function uninstallPrivatePackage(namespace, opts = {}) {
  const privateDir = resolvePrivateDir(opts);
  assertSafeNamespace(namespace, privateDir);
  let base = opts.baseRoots;
  if (!Array.isArray(base)) { try { base = loadRoots(); } catch { base = []; } }
  const baseHashBefore = baseRootsHash(base);
  const baseCtx = opts.baseCtx || { candidates: opts.baseCandidates || null, enhance: opts.baseEnhance || null };
  const installed = readInstalledPrivate(privateDir);
  const target = installed.find((i) => i.namespace === namespace);
  const empty = { removedConcepts: 0, removedSenses: 0, removedEnhance: 0, baseIntact: true, danglingFixed: 0 };
  if (!target) {
    const merged = computeMergedPrivate(base, installed, baseCtx);
    return { ...empty, namespace, noop: true, notFound: true, dry: !!opts.dry, warnings: [`未安装该 namespace（幂等 no-op）: ${namespace}`], namespaces: installed.map((i) => i.namespace), merged, privateDir };
  }

  const warnings = [];
  // 依赖检查（他包依赖被卸包 → 告警；strictDependencies → 拒卸）
  const dependents = installed.filter((i) => i.namespace !== namespace
    && (i.pkg?.manifest?.dependencies || []).some((d) => String(d).split('@')[0] === namespace));
  if (dependents.length) {
    const msg = `以下包依赖 ${namespace}: ${dependents.map((d) => d.namespace).join(', ')}`;
    if (opts.strictDependencies) {
      return { ...empty, namespace, noop: true, rejected: true, dry: !!opts.dry, errors: [msg], warnings, namespaces: installed.map((i) => i.namespace), privateDir };
    }
    warnings.push(msg + '（卸载后其跨包引用将按悬空修复）');
  }

  const before = computeMergedPrivate(base, installed, baseCtx);
  const remaining = installed.filter((i) => i.namespace !== namespace);
  const after = computeMergedPrivate(base, remaining, baseCtx);

  const eBefore = countEnhance(before.enhance);
  const eAfter = countEnhance(after.enhance);
  const result = {
    namespace,
    removedConcepts: Math.max(0, before.roots.length - after.roots.length),
    removedSenses: Math.max(0, countSenses(before.candidates) - countSenses(after.candidates)),
    removedEnhance: Math.max(0, (eBefore.surfaces - eAfter.surfaces) + (eBefore.keys - eAfter.keys) + (eBefore.fewshot - eAfter.fewshot)),
    removedEnhanceDetail: { surfaces: eBefore.surfaces - eAfter.surfaces, contrastiveKeys: eBefore.keys - eAfter.keys, fewshot: eBefore.fewshot - eAfter.fewshot },
    baseIntact: true,
    danglingFixed: after.dangling.length,
    dangling: after.dangling,
    readjudicated: { remaps: after.remaps, dedup: after.dedup, overrides: after.overrides },
    noop: false, dry: !!opts.dry, warnings,
    namespaces: remaining.map((i) => i.namespace),
    merged: after, privateDir,
    removedVersion: target.pkg?.manifest?.version ?? null,
  };

  // 基础零丢失断言（重算前后基础逐字节相同 + 私有视图不含基础 id / 基础义项键）
  const baseIds = new Set(base.map((r) => r?.id));
  const baseKeys = senseKeysOfCandidates(baseCtx.candidates);
  const violations = [];
  if (baseRootsHash(base) !== baseHashBefore) violations.push('baseRootsHash 变化');
  if (after.roots.some((r) => baseIds.has(r.id) || r.id < PRIVATE_ID_MIN)) violations.push('私有视图含基础分区 id');
  for (const e of after.candidates.entries) for (const s of e.senses) if (baseKeys.has(senseKeyOf(e.surface, s.sense_key))) violations.push(`私有视图含基础义项键 ${e.surface}/${s.sense_key}`);
  if (violations.length) { result.baseIntact = false; throw new Error(`卸载断言失败（基础零丢失被破坏）: ${violations.join('; ')}`); }

  if (opts.dry) return result;

  // 备份（可回滚）：包 pristine + 卸载前合并视图 + order
  let backupPath = null;
  if (opts.backup) {
    const stamp = (opts.now || new Date().toISOString()).replace(/[:.]/g, '-');
    backupPath = path.join(privateDir, '_backups', `${namespace}-${stamp}.json`);
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.writeFileSync(backupPath, JSON.stringify({ namespace, at: opts.now || new Date().toISOString(), pkg: target.pkg, order: readOrder(privateDir), mergedBefore: before }, null, 2) + '\n', 'utf8');
    result.backupPath = backupPath;
  }

  fs.rmSync(path.join(privateDir, namespace), { recursive: true, force: true });
  const entries = remaining.map((i) => ({ namespace: i.namespace, seq: i.seq, version: i.pkg?.manifest?.version ?? null, importedAt: i.importedAt ?? null }));
  writeOrder(privateDir, { entries });

  if (baseRootsHash(base) !== baseHashBefore) throw new Error('断言失败：uninstall 改动了基础词库');
  result.baseIntact = true;
  return result;
}

// ---------------------------------------------------------------------------
// 8. 主线集成辅助（loadLexicon / buildIndex / validatePrivateRoots 的 null 坐标安全版）
// ---------------------------------------------------------------------------

/** 基础 + 合并私有视图 →  combined roots（基础在前，私有在后；基础对象原样引用不改写）。 */
export function combineRoots(baseRoots, mergedRoots) {
  return [...(baseRoots || []), ...(mergedRoots || [])];
}

/**
 * validatePrivateRoots 的 null 坐标安全版（主线 src/lexicon/private.js 待改）：
 * s3a/s3b 为 null/缺省 → 跳过坐标范围与碰撞检测（私有共用默认字形）；有值时仍按原规则校验。
 * 另：不再对「私有间 id 碰撞」报错（交由 computeMergedPrivate 重映射），仅报包内重复由调用方决定。
 */
export function validatePrivateRootsAllowNull(roots, baseRoots = [], opts = {}) {
  const errors = [];
  if (!Array.isArray(roots)) return { valid: false, errors: ['私有迪文顶层必须是数组'], roots: [] };
  const basePairs = new Set(baseRoots.filter((r) => r?.s3a != null && r?.s3b != null).map((r) => `${r.s3a}:${r.s3b}`));
  const baseIds = new Set(baseRoots.map((r) => r?.id));
  const seenIds = new Set();
  const seenPairs = new Set();
  const marked = [];
  roots.forEach((r, i) => {
    const p = `private[${i}]`;
    if (!Number.isInteger(r?.id)) errors.push(`${p}.id 必须是整数`);
    else if (r.id < PRIVATE_ID_MIN || r.id > PRIVATE_ID_MAX) errors.push(`${p}.id 须在私有分区 ${PRIVATE_ID_MIN}..${PRIVATE_ID_MAX}（当前 ${r.id}）`);
    else if (baseIds.has(r.id)) errors.push(`${p}.id 与基础概念冲突: ${r.id}`);
    else if (seenIds.has(r.id)) errors.push(`${p}.id 重复: ${r.id}`);
    else seenIds.add(r.id);

    const hasCoord = r?.s3a != null || r?.s3b != null;
    if (!hasCoord) {
      if (r?.s3a !== null && r?.s3a !== undefined) errors.push(`${p}.s3a 须为 null 或合法整数`);
    } else {
      if (!Number.isInteger(r?.s3a)) errors.push(`${p}.s3a 须为整数或 null`);
      if (!Number.isInteger(r?.s3b)) errors.push(`${p}.s3b 须为整数或 null`);
      const pair = `${r?.s3a}:${r?.s3b}`;
      if (basePairs.has(pair)) errors.push(`${p} 字形坐标 ${pair} 已被基础概念占用`);
      else if (seenPairs.has(pair)) errors.push(`${p} 字形坐标 ${pair} 在私有概念内重复`);
      else seenPairs.add(pair);
    }

    if (typeof r?.lemma_zh !== 'string' || !r.lemma_zh) errors.push(`${p}.lemma_zh 缺失（私有概念须有中文词形）`);
    else if (r.lemma_zh.includes('_')) errors.push(`${p}.lemma_zh 含内部标记下划线: ${r.lemma_zh}`);
    if (!r?.field) errors.push(`${p}.field 缺失`);
    if (!r?.bfo_type || !BFO[r.bfo_type]) errors.push(`${p}.bfo_type 非法: ${r?.bfo_type}`);
    if (!Array.isArray(r?.place) || r.place.length === 0) errors.push(`${p}.place 须为非空数组`);
    else r.place.forEach((pl, j) => {
      if (!/^[CLSTVXMKN]$/.test(pl?.role ?? '')) errors.push(`${p}.place[${j}].role 非法: ${pl?.role}`);
      if (!pl?.type || (!BFO[pl.type] && pl.type !== 'Any')) errors.push(`${p}.place[${j}].type 非法: ${pl?.type}`);
    });
    if (Array.isArray(r?.nsm)) r.nsm.forEach((n) => { if (!NSM_BY_ID[n]) errors.push(`${p}.nsm 含未知原语: ${n}`); });
    marked.push({ ...r, s3a: r?.s3a ?? null, s3b: r?.s3b ?? null, private: true });
  });
  return { valid: errors.length === 0, errors, roots: marked };
}

/** buildIndex 的 null 坐标安全版：byPair 只登记有坐标的概念（私有共用默认字形，不入 byPair）。 */
export function buildIndexPrivateSafe(roots) {
  const byPair = new Map();
  const byId = new Map();
  const byField = new Map();
  for (const r of roots) {
    if (r?.s3a != null && r?.s3b != null) byPair.set(`${r.s3a}:${r.s3b}`, r);
    byId.set(r.id, r);
    if (!byField.has(r.field)) byField.set(r.field, []);
    byField.get(r.field).push(r);
  }
  return {
    roots,
    size: roots.length,
    byPair,
    byId,
    byField,
    getPair: (s3a, s3b) => byPair.get(`${s3a}:${s3b}`) ?? null,
    getId: (id) => byId.get(id) ?? null,
    fields: () => [...byField.keys()],
  };
}

/** 基础候选 + 合并私有候选（私有义项键已在合并期裁决；共享面只追加/覆盖私有键，基础键不动）。 */
export function mergeCandidates(baseCandidates, mergedCandidates) {
  const out = clone(baseCandidates) || { format: CANDIDATES_FORMAT, entries: [] };
  if (!Array.isArray(out.entries)) out.entries = [];
  const bySurface = new Map(out.entries.map((e) => [e.surface, e]));
  for (const pe of (mergedCandidates?.entries || [])) {
    const existing = bySurface.get(pe.surface);
    if (!existing) { const e = clone(pe); out.entries.push(e); bySurface.set(pe.surface, e); continue; }
    const index = new Map((existing.senses || []).map((s, i) => [s.sense_key, i]));
    for (const s of (pe.senses || [])) {
      if (index.has(s.sense_key)) existing.senses[index.get(s.sense_key)] = clone(s);
      else { index.set(s.sense_key, existing.senses.length); existing.senses.push(clone(s)); }
    }
  }
  return out;
}

/** 基础增强 + 合并私有增强（面级合并：contrastive 按键覆盖，fewshot 追加去重，notes 私有优先）。 */
export function mergeEnhance(baseEnhance, mergedEnhance) {
  const out = clone(baseEnhance) || {};
  for (const [sf, e] of Object.entries(mergedEnhance || {})) {
    const prev = out[sf] || {};
    const contrastive = { ...(prev.contrastive || {}), ...(e.contrastive || {}) };
    const seen = new Set((prev.fewshot || []).map((f) => `${f.sense_key}${SEP}${f.sentence}`));
    const fewshot = [...(prev.fewshot || [])];
    for (const f of (e.fewshot || [])) {
      const k = `${f.sense_key}${SEP}${f.sentence}`;
      if (!seen.has(k)) { seen.add(k); fewshot.push(f); }
    }
    out[sf] = { ...prev, contrastive, fewshot, notes: e.notes || prev.notes || '' };
  }
  return out;
}