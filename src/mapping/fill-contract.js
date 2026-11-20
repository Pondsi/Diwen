// 模型填空输出契约（model-driven-architecture.md §5）的机械规范层。
// 分工总纲：机械保规范（结构/槽位值域/root 身份互验/候选约束），准确靠模型语义裁决。
// 本模块只做可判定的规范校验与契约包装，不声称语义正确，不替代模型选义。
// 语言无关：一份契约服务所有语言；当前仅 zh 落地（语言独立映射硬规则）。
import { S8_ROW_SLOTS, S8_SLOT_VALUES, normalizeSlots } from '../core/s8.js';
import { loadLexicon } from '../lexicon/index.js';

const STATUSES = ['ok', 'partial', 'unrepresentable'];
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = (x) => typeof x === 'string' && x.trim().length > 0;
const int = (x) => Number.isInteger(x);
const spanOk = (s) => Array.isArray(s) && s.length === 2 && int(s[0]) && int(s[1]) && s[0] >= 0 && s[1] > s[0];

export function rootIndex(lex = loadLexicon()) {
  const byId = new Map();
  const byCoord = new Map();
  for (const r of lex.roots) { byId.set(r.id, r); if (r.s3a != null && r.s3b != null) byCoord.set(r.s3a + ':' + r.s3b, r); }
  return { byId, byCoord };
}

// 候选集即合法值域：模型只能从候选义项里取概念，或显式 null（verbatim，无概念）。
// candidateSenses 来自决策⑭候选索引层（data/zh-sense-candidates.json 的 senses[]）。
export function validateCandidateChoice(candidateSenses, chosenConcept) {
  const errors = [];
  if (!Array.isArray(candidateSenses) || candidateSenses.length === 0) return { ok: false, errors: ['候选集为空，模型无从选择（须先列候选）'] };
  const legal = new Set(candidateSenses.map((s) => s.concept)); // 含 null（verbatim）
  if (chosenConcept === null) {
    if (!legal.has(null)) errors.push('候选集无 verbatim 通道，不得选 null');
  } else if (!int(chosenConcept)) errors.push('所选概念须为整数 id 或 null');
  else if (!legal.has(chosenConcept)) errors.push('所选概念不在候选集内（禁止发明/就近吞并）:' + chosenConcept);
  return { ok: errors.length === 0, errors };
}

// 校验单个 word 的 root 身份互验 + 槽位值域 + 候选约束。
function validateWord(w, i, opts, errors) {
  const p = 'words[' + i + ']';
  if (!object(w)) { errors.push(p + '须为对象'); return; }
  for (const k of Object.keys(w)) if (!['surface', 'span', 'segment', 'root', 'slots', 'confidence', 'alternatives', 'evidence', 'verbatim'].includes(k)) errors.push(p + '未知字段:' + k);
  if (!text(w.surface)) errors.push(p + '.surface须为非空文本');
  if (!spanOk(w.span)) errors.push(p + '.span须为[start,end]且end>start');
  if (w.segment !== undefined && !text(w.segment)) errors.push(p + '.segment须为段id文本');
  if (!object(w.root)) { errors.push(p + '.root须为对象'); return; }
  const r = w.root;
  const glyphless = r.s3a == null && r.s3b == null;
  if (!int(r.id) || (!glyphless && (!int(r.s3a) || !int(r.s3b)))) errors.push(p + '.root须给出整数id（有字形概念另须整数s3a/s3b，无字形概念s3a/s3b=null）');
  else {
    const real = opts.byId.get(r.id);
    if (!real) errors.push(p + '.root.id指向不存在的概念:' + r.id);
    else if (!glyphless && (real.s3a !== r.s3a || real.s3b !== r.s3b)) errors.push(p + '.root坐标与id不互验（防编造）:' + r.id);
    if (!glyphless) {
      const coordRoot = opts.byCoord.get(r.s3a + ':' + r.s3b);
      if (!coordRoot || coordRoot.id !== r.id) errors.push(p + '.root坐标反查id不一致');
    }
  }
  if (w.slots !== undefined) {
    if (!object(w.slots)) errors.push(p + '.slots须为对象');
    else for (const [slot, val] of Object.entries(w.slots)) {
      if (!S8_ROW_SLOTS.includes(slot)) errors.push(p + '.slots非法槽位:' + slot);
      else if ((slot === 'S3a' || slot === 'S3b') && val === null && glyphless) { /* 无字形概念 s3a/s3b=null 合法（id键控，公理①lemma_zh渲染） */ }
      else if (!S8_SLOT_VALUES[slot].includes(val)) errors.push(p + '.slots值越域:' + slot + '=' + val);
    }
  }
  if (w.confidence !== undefined && (typeof w.confidence !== 'number' || w.confidence < 0 || w.confidence > 1)) errors.push(p + '.confidence须∈[0,1]');
  // 候选约束（若提供该 token 的候选集）
  if (opts.candidates && int(r.id)) {
    const cand = opts.candidates.get(w.surface);
    if (cand) { const c = validateCandidateChoice(cand, r.id); if (!c.ok) errors.push(p + ':' + c.errors.join(';')); }
  }
}

// 校验 §5 输出契约整体。opts: {byId,byCoord,candidates:Map<surface,senses[]>,sourceText}
export function validateFillContract(doc, opts = {}) {
  const errors = [];
  const idx = opts.byId ? opts : rootIndex(opts.lex);
  const o = { ...opts, byId: idx.byId, byCoord: idx.byCoord };
  if (!object(doc)) return { valid: false, errors: ['契约须为对象'], semanticApproval: false };
  for (const k of Object.keys(doc)) if (!['status', 'lang', 'segments', 'words', 'uncovered', 'coverage'].includes(k)) errors.push('未知字段:' + k);
  if (!STATUSES.includes(doc.status)) errors.push('status须∈ok/partial/unrepresentable');
  if (!Array.isArray(doc.lang) || doc.lang.length === 0 || !doc.lang.every(text)) errors.push('lang须为非空语言标签数组');
  if (!Array.isArray(doc.segments)) errors.push('segments须为数组');
  else for (const [i, s] of doc.segments.entries()) {
    const p = 'segments[' + i + ']';
    if (!object(s)) { errors.push(p + '须为对象'); continue; }
    if (!text(s.id) || !text(s.lang) || typeof s.text !== 'string' || !spanOk(s.span)) errors.push(p + '须含id/lang/text/span');
  }
  if (!Array.isArray(doc.words)) errors.push('words须为数组');
  else for (const [i, w] of doc.words.entries()) validateWord(w, i, o, errors);
  if (!Array.isArray(doc.uncovered)) errors.push('uncovered须为数组');
  else for (const [i, u] of doc.uncovered.entries()) {
    const p = 'uncovered[' + i + ']';
    if (!object(u)) { errors.push(p + '须为对象'); continue; }
    if (!text(u.surface) || !spanOk(u.span) || !text(u.reason)) errors.push(p + '须含surface/span/reason（不得静默丢弃）');
  }
  if (!object(doc.coverage)) errors.push('coverage须为对象');
  else {
    const c = doc.coverage;
    if (!int(c.contentChars) || !int(c.matchedChars) || c.contentChars < 0 || c.matchedChars < 0 || c.matchedChars > c.contentChars) errors.push('coverage计数字段非法');
    const ratio = c.contentChars === 0 ? 0 : c.matchedChars / c.contentChars;
    if (typeof c.ratio !== 'number' || Math.abs(c.ratio - ratio) > 1e-9) errors.push('coverage.ratio须=matchedChars/contentChars');
  }
  // 三态一致性：ok 不得有 uncovered；unrepresentable 不得有 words
  if (doc.status === 'ok' && Array.isArray(doc.uncovered) && doc.uncovered.length) errors.push('status=ok不得含uncovered');
  if (doc.status === 'unrepresentable' && Array.isArray(doc.words) && doc.words.length) errors.push('status=unrepresentable不得含words（不得伪造）');
  return { valid: errors.length === 0, errors, semanticApproval: false, requiresHumanReview: true };
}

// 阶段1：把现行机械 mapText 结果包一层 §5 契约（模型开关默认关，机械结果即基线）。
// mapTextResult: {status,roots,words,coverage,spans,uncovered,lang}
export function wrapAsFillContract(mapTextResult, sourceText, opts = {}) {
  const lang = opts.lang || mapTextResult.lang || 'zh';
  const segId = 's1';
  const segments = [{ id: segId, lang, text: sourceText, span: [0, sourceText.length] }];
  const words = (mapTextResult.spans || []).map((sp) => {
    const p = (sp.root.place || [{ role: 'C', type: sp.root.bfo_type }])[0];
    const slots = normalizeSlots({ s1: p.role + '_U', s2: 'A', s3a: sp.root.s3a, s3b: sp.root.s3b, s4: 'INF', s5: 'LG', s6: p.role === 'C' ? 'PRED' : 'ARG', s7: 'N' });
    return {
      surface: sp.surface,
      span: [sp.start, sp.end],
      segment: segId,
      root: { id: sp.root.id, s3a: sp.root.s3a, s3b: sp.root.s3b, lemma_zh: sp.root.lemma_zh, field: sp.root.field },
      slots,
    };
  });
  const uncovered = (mapTextResult.uncovered || []).map((u) => ({ surface: u.surface, span: [u.start, u.end], reason: u.reason }));
  const contentChars = mapTextResult.contentChars ?? [...sourceText].filter((ch) => /[㐀-鿿]/u.test(ch) || /[A-Za-z]/.test(ch)).length;
  const matchedChars = mapTextResult.matchedChars ?? (mapTextResult.spans || []).reduce((n, sp) => n + (sp.end - sp.start), 0);
  const coverage = { contentChars, matchedChars, ratio: contentChars === 0 ? 0 : matchedChars / contentChars };
  // §5 三态：ok=无 uncovered 且机械 STRUCTURED；REJECT=unrepresentable；其余 partial。
  const status = mapTextResult.status === 'REJECT' ? 'unrepresentable'
    : (mapTextResult.status === 'STRUCTURED' && uncovered.length === 0) ? 'ok' : 'partial';
  return { status, lang: [lang], segments, words, uncovered, coverage };
}