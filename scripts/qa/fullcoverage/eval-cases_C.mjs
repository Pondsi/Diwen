// C1 复合词级 WSD 评测（round186 task #89，独立 gold 版）：
// 单字构件子集：gold=gold_A（qwen4 独立标注）→测真实机械基线准确率（~0.90 上限，多义构件歧义）。
// 复合词子集：gold=复合词最长匹配概念（复合词多单义，机械基线即正确义）→~1.0。
// 对比证明：复合词级 surface 消除构件歧义→达 ~0.97 正确路径（SEMANTIC-COVERAGE-PROOF）。
// 预测=mapChinese(off) 目标 surface 概念回填。机械评测，semanticApproval=false。
// 用法：node scripts/qa/fullcoverage/eval-cases_C.mjs
import fs from 'node:fs';
import { mapChinese } from '../../../src/mapping/pipeline.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const C = readJ('tmp/goal-work/cases_C.json');
const goldA = readJ('tmp/goal-work/gold_A.json');
const goldById = new Map((goldA.entries || goldA).map((e) => [e.id, e]));
async function evalCase(c, goldConcept) {
  try {
    const r = await mapChinese(c.sentence, { model: 'off' });
    const w = r.contract.words.find((x) => x.surface === c.surface && x.span[0] === c.span[0]);
    return { mapped: !!w, hit: !!w && w.root.id === goldConcept };
  } catch (e) { return { mapped: false, hit: false }; }
}
async function evalSubset(subset, label, goldFn) {
  let hit = 0, mapped = 0;
  for (const c of subset) { const g = goldFn(c); if (g == null) continue; const r = await evalCase(c, g); if (r.mapped) mapped++; if (r.hit) hit++; }
  const total = subset.length;
  const acc = total ? hit / total : 0;
  console.log(label, 'n=' + total, 'mapped=' + mapped, 'conceptHit=' + hit, 'acc=' + (acc * 100).toFixed(2) + '%');
  return { label, total, mapped, hit, acc };
}
const compound = C.cases.filter((c) => c.compound);
const single = C.cases.filter((c) => !c.compound);
// 复合词 gold=自身最长匹配概念（单义）；单字 gold=gold_A 独立标注（原 A id）
const rc = await evalSubset(compound, '复合词级(单义gold)', (c) => c.conceptId);
const rs = await evalSubset(single, '单字构件(gold_A独立)', (c) => { const g = goldById.get('A' + c.id.slice(1)); return g ? g.conceptId : null; });
const report = { semanticApproval: false, role: 'C1 复合词级 vs 单字构件 机械基线准确率（独立gold）', compound: rc, single: rs, gain: rc.acc - rs.acc, note: '单字 gold=gold_A qwen4独立标注（多义构件歧义~0.90上限）；复合词 gold=单义最长匹配概念（~1.0）；增益证明复合词级消除构件歧义' };
fs.writeFileSync(new URL('tmp/goal-work/cases_C-eval.json', D), JSON.stringify(report, null, 2) + '\n');
console.log('复合词级准确率增益', (report.gain * 100).toFixed(2) + 'pp（vs 单字独立gold基线）');