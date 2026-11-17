// 独立中文义项级 gold 基础设施（MATH-REVIEW §4.C2/C3 + §5.5）。
//
// 与旧评测的根本区别：gold 不再是英文 lemma 列表（legacy 查表），而是**义项级中文标注**
//   conceptId（迪文概念 id）+ sense_key + verbatim。这消除了"英文 lemma 充当语义真值"
//   与无枢轴语言政策的张力（§3.C gold 循环）。
//
// 引证纪律：本模块只做**机械结构校验与打分**，不冒充语义批准。
//   gold 草案 semanticApproval=false，待代批签署流程（docs/zh-sense-approvals.md）。
//   模型选义准确率的可信口径以独立 gold 为前提（§3.C 结论：前置项不是并行项）。

const SENSE_KEY = /^[a-z][a-z0-9_]*$/;
const STATES = ['STRUCTURED', 'FALLBACK_TEXT', 'REJECT'];

function isInt(x) { return Number.isInteger(x); }
function spanOk(sp, len) {
  return Array.isArray(sp) && sp.length === 2 && isInt(sp[0]) && isInt(sp[1]) && sp[0] >= 0 && sp[1] > sp[0] && sp[1] <= len;
}

/**
 * 校验独立中文义项级 gold 的结构合法性（不做语义批准）。
 * @param {object} gold {format,sourceLanguage,independentGold,semanticApproval,entries[]}
 * @param {object} opts {rootIds:Set<number>, candidates?:object} candidates 用于交叉核对 sense_key↔concept
 * @returns {{valid:boolean, structuralPass:boolean, errors:string[], semanticApproval:false, independentGold:true, requiresHumanReview:true}}
 */
export function validateSenseGold(gold, opts = {}) {
  const errors = [];
  const rootIds = opts.rootIds || new Set();
  if (!gold || typeof gold !== 'object') {
    return { valid: false, structuralPass: false, errors: ['gold 须为对象'], semanticApproval: false, independentGold: true, requiresHumanReview: true };
  }
  if (gold.format !== 'diwen-zh-sense-gold/1') errors.push('format 须为 diwen-zh-sense-gold/1');
  if (gold.sourceLanguage !== 'zh') errors.push('sourceLanguage 须为 zh');
  if (gold.independentGold !== true) errors.push('independentGold 须为 true（义项级中文 gold，非英文 lemma）');
  if (gold.semanticApproval !== false) errors.push('草案 semanticApproval 须为 false（待代批）');
  if (!Array.isArray(gold.entries) || gold.entries.length === 0) errors.push('entries 须为非空数组');
  const entries = Array.isArray(gold.entries) ? gold.entries : [];
  const ids = new Set();
  // candidates 交叉核对索引：surface → sense_key → concept
  const candIdx = new Map();
  if (opts.candidates && Array.isArray(opts.candidates.entries)) {
    for (const e of opts.candidates.entries) {
      const m = new Map();
      for (const s of e.senses || []) m.set(s.sense_key, s.concept);
      candIdx.set(e.surface, m);
    }
  }
  for (const [i, e] of entries.entries()) {
    const p = 'entries[' + i + ']';
    if (!e || typeof e !== 'object') { errors.push(p + ' 须为对象'); continue; }
    if (typeof e.id !== 'string' || !e.id) errors.push(p + '.id 须为非空字符串');
    else if (ids.has(e.id)) errors.push(p + '.id 重复: ' + e.id);
    else ids.add(e.id);
    if (typeof e.text !== 'string' || !e.text) errors.push(p + '.text 须为非空字符串');
    if (typeof e.surface !== 'string' || !e.surface) errors.push(p + '.surface 须为非空字符串');
    if (!spanOk(e.span, typeof e.text === 'string' ? e.text.length : 0)) errors.push(p + '.span 非法');
    else if (typeof e.text === 'string' && e.text.slice(e.span[0], e.span[1]) !== e.surface) errors.push(p + '.surface 须等于 text.slice(span)');
    if (typeof e.sense_key !== 'string' || !SENSE_KEY.test(e.sense_key)) errors.push(p + '.sense_key 非法');
    if (typeof e.verbatim !== 'boolean') errors.push(p + '.verbatim 须为布尔');
    if (e.verbatim === true) {
      if (e.conceptId !== null) errors.push(p + ' verbatim 时 conceptId 须为 null');
    } else if (e.verbatim === false) {
      if (!isInt(e.conceptId)) errors.push(p + ' 非 verbatim 时 conceptId 须为整数');
      else if (rootIds.size && !rootIds.has(e.conceptId)) errors.push(p + ' conceptId 不在词表: ' + e.conceptId);
    }
    if (typeof e.domain !== 'string' || !e.domain) errors.push(p + '.domain 须为非空字符串');
    // 与候选索引交叉核对（若提供）：sense_key 必须存在且 concept 一致
    if (candIdx.size && typeof e.surface === 'string' && typeof e.sense_key === 'string') {
      const m = candIdx.get(e.surface);
      if (!m) errors.push(p + ' surface 不在候选索引: ' + e.surface);
      else if (!m.has(e.sense_key)) errors.push(p + ' sense_key 不在候选索引: ' + e.surface + '/' + e.sense_key);
      else if (m.get(e.sense_key) !== e.conceptId) errors.push(p + ' conceptId 与候选索引不一致: ' + e.surface + '/' + e.sense_key);
    }
  }
  const structuralPass = errors.length === 0;
  return { valid: structuralPass, structuralPass, errors, semanticApproval: false, independentGold: true, requiresHumanReview: true };
}

/**
 * 义项级打分（C3）：sense accuracy + verbatim 精确/召回 + 混淆矩阵。
 * 与旧 micro-F1 的区别：按**目标义项**计对错，verbatim（正确拒答）单独计，不奖励"乱塞相近概念"。
 * @param {object} gold validateSenseGold 通过的 gold
 * @param {Record<string,{conceptId:number|null,verbatim?:boolean}>} predictions id → 预测概念
 */
export function scoreSenseLevel(gold, predictions = {}) {
  const rows = [];
  let correct = 0, overMap = 0, underMap = 0, missingPredictions = 0;
  let goldVerbatim = 0, predVerbatim = 0, correctRefusal = 0;
  // null 原型：surface 来自数据，防止 '__proto__' 等键污染 Object.prototype
  const confusion = Object.create(null);
  for (const e of gold.entries) {
    const has = Object.prototype.hasOwnProperty.call(predictions, e.id);
    if (!has) missingPredictions += 1;
    const pred = has ? predictions[e.id] : {};
    const predConcept = pred.conceptId === undefined ? null : pred.conceptId;
    const goldConcept = e.conceptId; // verbatim → null
    const ok = predConcept === goldConcept;
    if (ok) correct += 1;
    if (goldConcept === null) goldVerbatim += 1;
    if (predConcept === null) predVerbatim += 1;
    if (goldConcept === null && predConcept === null) correctRefusal += 1;
    if (goldConcept === null && predConcept !== null) overMap += 1;
    if (goldConcept !== null && predConcept === null) underMap += 1;
    if (!confusion[e.surface]) confusion[e.surface] = Object.create(null);
    if (!confusion[e.surface][e.sense_key]) confusion[e.surface][e.sense_key] = { gold: goldConcept, n: 0, correct: 0, preds: Object.create(null) };
    const cell = confusion[e.surface][e.sense_key];
    cell.n += 1; if (ok) cell.correct += 1;
    const pk = predConcept === null ? 'none' : String(predConcept);
    cell.preds[pk] = (cell.preds[pk] || 0) + 1;
    rows.push({ id: e.id, surface: e.surface, sense_key: e.sense_key, gold: goldConcept, pred: predConcept, ok, missing: !has });
  }
  const total = gold.entries.length;
  for (const surface of Object.keys(confusion)) {
    for (const sk of Object.keys(confusion[surface])) {
      const c = confusion[surface][sk];
      c.accuracy = c.n === 0 ? 0 : Number((c.correct / c.n).toFixed(4));
    }
  }
  return {
    total,
    correct,
    accuracy: total === 0 ? 0 : Number((correct / total).toFixed(4)),
    overMapVerbatim: overMap,
    underMapMissed: underMap,
    missingPredictions,
    verbatim: {
      goldCount: goldVerbatim,
      predCount: predVerbatim,
      correctRefusals: correctRefusal,
      precision: predVerbatim === 0 ? 0 : Number((correctRefusal / predVerbatim).toFixed(4)),
      recall: goldVerbatim === 0 ? 0 : Number((correctRefusal / goldVerbatim).toFixed(4)),
    },
    confusion,
    rows,
    semanticApproval: false,
  };
}

/**
 * 三态 precision/recall 分开报（C3）：F1 单值掩盖三态权衡，不适合做模型填空主指标。
 * @param {Array<{status:string,expectStatus:string}>} rows
 */
export function threeStatePR(rows) {
  const out = {};
  for (const s of STATES) {
    let tp = 0, fp = 0, fn = 0;
    for (const r of rows) {
      const pred = r.status, exp = r.expectStatus;
      if (pred === s && exp === s) tp += 1;
      else if (pred === s && exp !== s) fp += 1;
      else if (pred !== s && exp === s) fn += 1;
    }
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    out[s] = { tp, fp, fn, precision: Number(precision.toFixed(4)), recall: Number(recall.toFixed(4)), f1: Number(f1.toFixed(4)) };
  }
  const macroF1 = STATES.reduce((s, k) => s + out[k].f1, 0) / STATES.length;
  return { byState: out, macroF1: Number(macroF1.toFixed(4)), n: rows.length };
}

/**
 * Bootstrap 按例重采样置信区间（C1/§3.C 方法学注：精确区间应 bootstrap 按句重采样）。
 * 确定性 LCG（seed 固定）→ 可复现。values 为每例数值（如 0/1 对错）。
 * @returns {{mean:number,lo:number,hi:number,level:number,nResamples:number,n:number}}
 */
export function bootstrapCI(values, opts = {}) {
  const n = values.length;
  const nResamples = Math.max(1, opts.nResamples ?? 2000);
  const level = opts.level ?? 0.95;
  let seed = (opts.seed ?? 1) >>> 0;
  const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  if (n === 0) return { mean: 0, lo: 0, hi: 0, level, nResamples, n: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const means = [];
  for (let b = 0; b < nResamples; b += 1) {
    let s = 0;
    for (let i = 0; i < n; i += 1) s += values[Math.floor(next() * n)];
    means.push(s / n);
  }
  means.sort((a, b) => a - b);
  const alpha = (1 - level) / 2;
  const lo = means[Math.max(0, Math.floor(alpha * nResamples))];
  const hi = means[Math.min(nResamples - 1, Math.floor((1 - alpha) * nResamples))];
  return { mean: Number(mean.toFixed(4)), lo: Number(lo.toFixed(4)), hi: Number(hi.toFixed(4)), level, nResamples, n };
}