import assert from 'node:assert/strict';
import {
  krippendorffAlphaNominal, alphaBootstrapCI, agreementVerdict,
} from '../scripts/qa/ita-alpha.mjs';

// 决策6（第113轮）标注者间一致性门禁：Krippendorff α（名义）+ bootstrap CI + 发布阈值。
// 手工可证用例钉死算法正确性；α 只度量一致性，不冒充语义批准（semanticApproval=false）。
let passed = 0;
const ok = () => { passed += 1; };

// 1) 完全一致 → α=1
{
  const r = krippendorffAlphaNominal([['a', 'a'], ['b', 'b'], ['c', 'c']]);
  assert.equal(r.alpha, 1);
  assert.equal(r.observedDisagreement, 0);
  ok();
}

// 2) 两类完全分歧 → α=-0.5（手工推导：Do=1, Dc=2/3）
{
  const r = krippendorffAlphaNominal([['a', 'b'], ['b', 'a']]);
  assert.equal(r.alpha, -0.5);
  assert.equal(r.observedDisagreement, 1);
  assert.ok(Math.abs(r.expectedDisagreement - 0.6667) < 0.001);
  ok();
}

// 3) 三标注者混合用例 → α=0.6（手工推导：o_aa=4,o_ab=1,o_ba=1,o_bb=3; Do=2/9, Dc=40/72）
{
  const r = krippendorffAlphaNominal([['a', 'a', 'a'], ['a', 'a', 'b'], ['b', 'b', 'b']]);
  assert.equal(r.alpha, 0.6);
  assert.equal(r.nUnits, 3);
  assert.ok(Math.abs(r.observedDisagreement - 0.2222) < 0.001);
  assert.ok(Math.abs(r.expectedDisagreement - 0.5556) < 0.001);
  ok();
}

// 4) 单一类别（无期望分歧）→ α=1；无配对/空 → α=null（不可计算，不伪造）
{
  assert.equal(krippendorffAlphaNominal([['a', 'a'], ['a', 'a']]).alpha, 1);
  assert.equal(krippendorffAlphaNominal([['a'], ['b']]).alpha, null);
  assert.equal(krippendorffAlphaNominal([]).alpha, null);
  assert.equal(krippendorffAlphaNominal(null).alpha, null);
  ok();
}

// 5) 缺失值跳过：含 null 的单元按有效值计算，不污染
{
  const withMissing = krippendorffAlphaNominal([['a', null, 'a'], ['b', 'b', null], ['c', 'c', 'c']]);
  const clean = krippendorffAlphaNominal([['a', 'a'], ['b', 'b'], ['c', 'c']]);
  assert.equal(withMissing.alpha, clean.alpha); // 缺失剔除后等价于完全一致
  assert.equal(withMissing.alpha, 1);
  ok();
}

// 6) bootstrap CI 确定性 + 区间有序
{
  const data = [['a', 'a', 'a'], ['a', 'a', 'b'], ['b', 'b', 'b'], ['a', 'b', 'a'], ['b', 'b', 'a']];
  const c1 = alphaBootstrapCI(data, { nResamples: 200, seed: 1 });
  const c2 = alphaBootstrapCI(data, { nResamples: 200, seed: 1 });
  assert.deepEqual(c1, c2);
  assert.ok(c1.lo <= c1.hi);
  assert.equal(c1.n, 5);
  assert.equal(c1.point, krippendorffAlphaNominal(data).alpha);
  const empty = alphaBootstrapCI([], { nResamples: 50 });
  assert.equal(empty.point, null);
  ok();
}

// 7) 发布阈值裁定（Krippendorff 2004：≥0.8 发布 / 0.667–0.8 待审 / <0.667 复审）
{
  assert.equal(agreementVerdict(0.85).verdict, 'publishable');
  assert.equal(agreementVerdict(0.85).publishable, true);
  assert.equal(agreementVerdict(0.7).verdict, 'tentative');
  assert.equal(agreementVerdict(0.7).publishable, false);
  assert.equal(agreementVerdict(0.5).verdict, 'review');
  assert.equal(agreementVerdict(0.667).verdict, 'tentative'); // 边界含
  assert.equal(agreementVerdict(0.8).verdict, 'publishable'); // 边界含
  assert.equal(agreementVerdict(null).verdict, 'insufficient');
  // 一致≠正确：任何裁定 semanticApproval 恒 false
  for (const a of [0.9, 0.7, 0.5, null]) assert.equal(agreementVerdict(a).semanticApproval, false);
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '决策6 Krippendorff α 一致性门禁（名义+缺失+bootstrap CI+发布阈值）', semanticApproval: false }));