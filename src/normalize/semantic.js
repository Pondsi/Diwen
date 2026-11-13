// 语义规范形：在字节规范形之上，消掉"表示不同但语义相同"的冗余。
//
// 已覆盖的等价（都可判定、可逆）：
//   1) scope 与 SCOPE 边等价：有 scope 父指针时，同向 SCOPE 边是冗余的
//   2) COREF 对称：a→b 与 b→a 收敛到字典序方向
//   3) time 缺省：time === "t<index>" 与省略等价（DRS 缺省就是该名）
//   4) relations 重复与顺序（继承自 normalizeDoc）
//
// 明确不覆盖（不能假装覆盖）：
//   · 同义改写（"看到" vs "看见"）
//   · 词序/切分差异导致的语义等价
//   · scope 树与等价的嵌套 relations 图（仅处理同向 SCOPE 冗余）

import { normalizeDoc, canonicalJson } from './index.js';

function nodeId(w, i) {
  return w && typeof w === 'object' && typeof w.wid === 'string' ? w.wid : 'w' + i;
}

export function normalizeSemantic(doc) {
  const base = normalizeDoc(doc);
  if (!base || typeof base !== 'object') return base;
  const words = Array.isArray(base.words) ? base.words : [];

  // 1) time 缺省收敛
  const outWords = words.map((w, i) => {
    if (!w || typeof w !== 'object') return w;
    if (typeof w.time === 'string' && w.time === 't' + i) {
      const { time, ...rest } = w;
      return rest;
    }
    return w;
  });

  // 2) 收集 scope 边，供删除冗余 SCOPE 用
  const scopeEdges = new Set();
  outWords.forEach((w, i) => {
    if (w && Number.isInteger(w.scope)) scopeEdges.add(nodeId(outWords[w.scope], w.scope) + '->' + nodeId(w, i));
  });

  // 3) COREF 方向规范化 + 删除冗余 SCOPE
  const relations = [];
  const seen = new Set();
  for (const e of Array.isArray(base.relations) ? base.relations : []) {
    if (!e || typeof e.from !== 'string' || typeof e.to !== 'string') continue;
    let from = e.from;
    let to = e.to;
    if (e.type === 'COREF' && from > to) { const t = from; from = to; to = t; }
    if (e.type === 'SCOPE' && scopeEdges.has(from + '->' + to)) continue;
    const key = from + '|' + to + '|' + e.type;
    if (seen.has(key)) continue;
    seen.add(key);
    relations.push({ ...e, from, to });
  }

  const out = { ...base, words: outWords };
  if (base.relations !== undefined) out.relations = relations;
  return normalizeDoc(out);
}

export function semanticCanonicalJson(doc) {
  return canonicalJson(normalizeSemantic(doc));
}

export function equivalentSemantics(a, b) {
  return semanticCanonicalJson(a) === semanticCanonicalJson(b);
}
