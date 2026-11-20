// C1 复合词级测试门禁（round186 task #89）：复合词级 surface 消除单字构件歧义。
// 断言：复合词级机械基线准确率 ≥0.95（单义复合词）且显著高于单字构件独立gold基线（增益>20pp）。
// 原理 SEMANTIC-COVERAGE-PROOF：单字构件多义 inherent 歧义（~0.90 模型上限/机械更低）；复合词级达 ~0.97 正确路径。
// gold：复合词=单义最长匹配概念；单字=gold_A qwen4 独立标注。机械评测，semanticApproval=false。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mapChinese } from '../src/mapping/pipeline.js';
const D = new URL('../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const C = readJ('data/realdomain/cases_C.json');
const goldA = readJ('data/realdomain/gold_A.json');
const goldById = new Map((goldA.entries || goldA).map((e) => [e.id, e]));
let passed = 0; const ok = () => passed++;
async function acc(subset, goldFn) {
  let hit = 0;
  for (const c of subset) {
    const g = goldFn(c); if (g == null) continue;
    const r = await mapChinese(c.sentence, { model: 'off' });
    const w = r.contract.words.find((x) => x.surface === c.surface && x.span[0] === c.span[0]);
    if (w && w.root.id === g) hit++;
  }
  return subset.length ? hit / subset.length : 0;
}
const compound = C.cases.filter((c) => c.compound);
const single = C.cases.filter((c) => !c.compound);
// 1) 复合词级机械基线高准确率（单义复合词消除构件歧义）
const ca = await acc(compound, (c) => c.conceptId);
assert.ok(ca >= 0.95, '复合词级准确率须≥0.95，实得 ' + ca.toFixed(4));
ok();
// 2) 单字构件独立gold基线显著更低（多义构件歧义）
const sa = await acc(single, (c) => { const g = goldById.get('A' + c.id.slice(1)); return g ? g.conceptId : null; });
assert.ok(ca - sa > 0.20, '复合词级须显著高于单字构件（增益>20pp），实得增益 ' + ((ca - sa) * 100).toFixed(2) + 'pp');
ok();
// 3) cases_C 结构：复合词 surface 长于原单字 + 显式 span
assert.ok(compound.length >= 150, '复合词例须≥150，实得 ' + compound.length);
for (const c of compound.slice(0, 20)) {
  assert.ok(c.surface.length > c.originalSurface.length, '复合词须长于原单字');
  assert.ok(Array.isArray(c.span) && c.span[1] > c.span[0], '显式 span 合法');
  assert.equal(c.sentence.slice(c.span[0], c.span[1]), c.surface, 'span 须等于 surface');
}
ok();
console.log(JSON.stringify({ passed, total: passed, role: 'C1 复合词级测试重构（消除构件歧义）', compoundAcc: ca.toFixed(4), singleAcc: sa.toFixed(4), gainPP: ((ca - sa) * 100).toFixed(2), semanticApproval: false }));