// 决策⑭第四步混淆矩阵基线回归门禁：基线可复现、结构自洽、覆盖全部义项。
// 不硬断言 accuracy 数值（匹配器改进会改变基线，那是预期）；只断言测量结构正确。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runConfusionBaseline } from '../scripts/qa/sense-confusion-baseline.mjs';

const data = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-ambiguous-sentences.json', import.meta.url), 'utf8'));
const cand = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const { report, rows } = runConfusionBaseline();

assert.equal(report.semanticApproval, false);
assert.equal(report.total, data.sentences.length);
assert.equal(rows.length, data.sentences.length);
assert(report.accuracy >= 0 && report.accuracy <= 1);
assert.equal(report.correct, rows.filter((r) => r.ok).length);
assert(report.overMapVerbatim + report.underMapMissed <= report.total);

// 矩阵覆盖候选索引全部词形/义项，每义项≥2句
const surfaces = new Set(cand.entries.map((e) => e.surface));
assert.deepEqual(new Set(Object.keys(report.matrix)), surfaces);
for (const e of cand.entries) {
  assert(report.matrix[e.surface], '矩阵缺词形: ' + e.surface);
  for (const s of e.senses) {
    const cell = report.matrix[e.surface][s.sense_key];
    assert(cell, '矩阵缺义项: ' + e.surface + '/' + s.sense_key);
    assert(cell.n >= 2, '义项句数须≥2: ' + e.surface + '/' + s.sense_key);
    assert.equal(cell.gold, s.concept);
    const predSum = Object.values(cell.predictions).reduce((a, b) => a + b, 0);
    assert.equal(predSum, cell.n, '预测分布计数须等于句数');
  }
}

// 可复现性：两次运行结果逐字节一致
const again = runConfusionBaseline();
assert.equal(JSON.stringify(again.report), JSON.stringify(report));
console.log(`中文义项混淆矩阵基线门禁：${report.total} 句 / ${surfaces.size} 词形全覆盖，结构自洽、可复现；accuracy=${report.accuracy}（基线测量，非语义批准）`);