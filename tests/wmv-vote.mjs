// wmv-vote.mjs 单测 —— 校准加权多数的计票语义（round270 固化）。
// 覆盖：留一估计平局弃权、收缩权重、二元加权多数零权回退、多类 argmax/平局。
import assert from 'node:assert/strict';
import { leaveOneOutEstimate, resolveWeights, binaryMajority, classMajority, MIN_N, SHRINK_K, SHRINK_P0 } from '../scripts/qa/wmv-vote.mjs';

let n = 0;
const ok = () => { n += 1; };

// 1) 留一估计：平局弃权（2:2 不计入），单他票以该票为参照
{
  const items = [
    { id: 'a', votes: { j1: 1, j2: 1, j3: 0, j4: 0, j5: 1 } }, // j1 的他票 1,0,0,1 = 2:2 平局 → j1 弃权
    { id: 'b', votes: { j1: 1, j2: 1 } },                       // j1 参照 j2=1 → hit
    { id: 'c', votes: { j1: 0, j2: 1, j3: 1 } },                // j1 他票 2 票多数 1 → miss
  ];
  const e = leaveOneOutEstimate(items);
  assert.equal(e.get('j1').n, 2, '平局项应弃权');
  assert.equal(Math.round(e.get('j1').p * 100) / 100, 0.5);
  ok();
}

// 2) 收缩权重：n<MIN_N 不给 0；全体未校准退化为 1
{
  const est = new Map([
    ['cal', { p: 0.9, n: MIN_N }],
    ['thin', { p: 0.5, n: 2 }],
  ]);
  const w = resolveWeights(est);
  assert.ok(w.get('cal') > 1.5, '校准裁判保留 NP 权重');
  assert.ok(w.get('thin') > 0.5, '未校准裁判不得为 0（未知≠零影响）');
  assert.ok(w.get('thin') < w.get('cal'), '收缩权重不高于已校准高可靠裁判');
  const allThin = resolveWeights(new Map([['a', { p: 0.9, n: 1 }], ['b', { p: 0.2, n: 0 }]]));
  assert.equal(allThin.get('a'), 1);
  assert.equal(allThin.get('b'), 1);
  assert.equal(SHRINK_K, 10);
  assert.equal(SHRINK_P0, 0.8);
  ok();
}

// 3) 二元加权多数：加权翻转 / 全零权回退无权 / 对象票面
{
  const votes = { strong: true, weak1: false, weak2: false };
  const wFlip = new Map([['strong', 5], ['weak1', 1], ['weak2', 1]]);
  assert.equal(binaryMajority(votes, wFlip), 1, '高可靠 1 票可胜低可靠 2 票');
  assert.equal(binaryMajority(votes, new Map([['strong', 1], ['weak1', 1], ['weak2', 1]])), 0, '无权多数 2:1 反向');
  assert.equal(binaryMajority(votes, new Map([['strong', 0], ['weak1', 0], ['weak2', 0]])), 0, '全零权回退无权');
  assert.equal(binaryMajority({ a: { covered: true }, b: { covered: null } }, new Map([['a', 2]])), 1, '对象票面 + 无效票不入');
  assert.equal(binaryMajority({}, new Map()), 0, '空票面回 0');
  ok();
}

// 4) 多类：加权 argmax、平局 tie、非法票剔除
{
  const CLS = ['narrower-a', 'narrower-b', 'overlap', 'distinct'];
  const votes = { m: 'overlap', q: 'distinct', g: 'distinct' };
  assert.equal(classMajority(votes, new Map([['m', 1], ['q', 1], ['g', 1]]), CLS), 'distinct', '无权 2:1');
  assert.equal(classMajority(votes, new Map([['m', 5], ['q', 1], ['g', 1]]), CLS), 'overlap', '加权翻转');
  assert.equal(classMajority({ m: 'overlap', q: 'distinct' }, new Map([['m', 1], ['q', 1]]), CLS), 'tie', '1:1 平局');
  assert.equal(classMajority({ m: 'overlap', q: 'nonsense' }, new Map([['m', 1], ['q', 1]]), CLS), 'overlap', '非法票剔除');
  assert.equal(classMajority({ m: 'overlap', q: 'distinct' }, new Map([['m', 0], ['q', 0]]), CLS), 'tie', '全零权 1:1 平局');
  ok();
}

console.log(`wmv-vote: ${n}/4`);
