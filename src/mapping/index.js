// 真实映射评测：自然语 → 迪文词根 的基线映射器 + 评测器。
//
// 定位：这不是"迪文自动翻译器"，而是**可复现的基线**。
//   它只做确定性词典最长匹配，用来量化"词表覆盖率"与"模型映射上限"，
//   让"映射准确率是真正瓶颈"这句话有数字支撑，而不是感觉。
//
// 输出三态与知识库同口径：STRUCTURED / FALLBACK_TEXT / REJECT。

import { loadLexicon } from '../lexicon/index.js';

const CJK = /[\u3400-\u9FFF\uF900-\uFAFF]/;
const ASCII_WORD = /[A-Za-z]/;

function buildMatchers(lex) {
  const list = [];
  for (const r of lex.roots) {
    if (r.lemma_zh) list.push({ lemma: r.lemma_zh, ascii: false, root: r });
    if (r.lemma_en) list.push({ lemma: r.lemma_en, ascii: true, root: r });
  }
  list.sort((a, b) => b.lemma.length - a.lemma.length);
  return list;
}

function isAsciiBoundary(text, start, end) {
  const before = start > 0 ? text[start - 1] : '';
  const after = end < text.length ? text[end] : '';
  return !(ASCII_WORD.test(before) || ASCII_WORD.test(after));
}

/** 词典最长匹配；返回命中的词根（按首次出现去重）与覆盖率 */
export function matchRoots(text, lex = loadLexicon()) {
  const matchers = buildMatchers(lex);
  const hits = [];
  const seen = new Set();
  let i = 0;
  let matchedChars = 0;
  while (i < text.length) {
    let hit = null;
    for (const m of matchers) {
      if (!text.startsWith(m.lemma, i)) continue;
      if (m.ascii && !isAsciiBoundary(text, i, i + m.lemma.length)) continue;
      hit = m;
      break;
    }
    if (hit) {
      const key = hit.root.s3a + ':' + hit.root.s3b;
      if (!seen.has(key)) { seen.add(key); hits.push(hit.root); }
      matchedChars += hit.lemma.length;
      i += hit.lemma.length;
    } else {
      i += 1;
    }
  }
  const contentChars = [...text].filter((ch) => CJK.test(ch) || ASCII_WORD.test(ch)).length;
  const coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
  return { roots: hits, coverage, contentChars, matchedChars };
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
export function mapText(text, lex = loadLexicon()) {
  const { roots, coverage } = matchRoots(text, lex);
  const words = roots.flatMap(slotsOfRoot);
  let status;
  // 三态口径：无锚点=拒收；有谓词锚点=结构化；只有论元碎片=回退原文
  if (roots.length === 0) status = 'REJECT';
  else if (words.some((w) => w.s6 === 'PRED')) status = 'STRUCTURED';
  else status = 'FALLBACK_TEXT';
  return { status, roots: roots.map((r) => r.s3a + ':' + r.s3b), words, coverage };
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
