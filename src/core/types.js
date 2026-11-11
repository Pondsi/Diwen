// BFO 类型格操作 —— L2 类型检查与组合引擎共用
import { BFO } from './constants.js';

/** 沿 parent 链向上，返回从自身到根的路径 */
export function ancestors(type) {
  const out = [];
  let cur = type;
  const seen = new Set();
  while (cur) {
    if (seen.has(cur)) throw new Error(`BFO 类型格存在环: ${cur}`);
    seen.add(cur);
    out.push(cur);
    const node = BFO[cur];
    if (!node) return out; // 未知类型，视作叶子（由调用方判断是否报错）
    cur = node.parent;
  }
  return out;
}

/** a 是否为 b 的子类型（含相等）。'Any' 与任何类型相容。 */
export function isSubtype(a, b) {
  if (a === b) return true;
  if (b === 'Any' || a === 'Any') return true;
  return ancestors(a).includes(b);
}

/** 是否已知类型 */
export function isKnownType(t) {
  return t === 'Any' || Object.prototype.hasOwnProperty.call(BFO, t);
}

/** 两类型的最小公共上界；无公共祖先返回 null */
export function joinType(a, b) {
  if (a === b) return a;
  if (a === 'Any') return b;
  if (b === 'Any') return a;
  const up = ancestors(a);
  const bAnc = new Set(ancestors(b));
  for (const t of up) if (bAnc.has(t)) return t;
  return null;
}

/** 两类型是否相容（任一方向可赋值） */
export function compatible(a, b) {
  return isSubtype(a, b) || isSubtype(b, a);
}

/** 从根到自身的深度（Entity=1） */
export function typeDepth(type) {
  return ancestors(type).length;
}
