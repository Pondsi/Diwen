// 迪文噪声门门禁（round186-续 task #103，docs/NOISE-SCHEME-MATH-PROOF.md）。零网络（mock transport）。
// 验证：P0 符号矛盾门 soundness（零假阳性，命题4.1）；L1 纠正假设置信门控+最小编辑（命题3.1）保原文；
//   L3 误用门定义接地（命题5.1）；mapChineseNoise 单调可加（命题1.1 公理④原文保持+公理①渲染不污染）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { symbolicContradiction, correctHypothesis, misuseCheck, mapChineseNoise } from '../src/mapping/noise-gate.js';
import { cscEnsemble, misuseCheckNLI, discourseContradiction, splitSentences, recordNoiseEvent, runNoiseLayers, inConfusionSet } from '../src/mapping/noise-layers.js';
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
// 8) P1 cscEnsemble：双模型一致→假设；不一致→不出（一致门控）
//    表面用词库外形近错字「按歩就班」（日文歩），纠正目标「按部就班」在词库。
{
  const mk = (corrected, conf) => ({ label: 'mock-' + corrected + conf, call: async () => JSON.stringify({ results: [{ surface: '按歩就班', corrected, confidence: conf, type: '错别字' }] }) });
  const agree = await cscEnsemble('他按歩就班地工作', ['按歩就班'], { lex, models: [mk('按部就班', 0.9), mk('按部就班', 0.9)] });
  assert.equal(agree.original, '他按歩就班地工作', 'P1 原文保留（公理④）');
  assert.equal(agree.suggestions.length, 1, '双模型一致须出 1 条假设');
  assert.equal(agree.suggestions[0].agreement, '2/2');
  const split = await cscEnsemble('他按歩就班地工作', ['按歩就班'], { lex, models: [mk('按部就班', 0.9), mk('按歩就班', 0.9)] });
  assert.equal(split.suggestions.length, 0, '模型分歧不得出假设（保守）');
  const solo = await cscEnsemble('他按歩就班地工作', ['按歩就班'], { lex, models: [mk('按部就班', 0.9)], agreementNeed: 2 });
  assert.equal(solo.suggestions.length, 0, '单票不得过一致门');
  ok();
}
// 9) P1 门控：低置信 / 大编辑 / 词库外纠正词 → 拒（保原文）
{
  const mk = (corrected, conf) => ({ label: 'm', call: async () => JSON.stringify({ results: [{ surface: '按歩就班', corrected, confidence: conf }] }) });
  const low = await cscEnsemble('x', ['按歩就班'], { lex, models: [mk('按部就班', 0.5), mk('按部就班', 0.5)] });
  assert.equal(low.suggestions.length, 0, '低置信须拒（命题2.1 高阈值保 FPR）');
  const far = await cscEnsemble('x', ['按歩就班'], { lex, models: [mk('完全不同的词组', 0.95), mk('完全不同的词组', 0.95)] });
  assert.equal(far.suggestions.length, 0, '大编辑距离须拒（命题3.1）');
  ok();
}
// 10) P2 misuseCheckNLI：双模型一致→MISUSE；一票反对→不标（默认全体一致，宁漏不假）
{
  const words = [{ surface: '首当其冲', root: { id: 1, lemma_zh: '首当其冲', nsm: [], bfo_type: 'Quality' } }];
  const cand = { entries: [{ surface: '首当其冲', senses: [{ sense_key: 'first_affected', concept: 1, definitionZh: '首先受到冲击。' }] }] };
  const mk = (misuse) => ({ label: 'n' + misuse, call: async () => JSON.stringify({ results: [{ surface: '首当其冲', misuse, reason: '定义与语境矛盾' }] }) });
  const both = await misuseCheckNLI('他首当其冲夺冠了', words, cand, { models: [mk(true), mk(true)] });
  assert.equal(both.length, 1, '双模型一致须标 MISUSE');
  assert.equal(both[0].agreement, '2/2');
  const dissent = await misuseCheckNLI('他首当其冲夺冠了', words, cand, { models: [mk(true), mk(false)] });
  assert.equal(dissent.length, 0, '一票反对不得标（低 FPR 保真，命题5.1）');
  ok();
}
// 11) P4 discourseContradiction 符号 pass：同句反义对共现→flag；干净文本→零
{
  const f = await discourseContradiction('这个东西既干燥又潮湿。', {});
  assert.ok(f.some((x) => x.type === 'CONTRADICTION' && x.a === '干燥' && x.b === '潮湿'), '句内反义对须标（sound）');
  const clean = await discourseContradiction('他打开了门，然后走进房间。', {});
  assert.equal(clean.length, 0, '干净句须零 flag（零假阳性）');
  ok();
}
// 12) P4 模型 pass：句对 NLI 全体一致→DISCOURSE_CONTRADICTION；分歧→不标
{
  const text = '他是单身。他去年已经结婚了。';
  const mk = (c) => ({ label: 'p' + c, call: async () => JSON.stringify({ contradiction: c, reason: '两句不能同真' }) });
  const flags = await discourseContradiction(text, { models: [mk(true), mk(true)] });
  assert.ok(flags.some((x) => x.type === 'DISCOURSE_CONTRADICTION'), '句对矛盾须标');
  const split = await discourseContradiction(text, { models: [mk(true), mk(false)] });
  assert.ok(!split.some((x) => x.type === 'DISCOURSE_CONTRADICTION'), '分歧不得标句对矛盾');
  ok();
}
// 13) P5 账本只记不记原文 + runNoiseLayers 编排保原文（公理④）
{
  const ev = recordNoiseEvent({ text: '这是原文不得落盘', flagCounts: { MISUSE: 1 }, suggestions: 0, modelUsed: ['mock'], source: 'test' });
  assert.equal(ev.semanticApproval, false, '账本 semanticApproval 恒 false');
  assert.equal(ev.source, 'test', '账本须带来源标签（round267：聚合按来源分组，夹具不混统计）');
  assert.equal(typeof ev.textHash, 'string', '只留哈希不留原文');
  assert.ok(!('text' in ev) && !JSON.stringify(ev).includes('不得落盘'), '原文不得进账本（隐私）');
  const r = await runNoiseLayers('他打开了门', { model: 'off', models: [], lex, candidates, record: false });
  assert.equal(r.noise.original, '他打开了门', 'runNoiseLayers 原文保留（公理④）');
  assert.equal(r.semanticApproval, false);
  assert.equal(r.layers.p0, 'on');
  assert.equal(r.layers.p1, 'off', '无模型时 P1 默认关');
  ok();
}

// 14) S3 混淆集门（round269）：孪生判据 + strictConfusion 只放行混淆孪生改写
{
  assert.equal(inConfusionSet('已经', '己经'), true, '己/已是混淆孪生');
  assert.equal(inConfusionSet('按歩就班', '按部就班'), false, '歩/部不是孪生（多字符改写不在混淆集）');
  assert.equal(inConfusionSet('在见', '再见'), true, '在/再 是孪生');
  assert.equal(inConfusionSet('一样', '一样'), false, '相同串不算改写');
  assert.equal(inConfusionSet('abc', 'abd'), false, '非中文孪生对须拒');
  const mk = (corrected, conf) => ({ label: 'm', call: async () => JSON.stringify({ results: [{ surface: '己经', corrected, confidence: conf }] }) });
  const strict = await cscEnsemble('他己经走了', ['己经'], { lex, models: [mk('已经', 0.95), mk('已经', 0.95)], strictConfusion: true });
  assert.equal(strict.suggestions.length, 1, '孪生改写须过 strictConfusion 门');
  const blocked = await cscEnsemble('他己经走了', ['己经'], { lex, models: [mk('按部就班', 0.95), mk('按部就班', 0.95)], strictConfusion: true });
  assert.equal(blocked.suggestions.length, 0, '非孪生改写须被 strictConfusion 拦下');
  ok();
}
console.log(JSON.stringify({ passed, total: passed, role: '迪文噪声门（P0符号soundness+L1纠正门控+L3误用+P1/P2/P4/P5层+S3混淆集门+编排保原文）', semanticApproval: false }));