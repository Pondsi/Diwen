// 真实映射评测：自然语 → 迪文词根 的基线映射器 + 评测器。
//
// 定位：这不是"迪文自动翻译器"，而是**可复现的基线**。
//   它只做确定性词典最长匹配，用来量化"词表覆盖率"与"模型映射上限"，
//   让"映射准确率是真正瓶颈"这句话有数字支撑，而不是感觉。
//
// 输出三态与知识库同口径：STRUCTURED / FALLBACK_TEXT / REJECT。

import { loadLexicon } from '../lexicon/index.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const LEXICON_ALIASES_PATH = join(__dirname, '..', '..', 'data', 'lexicon-aliases.json');

export function loadLexiconAliases(path = LEXICON_ALIASES_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function validateLexiconAliases(data, lex = loadLexicon()) {
  const errors = [];
  const entries = (data && data.entries) || {};
  const lemmas = new Set(lex.roots.map((r) => r.lemma_zh));
  for (const [surface, target] of Object.entries(entries)) {
    if (typeof surface !== 'string' || surface.length === 0) errors.push('别名键必须是非空字符串');
    if (!lemmas.has(target)) errors.push('别名目标不在词表：' + target);
  }
  return { valid: errors.length === 0, errors };
}

const CJK = /[\u3400-\u9FFF\uF900-\uFAFF]/;
const ASCII_WORD = /[A-Za-z]/;

// 单字词根的保护名单：这些双字组合里的单字不应被当作独立词根命中。
// 例：「使用」里的「使」不是 make，「即使」里的「使」也不是。
// 只作用于长度为 1 的中文 lemma，且仅在"紧跟其后的两字恰好是这些组合"时跳过。
const SINGLE_CHAR_GUARD = new Set([
  '使用', '使得', '即使', '假设', '似乎', '关于', '对于', '由于', '成为',
  '认为', '以为', '作为', '因为', '所以', '并且', '而且', '虽然', '但是',
  '如果', '只要', '只有', '已经', '正在', '可以', '应该', '必须', '需要',
  '进行', '通过', '根据', '按照', '为了', '以及', '或者', '东西', '时候', '好听',
]);

function buildMatchers(lex, aliases) {
  const list = [];
  for (const r of lex.roots) {
    if (r.lemma_zh) list.push({ lemma: r.lemma_zh, ascii: false, root: r });
    if (r.lemma_en) list.push({ lemma: r.lemma_en, ascii: true, root: r });
  }
  const byLemma = new Map(lex.roots.map((r) => [r.lemma_zh, r]));
  for (const [surface, target] of Object.entries((aliases && aliases.entries) || {})) {
    const root = byLemma.get(target);
    if (root && surface) list.push({ lemma: surface, ascii: false, root });
  }
  list.sort((a, b) => b.lemma.length - a.lemma.length);
  return list;
}

function isAsciiBoundary(text, start, end) {
  const before = start > 0 ? text[start - 1] : '';
  const after = end < text.length ? text[end] : '';
  return !(ASCII_WORD.test(before) || ASCII_WORD.test(after));
}

/** 最长匹配的命中区间（供覆盖率/缺口分析使用） */
export function matchSpans(text, lex = loadLexicon(), aliases) {
  const matchers = buildMatchers(lex, aliases === undefined ? loadLexiconAliases() : aliases);
  const spans = [];
  let i = 0;
  while (i < text.length) {
    let hit = null;
    for (const m of matchers) {
      if (!text.startsWith(m.lemma, i)) continue;
      if (m.ascii && !isAsciiBoundary(text, i, i + m.lemma.length)) continue;
      hit = m;
      break;
    }
    if (hit) {
      const next2 = text.slice(i, i + 2);
      const prev2 = text.slice(Math.max(0, i - 1), i + 1);
      const guarded = SINGLE_CHAR_GUARD.has(next2) || SINGLE_CHAR_GUARD.has(prev2);
      if (hit.lemma.length === 1 && CJK.test(hit.lemma) && guarded) { i += 1; continue; }
      spans.push({ start: i, end: i + hit.lemma.length, lemma: hit.lemma, root: hit.root });
      i += hit.lemma.length;
    } else i += 1;
  }
  return spans;
}

/** 词典最长匹配；返回命中的词根（按首次出现去重）与覆盖率 */
export function matchRoots(text, lex = loadLexicon(), aliases) {
  const spans = matchSpans(text, lex, aliases);
  const hits = [];
  const seen = new Set();
  let matchedChars = 0;
  for (const sp of spans) {
    const key = sp.root.s3a + ':' + sp.root.s3b;
    if (!seen.has(key)) { seen.add(key); hits.push(sp.root); }
    matchedChars += sp.lemma.length;
  }
  const contentChars = [...text].filter((ch) => CJK.test(ch) || ASCII_WORD.test(ch)).length;
  const coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
  return { roots: hits, coverage, contentChars, matchedChars, spans };
}

function slotsOfRoot(root) {
  return (root.place || [{ role: 'C', type: root.bfo_type }]).map((p) => ({
    s1: p.role + '_U',
    s2: 'A',
    s3a: root.s3a,
    s3b: root.s3b,
    s4: 'INF',
    s5: 'LG',
    s6: p.role === 'C' ? 'PRED' : 'ARG',
    s7: 'N',
  }));
}

/**
 * 基线映射：文本 → { status, roots, words, coverage }
 */
export function mapText(text, lex = loadLexicon(), opts = {}) {
  const { roots, coverage, spans } = matchRoots(text, lex);
  const words = roots.flatMap(slotsOfRoot);
  let status;
  // 三态口径（可校准）：锚点数量与覆盖率同时达标才算结构化
  // 校准结果（2026-11-14，84 条标注集）：minRoots=1，minCoverage=0.2 → 98.8%
  const minRoots = opts.minRoots ?? 1;
  const minCoverage = opts.minCoverage ?? 0.4;
  if (roots.length === 0) status = 'REJECT';
  else if (roots.length >= minRoots && coverage >= minCoverage) status = 'STRUCTURED';
  else status = 'FALLBACK_TEXT';
  return { status, roots: roots.map((r) => r.s3a + ':' + r.s3b), words, coverage, spans };
}

/** 建 lemma → root 索引，供评测把期望 lemma 解析为词根 ID */
export function lemmaIndex(lex = loadLexicon()) {
  const map = new Map();
  for (const r of lex.roots) {
    if (r.lemma_zh) map.set(r.lemma_zh, r);
    if (r.lemma_en) map.set(r.lemma_en, r);
  }
  return map;
}

/**
 * 评测：micro P/R/F1 + 精确集合命中 + 三态准确率 + 分领域明细。
 */
export function evaluateMapping(cases, options = {}) {
  const lex = options.lexicon || loadLexicon();
  const idx = lemmaIndex(lex);
  const rows = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let exact = 0;
  let statusOk = 0;
  let missingGold = 0;

  for (const c of cases) {
    const gold = [];
    for (const lemma of c.gold || []) {
      const r = idx.get(lemma);
      if (!r) { missingGold += 1; continue; }
      gold.push(r.s3a + ':' + r.s3b);
    }
    const pred = mapText(c.text, lex);
    const goldSet = new Set(gold);
    const predSet = new Set(pred.roots);
    const hit = [...predSet].filter((x) => goldSet.has(x));
    tp += hit.length;
    fp += predSet.size - hit.length;
    fn += goldSet.size - hit.length;
    const isExact = goldSet.size === predSet.size && hit.length === goldSet.size;
    if (isExact) exact += 1;
    const okStatus = pred.status === (c.expectStatus || 'STRUCTURED');
    if (okStatus) statusOk += 1;
    rows.push({
      id: c.id,
      domain: c.domain,
      status: pred.status,
      expectStatus: c.expectStatus || 'STRUCTURED',
      statusOk: okStatus,
      gold: [...goldSet],
      pred: [...predSet],
      exact: isExact,
      coverage: Number(pred.coverage.toFixed(3)),
    });
  }

  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const domains = [...new Set(rows.map((r) => r.domain))];
  const byDomain = {};
  for (const d of domains) {
    const rs = rows.filter((r) => r.domain === d);
    byDomain[d] = {
      cases: rs.length,
      exact: rs.filter((r) => r.exact).length,
      statusOk: rs.filter((r) => r.statusOk).length,
      avgCoverage: Number((rs.reduce((s, r) => s + r.coverage, 0) / rs.length).toFixed(3)),
    };
  }

  return {
    cases: rows.length,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
    exact: exact,
    exactRate: Number((exact / rows.length).toFixed(4)),
    statusOk,
    statusRate: Number((statusOk / rows.length).toFixed(4)),
    missingGold,
    byDomain,
    rows,
  };
}

export function formatMappingReport(result) {
  const lines = [];
  lines.push('# 迪文真实映射评测报告（基线）', '');
  lines.push('> 映射器：词典最长匹配基线（确定性、零模型调用）。');
  lines.push('> 用途：量化词表覆盖率与映射上限，不代表迪文最终映射质量。', '');
  lines.push('| 指标 | 值 |', '|---|---|');
  lines.push('| 用例数 | ' + result.cases + ' |');
  lines.push('| 词根 micro precision | ' + (result.precision * 100).toFixed(1) + '% |');
  lines.push('| 词根 micro recall | ' + (result.recall * 100).toFixed(1) + '% |');
  lines.push('| 词根 micro F1 | ' + (result.f1 * 100).toFixed(1) + '% |');
  lines.push('| 词根集合完全命中 | ' + result.exact + '/' + result.cases + '（' + (result.exactRate * 100).toFixed(1) + '%） |');
  lines.push('| 三态判定正确 | ' + result.statusOk + '/' + result.cases + '（' + (result.statusRate * 100).toFixed(1) + '%） |');
  lines.push('| 期望词根未登记 | ' + result.missingGold + ' |', '');
  lines.push('## 分领域', '', '| 领域 | 用例 | 完全命中 | 三态正确 | 平均覆盖率 |', '|---|---|---|---|---|');
  for (const [d, s] of Object.entries(result.byDomain)) {
    lines.push('| ' + d + ' | ' + s.cases + ' | ' + s.exact + ' | ' + s.statusOk + ' | ' + (s.avgCoverage * 100).toFixed(1) + '% |');
  }
  lines.push('', '## 逐条', '', '| id | 领域 | 状态 | 期望 | 覆盖率 | 完全命中 |', '|---|---|---|---|---|---|');
  for (const r of result.rows) {
    lines.push('| ' + r.id + ' | ' + r.domain + ' | ' + r.status + ' | ' + r.expectStatus + ' | ' + (r.coverage * 100).toFixed(1) + '% | ' + (r.exact ? '✓' : '✗') + ' |');
  }
  return lines.join('\n') + '\n';
}
