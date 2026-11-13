// 规范形（normalize）：把"同一个意思的多种写法"收敛到唯一字节串。
//
// 为什么必须有它：
//   渲染往返 / GCF 往返 / patch 往返只保证"表示无损"，
//   不保证"语义相同的两份文档长得一样"。没有规范形，
//   去重、检索、比对、签名、缓存全部失效，"唯一可逆"也只是口号。
//
// 规则（全部确定性、幂等）：
//   1) 顶层键序：reasoning → pragmatics → words → relations → patch
//   2) 词键序：s1..s7 → scope → tense → time → wid → confidence → grounding_id → ref
//   3) 丢弃值为 undefined 的可选字段；不使用 null 占位
//   4) relations 按 (from, to, type) 排序并去重
//   5) canonicalJson 对对象键递归排序，数组保持顺序（顺序有语义）

import { fnv1a32 } from '../render/outer.js';

const WORD_KEYS = [
  's1', 's2', 's3a', 's3b', 's4', 's5', 's6', 's7',
  'scope', 'tense', 'time', 'wid', 'confidence', 'grounding_id', 'ref',
];

function orderedObject(src, keys) {
  const out = {};
  for (const k of keys) {
    if (src[k] !== undefined) out[k] = src[k];
  }
  // 保留未知键（前向兼容），但排在已知键之后并按字典序
  for (const k of Object.keys(src).sort()) {
    if (!keys.includes(k) && src[k] !== undefined) out[k] = src[k];
  }
  return out;
}

function normalizeConfidence(c) {
  if (c === null || typeof c !== 'object' || Array.isArray(c)) return c;
  return orderedObject(c, ['lower', 'upper']);
}

function normalizeRef(r) {
  if (r === null || typeof r !== 'object' || Array.isArray(r)) return r;
  return orderedObject(r, ['scheme', 'id', 'type']);
}

export function normalizeWord(w) {
  if (w === null || typeof w !== 'object' || Array.isArray(w)) return w;
  const src = { ...w };
  if (src.confidence !== undefined) src.confidence = normalizeConfidence(src.confidence);
  if (src.ref !== undefined) src.ref = normalizeRef(src.ref);
  return orderedObject(src, WORD_KEYS);
}

function edgeKey(e) {
  return [e.from, e.to, e.type].join('|');
}

export function normalizeRelations(relations) {
  if (!Array.isArray(relations)) return relations;
  const seen = new Set();
  const out = [];
  for (const e of relations) {
    if (e === null || typeof e !== 'object') continue;
    const k = edgeKey(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(orderedObject({ ...e }, ['from', 'to', 'type', 'label', 'note']));
  }
  out.sort((a, b) => {
    const ka = edgeKey(a);
    const kb = edgeKey(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  return out;
}

export function normalizeDoc(doc) {
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) return doc;
  const out = {};
  if (doc.reasoning !== undefined) out.reasoning = doc.reasoning;
  if (doc.pragmatics !== undefined) {
    out.pragmatics = orderedObject(
      typeof doc.pragmatics === 'object' && doc.pragmatics !== null ? { ...doc.pragmatics } : doc.pragmatics,
      ['class', 'force'],
    );
  }
  if (Array.isArray(doc.words)) out.words = doc.words.map(normalizeWord);
  if (doc.relations !== undefined) {
    const rels = normalizeRelations(doc.relations);
    // 空关系集与"没有 relations 字段"语义相同，统一收敛为省略
    if (Array.isArray(rels) && rels.length > 0) out.relations = rels;
  }
  if (Array.isArray(doc.patch)) {
    out.patch = doc.patch.map((p) => (p && typeof p === 'object'
      ? orderedObject({ ...p }, ['word_index', 'field', 'value'])
      : p));
  }
  // 前向兼容：保留未知顶层字段（按字典序，排在已知字段之后）
  for (const k of Object.keys(doc).sort()) {
    if (!(k in out) && doc[k] !== undefined) out[k] = doc[k];
  }
  // 空关系集与无字段等价（收敛为省略）
  if (Array.isArray(out.relations) && out.relations.length === 0) delete out.relations;
  return out;
}

/** 递归按键排序的稳定序列化（用于规范字节串与哈希） */
export function stableStringify(value) {
  const walk = (v) => {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'number' && !Number.isFinite(v)) return String(v);
      return v;
    }
    if (Array.isArray(v)) return v.map(walk);
    const out = {};
    for (const k of Object.keys(v).sort()) {
      if (v[k] !== undefined) out[k] = walk(v[k]);
    }
    return out;
  };
  return JSON.stringify(walk(value));
}

/** 规范 JSON 串：语义相同 → 字节相同 */
export function canonicalJson(doc) {
  return stableStringify(normalizeDoc(doc));
}

/** 32 位内容指纹（与 grounding 指纹同一算法） */
export function contentHash(doc) {
  return fnv1a32(canonicalJson(doc));
}

/** 语义等价判定 */
export function equivalentDocs(a, b) {
  return canonicalJson(a) === canonicalJson(b);
}
