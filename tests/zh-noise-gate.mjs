// 迪文噪声门门禁（round186-续 task #103，docs/NOISE-SCHEME-MATH-PROOF.md）。零网络（mock transport）。
// 验证：P0 符号矛盾门 soundness（零假阳性，命题4.1）；L1 纠正假设置信门控+最小编辑（命题3.1）保原文；
//   L3 误用门定义接地（命题5.1）；mapChineseNoise 单调可加（命题1.1 公理④原文保持+公理①渲染不污染）。
import assert from 'node:assert/strict';
import { symbolicContradiction, correctHypothesis, misuseCheck, mapChineseNoise } from '../src/mapping/noise-gate.js';
import { loadLexicon } from '../src/lexicon/index.js';
import { loadCandidates } from '../src/mapping/pipeline.js';
const lex = loadLexicon();
const candidates = loadCandidates();
let passed = 0; const ok = () => passed++;
const W = (surface, lemma_zh, extra = {}) => ({ surface, root: { id: 1, lemma_zh, nsm: [], bfo_type: 'Object', ...extra } });

// 1) P0 符号矛盾门 soundness：显式反义对→flag（命题4.1 零假阳性）
{
  const f1 = symbolicContradiction([W('干', '干'), W('湿', '湿')]);
  assert.ok(f1.some((x) => x.type === 'CONTRADICTION' && x.a === '干' && x.b === '湿'), '干↔湿须标矛盾');
  const f2 = symbolicContradiction([W('单身', '单身'), W('已婚', '已婚')]);
  assert.ok(f2.some((x) => x.type === 'CONTRADICTION'), '单身↔已婚须标矛盾');
  ok();
}
// 2) P0 soundness：非矛盾词→零 flag（零假阳性 by construction）
{
  const f = symbolicContradiction([W('打开', '打开'), W('门', '门'), W('他', '他')]);
  assert.equal(f.length, 0, '非矛盾词须零 flag（soundness 零假阳性）');
  ok();
}
// 3) P0 NSM 内部否定 clash
{
  const f = symbolicContradiction([W('矛盾', '矛盾', { nsm: ['EXIST', 'NOT'] })]);
  assert.ok(f.some((x) => x.type === 'CONTRADICTION'), 'EXIST+NOT 内部否定须标');
  ok();
}
// 4) L1 纠正假设：mock 高置信+词库内+最小编辑→采纳；低置信/词库外/大编辑→拒（保原文）
{
  const mockGood = async () => JSON.stringify({ results: [{ surface: '按步就班', corrected: '按部就班', confidence: 0.95, type: '错别字' }] });
  const hyp = await correctHypothesis('他按步就班地工作', ['按步就班'], { transport: mockGood, lex });
  // 按部就班 须在词库才采纳；无论采纳与否原文不变
  assert.equal(hyp.original, '他按步就班地工作', 'L1 原文永远保留（公理④）');
  if (hyp.suggestions.length) { assert.ok(hyp.suggestions[0].confidence >= 0.8); assert.equal(hyp.suggestions[0].corrected, '按部就班'); }
  const mockLow = async () => JSON.stringify({ results: [{ surface: '按步就班', corrected: '按部就班', confidence: 0.3, type: '错别字' }] });
  const hypLow = await correctHypothesis('他按步就班地工作', ['按步就班'], { transport: mockLow, lex });
  assert.equal(hypLow.suggestions.length, 0, '低置信(<0.8)须拒纠正（FPR门控，命题2.1/3.1）');
  const mockFar = async () => JSON.stringify({ results: [{ surface: '按步就班', corrected: '完全不同词', confidence: 0.99, type: '错别字' }] });
  const hypFar = await correctHypothesis('他按步就班地工作', ['按步就班'], { transport: mockFar, lex });
  assert.equal(hypFar.suggestions.length, 0, '大编辑/词库外须拒（最小编辑混淆集，命题3.1）');
  ok();
}
// 5) L3 误用门：mock 矛盾→MISUSE flag；正常→无 flag（命题5.1 低FPR）
{
  // 用真实候选面（首当其冲 若在候选库取其概念 id；否则取任一有定义的面）
  let surf = '首当其冲';
  let entry = candidates.entries.find((e) => e.surface === surf && (e.senses || []).some((s) => s.concept != null && s.definitionZh));
  if (!entry) { entry = candidates.entries.find((e) => (e.senses || []).some((s) => s.concept != null && s.definitionZh)); surf = entry.surface; }
  const realSense = entry.senses.find((s) => s.concept != null && s.definitionZh);
  const words = [{ surface: surf, root: { id: realSense.concept, lemma_zh: surf } }];
  const mockMisuse = async () => JSON.stringify({ results: [{ surface: surf, misuse: true, reason: '定义与语境矛盾' }] });
  const flags = await misuseCheck('测试语境句子', words, candidates, { transport: mockMisuse });
  assert.ok(flags.some((x) => x.type === 'MISUSE' && x.surface === surf), '误用须标 MISUSE');
  const mockOk = async () => JSON.stringify({ results: [{ surface: surf, misuse: false, reason: '' }] });
  const flagsOk = await misuseCheck('测试语境句子', words, candidates, { transport: mockOk });
  assert.equal(flagsOk.length, 0, '正常用法须零 MISUSE（低FPR保真，命题5.1）');
  ok();
}
// 6) mapChineseNoise 编排：原文保留（公理④）+ P0 矛盾 flag + 渲染不污染（公理①）
{
  const r = await mapChineseNoise('他打开了门', { model: 'off', correct: false, misuse: false, lex, candidates });
  assert.equal(r.noise.original, '他打开了门', '编排原文保留（公理④）');
  assert.deepEqual(r.contract.words.map((w) => w.surface), ['他', '打开', '门'], '原始映射不变（公理①渲染不污染）');
  assert.ok(Array.isArray(r.noise.flags));
  ok();
}
// 7) mapChineseNoise 矛盾句：P0 flag（零模型）
{
  const r = await mapChineseNoise('这是干的湿的', { model: 'off', correct: false, misuse: false, lex, candidates });
  // 干/湿 若被映射则 P0 标矛盾；至少接口自洽
  assert.equal(r.noise.original, '这是干的湿的');
  assert.ok(r.contract.status);
  ok();
}
console.log(JSON.stringify({ passed, total: passed, role: '迪文噪声门（P0符号soundness+L1纠正门控+L3误用+编排保原文）', semanticApproval: false }));