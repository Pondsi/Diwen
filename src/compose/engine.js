// 组合扩展层：类型化特征合一 + 递归组合 + 深度约束（规格 §七）
// 纯函数、无副作用。深度上限 MAX_DEPTH = 5（认知科学支持的工程边界）。
import { S3B_BY_INDEX, S3B_BY_ID } from '../core/constants.js';
import { isSubtype, joinType, typeDepth } from '../core/types.js';
import { axiomFor, checkInstance } from './axioms.js';

/** 认知科学支持的组合深度工程边界 */
export const MAX_DEPTH = 5;

function resolveConstruction(c) {
  if (typeof c === 'number') return S3B_BY_INDEX[c] ?? null;
  if (typeof c === 'string') return S3B_BY_ID[c] ?? null;
  if (c && typeof c === 'object' && typeof c.index === 'number') {
    return S3B_BY_INDEX[c.index] ?? c;
  }
  return null;
}

/**
 * 类型化特征合一：检查构式的输入类型序列能否接受给定实参类型。
 * @param {number|string|object} construction 构式（索引/ID/对象）
 * @param {string[]} argTypes 实参的 BFO 类型列表
 * @returns {{ok: boolean, outputType: string|null, errors: string[]}}
 */
export function unifySignature(construction, argTypes = []) {
  const errors = [];
  const c = resolveConstruction(construction);
  if (!c) return { ok: false, outputType: null, errors: ['UNKNOWN_CONSTRUCTION'] };
  if (!Array.isArray(argTypes)) return { ok: false, outputType: null, errors: ['ARGS_NOT_ARRAY'] };

  if (argTypes.length !== c.arity) {
    errors.push(`ARITY_MISMATCH: 构式 ${c.id} 期望 ${c.arity} 个输入，实际 ${argTypes.length} 个`);
  }

  const n = Math.min(c.arity, argTypes.length);
  for (let i = 0; i < n; i += 1) {
    const expected = c.inputTypes[i];
    if (!isSubtype(argTypes[i], expected)) {
      errors.push(`TYPE_MISMATCH[${i}]: 实参 ${argTypes[i]} 不是期望 ${expected} 的子类型`);
    }
  }

  if (errors.length > 0) return { ok: false, outputType: null, errors };

  let outputType = c.outputType;
  if (outputType === 'Any') {
    outputType = argTypes.reduce((acc, t) => (acc === null ? null : joinType(acc, t)), argTypes[0]);
    if (outputType === null) errors.push('NO_COMMON_SUPERTYPE: 实参类型无公共上界');
  }

  return { ok: errors.length === 0, outputType, errors };
}

/**
 * 以某个词根为基础，套用一个构式，得到组合后的词根条目。
 * @param {object} baseEntry 基础词根 {id,s3a,s3b,lemma_en,lemma_zh,bfo_type,place}
 * @param {number|string|object} construction
 * @param {Array<{bfo_type:string, lemma_en?:string}>} args
 * @returns {{ok: boolean, entry: object|null, errors: string[]}}
 */
export function composeRoot(baseEntry, construction, args = [], opts = {}) {
  if (!baseEntry) return { ok: false, entry: null, errors: ['MISSING_BASE_ENTRY'] };
  const c = resolveConstruction(construction);
  if (!c) return { ok: false, entry: null, errors: ['UNKNOWN_CONSTRUCTION'] };

  const argTypes = args.map((a) => a?.bfo_type);
  const unified = unifySignature(c, argTypes);
  if (!unified.ok) return { ok: false, entry: null, errors: unified.errors };

  // 公理闸门：给出事实时，必须满足该构式的 requires/excludes
  if (Array.isArray(opts.facts)) {
    const ax = axiomFor(c.index);
    if (!ax) return { ok: false, entry: null, errors: [`MISSING_AXIOM: ${c.id}`] };
    const axiomCheck = checkInstance(ax, opts.facts);
    if (!axiomCheck.ok) {
      return { ok: false, entry: null, errors: axiomCheck.violations.map((v) => `AXIOM_VIOLATION: ${v}`) };
    }
  }

  const place = [
    ...(baseEntry.place || []),
    ...args.map((a, i) => ({
      role: ['T', 'V', 'X', 'N', 'K', 'S'][i] || 'X',
      type: a?.bfo_type ?? 'Any',
    })),
  ];

  return {
    ok: true,
    entry: {
      id: `composed:${baseEntry.id}:${c.index}`,
      s3a: baseEntry.s3a,
      s3b: c.index,
      lemma_en: `${baseEntry.lemma_en}~${c.id.toLowerCase()}`,
      lemma_zh: `${baseEntry.lemma_zh}·${c.zh}`,
      bfo_type: unified.outputType,
      place,
      degree: typeof opts.degree === 'number' ? opts.degree : (typeof baseEntry.degree === 'number' ? baseEntry.degree : null),
      composedFrom: [baseEntry.id],
      composition: { construction: c.id, args: argTypes },
    },
    errors: [],
  };
}

/**
 * 递归组合求值。
 * spec = {leaf:{bfo_type}, steps:[{construction, args:[spec | {bfo_type}]}]}
 * @returns {{ok:boolean, depth:number, outputType:string|null, errors:string[]}}
 */
export function composeRecursive(spec, opts = {}) {
  const maxDepth = opts.maxDepth ?? MAX_DEPTH;
  const errors = [];

  function evalNode(node, depth) {
    if (!node || typeof node !== 'object') {
      errors.push('BAD_NODE');
      return { type: null, depth };
    }
    if (typeof node.bfo_type === 'string' && !node.steps) {
      return { type: node.bfo_type, depth };
    }
    if (!Array.isArray(node.steps) || node.steps.length === 0) {
      errors.push('BAD_NODE: 缺少 leaf.bfo_type 或 steps');
      return { type: null, depth };
    }
    if (depth + 1 > maxDepth) {
      errors.push(`DEPTH_EXCEEDED: 组合深度 ${depth + 1} > ${maxDepth}`);
      return { type: null, depth: depth + 1 };
    }

    const base = node.leaf ? evalNode(node.leaf, depth) : { type: node.bfo_type ?? null, depth };
    let current = base.type;
    let curDepth = base.depth;

    for (const step of node.steps) {
      const argTypes = (step.args || []).map((a) => evalNode(a, curDepth + 1).type);
      const unified = unifySignature(step.construction, argTypes);
      if (!unified.ok) {
        errors.push(...unified.errors);
        return { type: null, depth: curDepth + 1 };
      }
      if (Array.isArray(step.facts)) {
        const c = typeof step.construction === 'number' || typeof step.construction === 'string'
          ? step.construction
          : step.construction && step.construction.index;
        const ax = axiomFor(c);
        if (!ax) errors.push('MISSING_AXIOM: ' + String(c));
        else {
          const axiomCheck = checkInstance(ax, step.facts);
          if (!axiomCheck.ok) errors.push(...axiomCheck.violations.map((v) => 'AXIOM_VIOLATION: ' + v));
        }
      }
      current = unified.outputType ?? current;
      curDepth += 1;
    }
    return { type: current, depth: curDepth };
  }

  const result = evalNode(spec, 0);
  return { ok: errors.length === 0, depth: result.depth, outputType: result.type, errors };
}

/** 检查某个 BFO 类型的本体深度是否超限 */
export function checkDepth(bfoType) {
  const depth = typeDepth(bfoType);
  return { ok: depth <= MAX_DEPTH, depth, maxDepth: MAX_DEPTH };
}
