// 模型映射评测：把"某模型给出的词根预测"按与基线相同的口径打分。
// 与基线评测的区别只在预测来源：这里不读文本匹配，只吃预测结果，
// 因此任何模型（本地 Ollama / 远端 API / 人工）都能接进来。

import { loadLexicon } from '../lexicon/index.js';
import { lemmaIndex } from './index.js';

/**
 * @param {Array<{id:string,domain:string,text:string,gold:string[],expectStatus?:string}>} cases
 * @param {Record<string, string[]>} predictions  id → 预测的 lemma 列表
 */
export function evaluatePredicted(cases, predictions, options = {}) {
  const lex = options.lexicon || loadLexicon();
  const idx = lemmaIndex(lex);
  const rows = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let exact = 0;
  let unknown = 0;

  for (const c of cases) {
    const gold = [];
    for (const lemma of c.gold || []) {
      const r = idx.get(lemma);
      if (r) gold.push(r.s3a + ':' + r.s3b);
    }
    const predLemmas = Array.isArray(predictions[c.id]) ? predictions[c.id] : [];
    const pred = [];
    for (const lemma of predLemmas) {
      const r = idx.get(lemma);
      if (r) pred.push(r.s3a + ':' + r.s3b);
      else unknown += 1;
    }
    const goldSet = new Set(gold);
    const predSet = new Set(pred);
    const hit = [...predSet].filter((x) => goldSet.has(x));
    tp += hit.length;
    fp += predSet.size - hit.length;
    fn += goldSet.size - hit.length;
    const isExact = goldSet.size === predSet.size && hit.length === goldSet.size;
    if (isExact) exact += 1;
    const status = predSet.size === 0 ? 'REJECT' : 'STRUCTURED';
    const expectStatus = c.expectStatus || 'STRUCTURED';
    rows.push({
      id: c.id,
      domain: c.domain,
      gold: [...goldSet],
      pred: [...predSet],
      unknownLemmas: predLemmas.filter((l) => !idx.has(l)),
      exact: isExact,
      status,
      expectStatus,
      statusOk: status === expectStatus,
    });
  }

  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const byDomain = {};
  for (const r of rows) {
    if (!byDomain[r.domain]) byDomain[r.domain] = { cases: 0, exact: 0, hits: 0, preds: 0, golds: 0 };
    const b = byDomain[r.domain];
    b.cases += 1;
    if (r.exact) b.exact += 1;
    b.preds += r.pred.length;
    b.golds += r.gold.length;
    b.hits += r.pred.filter((x) => r.gold.includes(x)).length;
  }

  return {
    cases: rows.length,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
    exact,
    exactRate: Number((exact / rows.length).toFixed(4)),
    statusOk: rows.filter((r) => r.statusOk).length,
    statusRate: Number((rows.filter((r) => r.statusOk).length / rows.length).toFixed(4)),
    unknownLemmas: unknown,
    byDomain,
    rows,
  };
}

export function formatModelReport(result, meta = {}) {
  const lines = [];
  lines.push('# 迪文模型映射评测报告', '');
  lines.push('> 模型：' + (meta.model || 'unknown'));
  lines.push('> 用例数：' + result.cases + '；评测集：data/mapping-eval.json。');
  lines.push('> 口径：模型只允许输出词表内 lemma；词表外输出计入 unknownLemmas 且不参与匹配。', '');
  lines.push('| 指标 | 值 |', '|---|---|');
  lines.push('| 词根 micro precision | ' + (result.precision * 100).toFixed(1) + '% |');
  lines.push('| 词根 micro recall | ' + (result.recall * 100).toFixed(1) + '% |');
  lines.push('| 词根 micro F1 | ' + (result.f1 * 100).toFixed(1) + '% |');
  lines.push('| 集合完全命中 | ' + result.exact + '/' + result.cases + '（' + (result.exactRate * 100).toFixed(1) + '%） |');
  lines.push('| 拒收判定正确 | ' + result.statusOk + '/' + result.cases + '（' + (result.statusRate * 100).toFixed(1) + '%） |');
  lines.push('| 词表外 lemma | ' + result.unknownLemmas + ' |', '');
  lines.push('## 分领域', '', '| 领域 | 用例 | 完全命中 | 词根 P | 词根 R |', '|---|---|---|---|---|');
  for (const [d, b] of Object.entries(result.byDomain)) {
    const p = b.preds === 0 ? 0 : b.hits / b.preds;
    const r = b.golds === 0 ? 0 : b.hits / b.golds;
    lines.push('| ' + d + ' | ' + b.cases + ' | ' + b.exact + ' | ' + (p * 100).toFixed(0) + '% | ' + (r * 100).toFixed(0) + '% |');
  }
  lines.push('', '## 错误明细', '', '| id | 期望 | 预测 | 多余 | 漏掉 |', '|---|---|---|---|---|');
  for (const r of result.rows.filter((x) => !x.exact)) {
    const extra = r.pred.filter((x) => !r.gold.includes(x));
    const missing = r.gold.filter((x) => !r.pred.includes(x));
    lines.push('| ' + r.id + ' | ' + r.gold.join(',') + ' | ' + r.pred.join(',') + ' | ' + extra.join(',') + ' | ' + missing.join(',') + ' |');
  }
  return lines.join('\n') + '\n';
}
