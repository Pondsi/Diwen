// 多模型映射评测对比：读 data/mapping-predictions-*.json 与基线，产出报告。
// 用法：node scripts/mapping-models-compare.mjs

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { evaluateMapping } from '../src/mapping/index.js';
import { evaluatePredicted } from '../src/mapping/model-eval.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(fs.readFileSync(join(ROOT, 'data', 'mapping-eval.json'), 'utf8'));

const rows = [];
const base = evaluateMapping(spec.cases);
rows.push({ name: 'baseline（词典最长匹配）', ...base });

const files = fs.readdirSync(join(ROOT, 'data')).filter((f) => /^mapping-predictions-.*\.json$/.test(f));
for (const f of files) {
  const snapshot = JSON.parse(fs.readFileSync(join(ROOT, 'data', f), 'utf8'));
  const r = evaluatePredicted(spec.cases, snapshot.predictions || {});
  rows.push({ name: snapshot.model || f, ...r });
}

rows.sort((a, b) => b.f1 - a.f1);

const lines = [];
lines.push('# 迪文映射评测：多模型对比', '');
lines.push('> 评测集：data/mapping-eval.json（' + spec.cases.length + ' 条，' + new Set(spec.cases.map((c) => c.domain)).size + ' 个领域，其中 ' + spec.cases.filter((c) => (c.expectStatus || '') === 'REJECT').length + ' 条应拒收负例）。');
lines.push('> 口径：只允许输出词表内 lemma；词表外输出计入 unknown，不参与匹配。');
lines.push('> baseline 为确定性词典最长匹配，代表"词表内可达性上界"。', '');
lines.push('| 映射器 | Precision | Recall | F1 | 集合命中 | 三态正确 | 词表外 |', '|---|---|---|---|---|---|---|');
for (const r of rows) {
  lines.push('| ' + r.name + ' | ' + (r.precision * 100).toFixed(1) + '% | ' + (r.recall * 100).toFixed(1) + '% | ' + (r.f1 * 100).toFixed(1) + '% | ' + r.exact + '/' + r.cases + ' | ' + (r.statusRate * 100).toFixed(0) + '% | ' + (r.unknownLemmas || 0) + ' |');
}
lines.push('', '## 观察', '');
lines.push('- 模型随规模提升的是**召回**：2B 67.8% → 8B 76.3% → 27B 93.2%；precision 始终接近 100%。');
lines.push('- 错误形态一致：漏掉第 3–4 个次要词根（result/evidence/execute/promise），几乎不误报。');
lines.push('- baseline 的 100% recall 来自"词典匹配"定义，不代表真实模型能力。');
lines.push('- deepseek-flash 行为当前会话模型自评（作者与金标准同一模型），存在偏差，不作独立证据。');
lines.push('');
fs.writeFileSync(join(ROOT, 'mapping-models-report.md'), lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
