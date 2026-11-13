// 模型辅助映射协议：把"让模型选词根"固化成可复用的提示词与解析器。
//
// 之前只有 scripts/mapping-model-eval.mjs 内联实现；这里抽出来，
// 让接入方（WArmy 等）不必复制提示词与容错解析。

import { evaluatePredicted } from './model-eval.js';

/**
 * 构建映射提示词。
 * @param {Array<{id:string,text:string}>} cases
 * @param {string[]} lemmas 允许的词表（中英混合）
 */
export function buildMappingPrompt(cases, lemmas) {
  return [
    '你是迪文词根映射器。任务：把每个句子映射到给定词表中最相关的词根 lemma。',
    '规则：',
    '1) 只能从词表里选，原样输出 lemma；',
    '2) 只输出句子中实际表达的概念，不推测未出现的概念；',
    '3) 每句 0–4 个 lemma；若概念都不在词表，输出空数组；',
    '4) 严格输出 JSON：{"results":[{"id":"...","lemmas":["..."]}]}，不要解释。',
    '',
    '词表：' + lemmas.join('、'),
    '',
    '句子：',
    ...cases.map((c) => c.id + ' | ' + c.text),
  ].join('\n');
}

function extractJson(text) {
  const t = String(text || '').trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch {}
  }
  return null;
}

/**
 * 解析模型输出为 id → lemmas。
 * @returns {{ok:boolean, predictions:Record<string,string[]>, error?:string}}
 */
export function parseMappingResponse(text) {
  const parsed = extractJson(text);
  if (!parsed || !Array.isArray(parsed.results)) {
    return { ok: false, predictions: {}, error: '输出不是 {"results":[...]} 结构' };
  }
  const predictions = {};
  for (const r of parsed.results) {
    if (r && typeof r.id === 'string') {
      predictions[r.id] = Array.isArray(r.lemmas) ? r.lemmas.filter((x) => typeof x === 'string') : [];
    }
  }
  return { ok: true, predictions };
}

/**
 * 一步到位：模型原始输出 → 评测结果。
 */
export function evaluateModelResponse(cases, text, options = {}) {
  const parsed = parseMappingResponse(text);
  if (!parsed.ok) return { ok: false, error: parsed.error, result: null };
  const filled = { ...parsed.predictions };
  for (const c of cases) if (!filled[c.id]) filled[c.id] = [];
  return { ok: true, result: evaluatePredicted(cases, filled, options), predictions: filled };
}
