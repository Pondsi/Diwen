import assert from 'node:assert/strict';
import { loadLexicon } from '../src/lexicon/index.js';
import { mergeSenseLibrary, validateSenseSentences } from '../scripts/qa/expand-sense-library.mjs';

// 义项库扩充合并工具契约门禁（机械，合成夹具，不触碰真实 data/）。
// 验证：合并不变量、重复 surface 拒绝、候选/句集合同联动、每义项≥2句、覆盖全义项。
let passed = 0;
const ok = () => { passed += 1; };
const lex = loadLexicon();
const rootIds = new Set(lex.roots.map((r) => r.id));
assert(rootIds.has(958) && rootIds.has(181) && rootIds.has(359));

const sense = (sk, concept, verbatim) => ({
  sense_key: sk, pinyin: 'x', concept, definitionZh: '中文释义' + sk, example: '中文例句' + sk,
  source: 'https://www.zdic.net/hans/甲', verbatim, ...(verbatim ? { verbatimNote: '无概念' } : {}),
});
const baseCand = {
  format: 'diwen-zh-sense-candidates/1', sourceLanguage: 'zh', independentGold: false,
  entries: [{ surface: '甲', senses: [sense('first', 958, false), sense('second', null, true)] }],
};
const sent = (surface, sk, sentence, start, concept, verbatim) => ({ surface, sense_key: sk, sentence, start, end: start + surface.length, concept, verbatim });
const baseSent = {
  format: 'diwen-zh-sense-sentences/1', sourceLanguage: 'zh', independentGold: false, semanticApproval: false,
  sentences: [
    sent('甲', 'first', '甲来了。', 0, 958, false),
    sent('甲', 'first', '这是甲。', 2, 958, false),
    sent('甲', 'second', '甲乙丙。', 0, null, true),
    sent('甲', 'second', '乙甲丁。', 1, null, true),
  ],
};
const patchEntry = { surface: '乙', senses: [sense('alpha', 181, false), sense('beta', 359, false)] };
const patchSents = [
  sent('乙', 'alpha', '乙很好。', 0, 181, false),
  sent('乙', 'alpha', '这是乙。', 2, 181, false),
  sent('乙', 'beta', '乙吃面。', 0, 359, false),
  sent('乙', 'beta', '面乙香。', 1, 359, false),
];
const goodPatch = { entries: [patchEntry], sentences: patchSents };
const M = (patch) => mergeSenseLibrary(patch, { lex, candidates: structuredClone(baseCand), sentences: structuredClone(baseSent) });

// 1) 合法合并：计数增加、结构通过
{
  const r = M(goodPatch);
  assert.equal(r.valid, true, JSON.stringify(r.errors));
  assert.equal(r.counts.surfaces, 2);
  assert.equal(r.counts.senses, 4);
  assert.equal(r.counts.sentences, 8);
  ok();
}

// 2) 重复 surface 拒绝（不得覆盖现有）
{
  const dup = { entries: [{ surface: '甲', senses: [sense('x', 958, false)] }], sentences: [] };
  const r = M(dup);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('已存在')));
  ok();
}

// 3) 候选合同联动：verbatim:true 挂 concept 被拒
{
  const bad = structuredClone(goodPatch);
  bad.entries[0].senses[0] = sense('alpha', 181, true); // verbatim:true 却挂 concept
  const r = M(bad);
  assert.equal(r.valid, false);
  ok();
}

// 4) 句集合同：surface 出现两次被拒
{
  const bad = structuredClone(goodPatch);
  bad.sentences[0] = sent('乙', 'alpha', '乙乙好。', 0, 181, false);
  const r = M(bad);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('恰好出现一次')));
  ok();
}

// 5) 句集合同：span 不自洽被拒
{
  const bad = structuredClone(goodPatch);
  bad.sentences[0] = { ...bad.sentences[0], start: 1, end: 2 }; // '乙很好。' slice(1,2)='很'≠'乙'
  const r = M(bad);
  assert.equal(r.valid, false);
  ok();
}

// 6) 每义项≥2句：只给1句被拒
{
  const bad = structuredClone(goodPatch);
  bad.sentences = bad.sentences.slice(0, 3); // beta 只剩1句
  const r = M(bad);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('≥2句')));
  ok();
}

// 7) gold concept 与候选不一致被拒
{
  const bad = structuredClone(goodPatch);
  bad.sentences[0] = sent('乙', 'alpha', '乙很好。', 0, 359, false); // 候选 alpha=181
  const r = M(bad);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('concept须与候选一致')));
  ok();
}

// 8) 覆盖全义项：新增义项无句被拒
{
  const bad = { entries: [patchEntry], sentences: patchSents.slice(0, 2) }; // 只覆盖 alpha
  const r = M(bad);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('覆盖候选索引全部义项') || e.includes('≥2句')));
  ok();
}

// 9) validateSenseSentences 独立：空句集对非空候选 → 覆盖失败
{
  const v = validateSenseSentences({ ...baseSent, sentences: [] }, baseCand);
  assert.equal(v.valid, false);
  const okV = validateSenseSentences(baseSent, baseCand);
  assert.equal(okV.valid, true, JSON.stringify(okV.errors));
  ok();
}

// 10) 防复发（第112轮审查缺陷①）：浮点 span 即使 slice 截断后恰好命中 surface，也须被拒（与 gold spanOk 同口径）
{
  const bad = structuredClone(goodPatch);
  bad.sentences[0] = { surface: '乙', sense_key: 'alpha', sentence: '乙很好。', start: 0.5, end: 1.5, concept: 181, verbatim: false };
  const r = M(bad);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('span须为整数且位于句内')), JSON.stringify(r.errors));
  ok();
}

// 11) 防复发（缺陷①）：span 越界（end>句长 / start<0）被拒
{
  const bad = structuredClone(goodPatch);
  bad.sentences[0] = { ...bad.sentences[0], start: 0, end: 99 };
  assert.equal(M(bad).valid, false);
  const bad2 = structuredClone(goodPatch);
  bad2.sentences[0] = { ...bad2.sentences[0], start: -1, end: 0 };
  assert.equal(M(bad2).valid, false);
  ok();
}

// 12) 防复发（缺陷②）：patch entry 缺 senses → 返回 {valid:false} 而非抛 TypeError
{
  let r;
  assert.doesNotThrow(() => { r = M({ entries: [{ surface: '丙' }], sentences: [] }); });
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes('senses必须非空数组')), JSON.stringify(r.errors));
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '义项库扩充合并工具契约', semanticApproval: false }));