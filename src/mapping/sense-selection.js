// 策略 B：词典式多义项选择协议（model-driven-architecture.md §1.1 策略B / §5.6 双策略分歧）。
//
// 与策略 A（protocol.js buildMappingPrompt，直接理解→找最相近概念）的区别：
//   策略 B 把"选择"缩小成"在该词的候选义项表里挑一个 sense_key 或 null"，
//   可解释、可审计、可评测。候选表来自 data/zh-sense-candidates.json（⑭列举层）。
//
// 分工：本模块只做**提示词构建/解析/映射/打分**（机械），不在线调用模型。
//   模型实际选义是语义判断（阶段2-4 接入）；这里产出待判提示词与评测口径。
//   sense_key→conceptId 经候选库查表，**不编造**；候选外 sense_key 标 invalid，不静默伪造。
//   semanticApproval=false。

import { scoreSenseLevel } from './sense-gold.js';

function extractJson(text) {
  const t = String(text || '').trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  return null;
}

/** surface → sense_key → sense 索引 */
export function candidateIndex(candidates) {
  const idx = new Map();
  for (const e of candidates.entries || []) {
    const m = new Map();
    for (const s of e.senses || []) m.set(s.sense_key, s);
    idx.set(e.surface, m);
  }
  return idx;
}

/**
 * 构建策略 B 提示词：原句 + 每个目标词的候选义项表（sense_key/pinyin/definitionZh/概念或verbatim）。
 * @param {Array<{id:string,surface:string,sentence:string}>} cases
 * @param {object} candidates zh-sense-candidates.json
 */
export function buildSenseSelectionPrompt(cases, candidates) {
  const idx = candidateIndex(candidates);
  const L = [];
  L.push('你是迪文义项选择器。任务：根据句子语境，为每个目标词从候选义项表中选最贴合的一个 sense_key。');
  L.push('规则：');
  L.push('1) 只能从该词给出的候选 sense_key 里选，原样输出；');
  L.push('2) 若所有候选义项都不贴合句中用法，或该词在句中无实义，输出 null；');
  L.push('3) 标注"无概念(verbatim)"的义项表示迪文暂无对应概念，仍可按语义选它（如实保留原文）；');
  L.push('4) 严格输出 JSON：{"results":[{"id":"...","sense_key":"..."|null}]}，不要解释。');
  L.push('');
  for (const c of cases) {
    L.push('[' + c.id + '] 句子：' + c.sentence);
    L.push('目标词：' + c.surface);
    const senses = idx.get(c.surface);
    if (!senses || senses.size === 0) { L.push('候选义项：（无候选）'); L.push(''); continue; }
    L.push('候选义项：');
    for (const [sk, s] of senses) {
      const tag = s.verbatim ? '无概念(verbatim)' : ('迪文概念' + s.concept);
      L.push('  - ' + sk + (s.pinyin ? ' (' + s.pinyin + ')' : '') + '：' + (s.definitionZh || '') + ' ［' + tag + '］');
    }
    L.push('');
  }
  return L.join('\n');
}

/**
 * 解析模型输出为 id → sense_key|null。
 * @returns {{ok:boolean, selections:Record<string,string|null>, error?:string}}
 */
export function parseSenseSelectionResponse(text) {
  const parsed = extractJson(text);
  if (!parsed || !Array.isArray(parsed.results)) {
    return { ok: false, selections: {}, error: '输出不是 {"results":[...]} 结构' };
  }
  const selections = Object.create(null);
  for (const r of parsed.results) {
    if (r && typeof r.id === 'string') {
      selections[r.id] = (typeof r.sense_key === 'string' || r.sense_key === null) ? r.sense_key : null;
    }
  }
  return { ok: true, selections };
}

/**
 * sense_key 选择 → 概念预测（经候选库查表，不编造）。
 * @returns {Record<string,{conceptId:number|null,verbatim:boolean,sense_key:string|null,invalid?:boolean}>}
 */
export function senseSelectionPredictions(cases, selections, candidates) {
  const idx = candidateIndex(candidates);
  const preds = Object.create(null);
  for (const c of cases) {
    const sk = Object.prototype.hasOwnProperty.call(selections, c.id) ? selections[c.id] : null;
    if (sk === null) { preds[c.id] = { conceptId: null, verbatim: true, sense_key: null }; continue; }
    const sense = idx.get(c.surface)?.get(sk);
    if (!sense) { preds[c.id] = { conceptId: null, verbatim: true, sense_key: sk, invalid: true }; continue; }
    preds[c.id] = { conceptId: sense.concept, verbatim: !!sense.verbatim, sense_key: sk };
  }
  return preds;
}

/**
 * 一步到位：模型原始输出 → 义项级评测（sense_key 命中率 + 概念级 scoreSenseLevel）。
 * @param {Array<{id,surface,sentence}>} cases
 * @param {string} text 模型原始输出
 * @param {object} candidates
 * @param {object} gold 独立中文义项级 gold（diwen-zh-sense-gold/1）
 */
export function evaluateSenseSelection(cases, text, candidates, gold) {
  const parsed = parseSenseSelectionResponse(text);
  if (!parsed.ok) return { ok: false, error: parsed.error, result: null };
  const preds = senseSelectionPredictions(cases, parsed.selections, candidates);
  const goldById = new Map(gold.entries.map((e) => [e.id, e]));
  let skCorrect = 0, skTotal = 0, invalid = 0;
  for (const c of cases) {
    const g = goldById.get(c.id);
    if (!g) continue;
    skTotal += 1;
    if (preds[c.id].sense_key === g.sense_key) skCorrect += 1;
    if (preds[c.id].invalid) invalid += 1;
  }
  const conceptScore = scoreSenseLevel(gold, preds);
  return {
    ok: true,
    senseKeyAccuracy: skTotal === 0 ? 0 : Number((skCorrect / skTotal).toFixed(4)),
    senseKeyCorrect: skCorrect,
    senseKeyTotal: skTotal,
    invalidSelections: invalid,
    conceptScore,
    predictions: preds,
    semanticApproval: false,
  };
}

/**
 * 双策略分歧看板脚手架（§5.6）：策略 A 与策略 B 在同一用例集上的目标概念预测分歧。
 * 机械对照，不裁判谁对；分歧项交人工/代批审视。
 * @param {Record<string,number|null>} predsA 策略A id→目标概念
 * @param {Record<string,number|null>} predsB 策略B id→目标概念
 */
export function dualStrategyDivergence(predsA, predsB) {
  const ids = [...new Set([...Object.keys(predsA), ...Object.keys(predsB)])];
  const divergentCases = [];
  for (const id of ids) {
    // 用自有键判定缺失，避免 plain 对象上 constructor/toString/__proto__ 等原型名取到继承值误判分歧。
    const av = Object.prototype.hasOwnProperty.call(predsA, id) ? predsA[id] : undefined;
    const bv = Object.prototype.hasOwnProperty.call(predsB, id) ? predsB[id] : undefined;
    const a = av === undefined ? null : av;
    const b = bv === undefined ? null : bv;
    if (a !== b) divergentCases.push({ id, a, b });
  }
  const total = ids.length;
  return {
    total,
    divergent: divergentCases.length,
    agreementRate: total === 0 ? 0 : Number(((total - divergentCases.length) / total).toFixed(4)),
    divergentCases,
    semanticApproval: false,
  };
}