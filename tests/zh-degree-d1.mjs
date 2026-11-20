import assert from 'node:assert/strict';
import { DEG_INTERVALS, DEG_MIDPOINT, degreeToLabel, degreeToS7, s7ToDegree, S7_DEGREE, S7_VALUES } from '../src/core/constants.js';
import { mapText, degreeFromSpans } from '../src/mapping/index.js';
import { composeRoot } from '../src/compose/engine.js';
import { encodeOuter, decodeOuter, renderOuterSpec, parseOuterSvg } from '../src/render/outer.js';

// D1 连续程度 degree float64[0,1] 契约门禁（additive，不替换冻结 S7 序数槽）。
let passed = 0;
const ok = () => { passed += 1; };

// 1) DEG 区间结构：均 ⊆ [0,1]，a<b，中值正确
{
  for (const [adv, [a, b]] of Object.entries(DEG_INTERVALS)) {
    assert.ok(a >= 0 && b <= 1 && a < b, `区间越界 ${adv}`);
    assert.ok(Math.abs(DEG_MIDPOINT[adv] - (a + b) / 2) < 1e-9, `中值错 ${adv}`);
  }
  ok();
}

// 2) degreeToLabel 序数视图边界（按区间中值就近）
{
  assert.equal(degreeToLabel(null), null);
  assert.equal(degreeToLabel(0.1), '微');
  assert.equal(degreeToLabel(0.25), '有点');
  assert.equal(degreeToLabel(0.475), '挺');
  assert.equal(degreeToLabel(0.675), '很');
  assert.equal(degreeToLabel(0.8), '非常');
  assert.equal(degreeToLabel(DEG_MIDPOINT['极']), '极'); // 0.8999… 浮点边界须归极
  assert.equal(degreeToLabel(0.975), '最');
  assert.equal(degreeToLabel(1.0), '最');
  ok();
}

// 3) degreeFromSpans：span 紧邻 + 文本前缀两路消费
{
  const root = { id: 999999 };
  const spansAdj = [{ lemma: '很', start: 0, end: 1 }, { lemma: '潮湿', start: 1, end: 3, root }];
  const r1 = degreeFromSpans(spansAdj, '很潮湿');
  assert.equal(r1.byRoot[999999], DEG_MIDPOINT['很']);
  assert.equal(r1.annotations[0].label, '很');
  // 前缀路：非常 未匹配为独立 span
  const spansPre = [{ lemma: '模糊', start: 2, end: 4, root }];
  const r2 = degreeFromSpans(spansPre, '非常模糊');
  assert.equal(r2.byRoot[999999], DEG_MIDPOINT['非常']);
  // 无程度副词 → 无注解
  const r3 = degreeFromSpans([{ lemma: '潮湿', start: 0, end: 2, root }], '潮湿');
  assert.equal(Object.keys(r3.byRoot).length, 0);
  ok();
}

// 4) mapText 端到端消费 degree（additive：s7 仍冻结 N，degree 独立连续字段）
{
  const cases = [['很潮湿', '很'], ['非常模糊', '非常'], ['极其干燥', '极'], ['有点湿', '有点'], ['最亮', '最'], ['稍微冷', '微']];
  for (const [text, adv] of cases) {
    const r = mapText(text);
    const withDeg = (r.words || []).filter((w) => w.degree != null);
    assert.ok(withDeg.length >= 1, `无 degree ${text}`);
    assert.ok(Math.abs(withDeg[0].degree - DEG_MIDPOINT[adv]) < 1e-9, `degree 值错 ${text}`);
    assert.equal(withDeg[0].s7, degreeToS7(withDeg[0].degree)); // 方案A：S7 序数槽 = degree 量化视图
  }
  // S7 枚举仍为量化目标域（保 S8 离散字形签名兼容）
  assert.deepEqual(S7_VALUES, ['N', 'S', 'L', 'G', 'X', 'Z', '?']);
  ok();
}

// 5) 方案A：degree↔S7 量化双射（连续源 → 序数视图 → 代表值）
{
  assert.equal(degreeToS7(null), 'N');
  assert.equal(degreeToS7(0.0), 'Z');
  assert.equal(degreeToS7(0.1), 'S');
  assert.equal(degreeToS7(0.3), 'L');
  assert.equal(degreeToS7(0.5), 'N');
  assert.equal(degreeToS7(0.7), 'G');
  assert.equal(degreeToS7(0.95), 'X');
  for (const s7 of ['Z', 'S', 'L', 'N', 'G', 'X']) {
    assert.equal(degreeToS7(s7ToDegree(s7)), s7); // 代表值量化回自身
  }
  assert.equal(s7ToDegree('?'), null);
  ok();
}

// 6) D3：compose 携带 degree（opts.degree 优先，否则继承 base；additive）
{
  const base = { id: 1, bfo_type: 'Process', lemma_en: 'run', lemma_zh: '跑', degree: 0.6, place: [{ role: 'C', type: 'Process' }] };
  const arg = { bfo_type: 'Object' };
  const r = composeRoot(base, 'COLLECTIVE', [arg], { degree: 0.9 });
  assert.ok(r.ok);
  assert.equal(r.entry.degree, 0.9);
  const r2 = composeRoot(base, 'COLLECTIVE', [arg]);
  assert.equal(r2.entry.degree, 0.6);
  const r3 = composeRoot({ ...base, degree: undefined }, 'COLLECTIVE', [arg]);
  assert.equal(r3.entry.degree, null);
  ok();
}

// 7) D3：外环 degree 连续刻度渲染往返（encode→render→parse→decode），confidence 不受扰
{
  const enc = encodeOuter({ degree: 0.675, confidence: { lower: 0.6, upper: 0.8 } });
  assert.equal(enc.degree, 0.675);
  assert.equal(enc.degreeTick, 14);
  const svg = renderOuterSpec(enc, 100, 100);
  const parsed = parseOuterSvg(svg);
  assert.equal(parsed.degreeTick, 14);
  const dec = decodeOuter(parsed);
  assert.ok(Math.abs(dec.degree - 0.675) < 1e-9);
  assert.deepEqual(dec.confidence, { lower: 0.6, upper: 0.8 });
  // 无 degree 时不渲染 degree 刻度
  const enc2 = encodeOuter({ confidence: { lower: 0.2, upper: 0.4 } });
  assert.equal(enc2.degree, null);
  assert.equal(decodeOuter(parseOuterSvg(renderOuterSpec(enc2, 100, 100))).degree, null);
  ok();
}

console.log(`通过 ${passed} 项，失败 0 项`);
console.log('D1-DEGREE OK');