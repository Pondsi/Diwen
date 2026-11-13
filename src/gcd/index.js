// GCD（语法约束解码）兼容层：确认 Schema 只使用约束引擎可靠支持的关键字，
// 并用接受/拒绝语料验证"该被挡住的一定被挡住"。
//
// 说明：本模块不替换真实引擎（XGrammar/llguidance）。它做两件事：
//   1) 关键字审计：出现引擎不支持的关键字（anyOf/oneOf/$ref/if-then…）就失败；
//   2) 接受/拒绝语料：合法文档必须通过，非法文档必须被拒。
// 真实引擎的 token 级验证脚本见 scripts/gcd_xgrammar_test.py。

import { validateDocument } from '../schema/index.js';

/** GCD 可靠支持的关键字（与 Schema 设计约束一致） */
export const GCD_KEYWORDS = Object.freeze([
  '$schema', 'type', 'enum', 'const', 'required', 'additionalProperties',
  'properties', 'items', 'minItems', 'maxItems', 'minimum', 'maximum',
  'minLength', 'maxLength', 'pattern',
]);

const FORBIDDEN = Object.freeze([
  'anyOf', 'allOf', 'oneOf', 'not', 'if', 'then', 'else', 'dependentSchemas',
  'dependentRequired', 'patternProperties', 'unevaluatedProperties', 'unevaluatedItems',
  '$ref', '$defs', 'contains', 'propertyNames', 'format',
]);

/** 递归审计 Schema 关键字；返回 {ok, keywords, forbidden, unknown} */
export function auditSchemaKeywords(schema) {
  const keywords = new Set();
  const forbidden = new Set();
  const unknown = new Set();
  const walk = (node) => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    for (const [k, v] of Object.entries(node)) {
      if (k === 'properties' && v && typeof v === 'object') {
        // properties 的键是字段名，不是关键字
        keywords.add(k);
        for (const sub of Object.values(v)) walk(sub);
        continue;
      }
      if (k === 'items') {
        keywords.add(k);
        walk(v);
        continue;
      }
      if (FORBIDDEN.includes(k)) forbidden.add(k);
      else if (GCD_KEYWORDS.includes(k)) keywords.add(k);
      else if (!['properties', 'items'].includes(k)) unknown.add(k);
      if (typeof v === 'object') walk(v);
    }
  };
  walk(schema);
  return {
    ok: forbidden.size === 0 && unknown.size === 0,
    keywords: [...keywords].sort(),
    forbidden: [...forbidden].sort(),
    unknown: [...unknown].sort(),
  };
}

/**
 * 接受/拒绝语料：cases = [{name, doc, expect: 'accept'|'reject'}]
 */
export function runGcdAcceptance(cases) {
  const rows = cases.map((c) => {
    const r = validateDocument(c.doc);
    const accepted = r.valid === true;
    return {
      name: c.name,
      expect: c.expect,
      accepted,
      ok: (c.expect === 'accept') === accepted,
      errors: r.errors || [],
    };
  });
  return {
    total: rows.length,
    passed: rows.filter((r) => r.ok).length,
    ok: rows.every((r) => r.ok),
    rows,
  };
}
