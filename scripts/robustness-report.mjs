// 低分辨率 / 噪点鲁棒性报告：npm run robustness

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { robustnessMatrix, ROBUST_SLOTS, slotAccuracy } from '../src/glyph/robustness.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const rows = robustnessMatrix({ factors: [1, 2, 4], flips: [0, 1, 2, 4] });

const lines = [];
lines.push('# 图案鲁棒性报告（低分辨率 / 噪点）', '');
lines.push('> 图案为单色位图，色觉类型不影响识别；影响可读性的是采样分辨率与像素翻转。');
lines.push('> 方法：确定性降采样（块平均）+ 确定性翻转，再用最近邻查回原值。', '');
lines.push('| 槽位 | 分辨率 | 翻转 | 正确/总数 | 准确率 |', '|---|---|---|---|---|');
for (const r of rows) {
  lines.push('| ' + r.slot + ' | ' + (8 / r.factor) + '×' + (8 / r.factor) + ' | ' + r.flips + ' | ' + r.correct + '/' + r.total + ' | ' + (r.accuracy * 100).toFixed(1) + '% |');
}

const summary = [1, 2, 4].map((factor) => {
  const per = ROBUST_SLOTS.map((s) => ({ slot: s, acc: slotAccuracy(s, { factor, flips: 0 }).accuracy }));
  return {
    factor,
    size: 8 / factor,
    min: Math.min(...per.map((x) => x.acc)),
    avg: per.reduce((a, b) => a + b.acc, 0) / per.length,
    low: per.filter((x) => x.acc < 1).map((x) => x.slot + ' ' + (x.acc * 100).toFixed(1) + '%'),
  };
});
lines.push('', '## 汇总（无噪点）', '', '| 分辨率 | 最低槽位准确率 | 平均 |', '|---|---|---|');
for (const s of summary) lines.push('| ' + s.size + '×' + s.size + ' | ' + (s.min * 100).toFixed(1) + '% | ' + (s.avg * 100).toFixed(1) + '% |');
lines.push('', '## 结论', '');
for (const s of summary) {
  lines.push('- ' + s.size + '×' + s.size + '：最低 ' + (s.min * 100).toFixed(1) + '%，平均 ' + (s.avg * 100).toFixed(1) + '%' + (s.low.length ? '（未全对：' + s.low.join('、') + '）' : '（全部槽位 100%）'));
}
lines.push('', '解读：8×8 语义解码无损；4×4 出现槽位级损失（高低频差异被块平均抹平），适合"人眼粗读"不适合机器解码；2×2 仅保留轮廓，禁止用于语义还原。色觉类型不影响，因为图案是单色位图。');
lines.push('');
fs.writeFileSync(join(ROOT, 'robustness-report.md'), lines.join('\n'), 'utf8');
console.log(JSON.stringify(summary, null, 2));
