// 三态阈值校准：在带 gold 的标注集上扫描 (minRoots, minCoverage)，
// 用三态准确率选阈值。阈值只在"结构化 vs 回退"之间移动，不改拒收规则。

import { loadLexicon } from '../lexicon/index.js';
import { mapText, resolveMode } from './index.js';

export const DEFAULT_GRID = Object.freeze({
  minRoots: [1, 2, 3],
  minCoverage: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
});

export function evaluateThresholds(cases, options = {}) {
  const mode = resolveMode(options); // 决策⑥：唯一默认点解析，空用例同样校验
  const lex = options.lexicon || loadLexicon();
  const grid = options.grid || DEFAULT_GRID;
  const rows = [];
  for (const minRoots of grid.minRoots) {
    for (const minCoverage of grid.minCoverage) {
      let correct = 0;
      const errors = [];
      for (const c of cases) {
        const r = mapText(c.text, lex, { lang: mode, segmentZh: options.segmentZh, minRoots, minCoverage });
        const expect = c.expectStatus || 'STRUCTURED';
        if (r.status === expect) correct += 1;
        else errors.push({ id: c.id, expect, got: r.status, coverage: Number(r.coverage.toFixed(3)) });
      }
      rows.push({
        minRoots,
        minCoverage,
        accuracy: Number((correct / cases.length).toFixed(4)),
        correct,
        errors,
      });
    }
  }
  rows.sort((a, b) => b.accuracy - a.accuracy || b.minCoverage - a.minCoverage);
  return { cases: cases.length, best: rows[0], rows, ...(mode === 'zh' ? { mappingMode: 'zh', independentChineseEvaluation: false } : {}) };
}

export function formatCalibrationReport(result) {
  const lines = [];
  lines.push('# 三态阈值校准报告', '');
  if (result.mappingMode === 'zh') lines.push('> 预测入口：显式中文；历史状态标注兼容，非独立中文验收；网格扫描不改变生产默认阈值。', '');
  lines.push('> 规则：roots=0 → REJECT；roots≥minRoots 且 coverage≥minCoverage → STRUCTURED；其余 → FALLBACK_TEXT。');
  lines.push('> 标注集：' + result.cases + ' 条（调参集 + 留出集）。', '');
  lines.push('| minRoots | minCoverage | 准确率 | 错判 |', '|---|---|---|---|');
  for (const r of result.rows.slice(0, 10)) {
    lines.push('| ' + r.minRoots + ' | ' + r.minCoverage.toFixed(1) + ' | ' + (r.accuracy * 100).toFixed(1) + '% | ' + r.errors.length + ' |');
  }
  lines.push('', '最佳：minRoots=' + result.best.minRoots + '，minCoverage=' + result.best.minCoverage + '，准确率 ' + (result.best.accuracy * 100).toFixed(1) + '%。', '');
  return lines.join('\n');
}
