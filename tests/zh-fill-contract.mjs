// 模型填空 §5 契约机械规范层测试（src/mapping/fill-contract.js）。
// 验证：契约包装自洽、root 身份互验防编造、槽位值域、候选集即合法值域、三态一致性、coverage 同算法。
// 机械规范通过 ≠ 语义批准；semanticApproval=false。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mapText } from '../src/mapping/index.js';
import { loadLexicon } from '../src/lexicon/index.js';
import { validateFillContract, wrapAsFillContract, validateCandidateChoice, rootIndex } from '../src/mapping/fill-contract.js';

const lex = loadLexicon();
const idx = rootIndex(lex);

// 阶段1：机械 mapText 结果包 §5 契约，必须自洽通过
const src = '他打开了门';
const mt = mapText(src, lex);
const doc = wrapAsFillContract(mt, src);
const v = validateFillContract(doc, idx);
assert(v.valid, '机械包装契约须自洽:\n' + v.errors.join('\n'));
assert.equal(v.semanticApproval, false);
assert.equal(doc.lang[0], 'zh');
assert(doc.words.length > 0);
assert.equal(doc.coverage.ratio, doc.coverage.contentChars === 0 ? 0 : doc.coverage.matchedChars / doc.coverage.contentChars);
// 每个 word 的 root 身份互验
for (const w of doc.words) { const real = idx.byId.get(w.root.id); assert.equal(real.s3a, w.root.s3a); assert.equal(real.s3b, w.root.s3b); }

// 候选集即合法值域（用真实候选索引层 面 的义项集）
const cand = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const mianSenses = cand.entries.find((e) => e.surface === '面').senses;
assert(validateCandidateChoice(mianSenses, 958).ok); // face 在候选内
assert(validateCandidateChoice(mianSenses, null).ok); // verbatim 通道在候选内
assert.equal(validateCandidateChoice(mianSenses, 999).ok, false); // 不在候选内（禁就近吞并）
assert.equal(validateCandidateChoice(mianSenses, 181).ok, false); // 好good 不在面的候选内
assert.equal(validateCandidateChoice([], 958).ok, false); // 空候选集

// 反例：root 编造（id 与坐标不互验）
const fab = structuredClone(doc);
fab.words[0].root.s3a = (fab.words[0].root.s3a + 1) % 128;
assert.equal(validateFillContract(fab, idx).valid, false);
const fabId = structuredClone(doc);
fabId.words[0].root.id = 999999;
assert.equal(validateFillContract(fabId, idx).valid, false);

// 反例：槽位越域 / 非法槽位
const badSlot = structuredClone(doc);
badSlot.words[0].slots.S4 = 'NOT_A_VALUE';
assert.equal(validateFillContract(badSlot, idx).valid, false);
const badSlotKey = structuredClone(doc);
badSlotKey.words[0].slots.S9 = 1;
assert.equal(validateFillContract(badSlotKey, idx).valid, false);

// 反例：三态一致性
const okWithUncov = structuredClone(doc);
okWithUncov.status = 'ok';
okWithUncov.uncovered = [{ surface: '礼貌地', span: [0, 3], reason: '无对应情态概念' }];
assert.equal(validateFillContract(okWithUncov, idx).valid, false);
const unrepWithWords = structuredClone(doc);
unrepWithWords.status = 'unrepresentable';
assert.equal(validateFillContract(unrepWithWords, idx).valid, false);

// 反例：coverage ratio 不一致
const badCov = structuredClone(doc);
badCov.coverage.ratio = 0.999;
assert.equal(validateFillContract(badCov, idx).valid, false);

// 反例：span 非法 / uncovered 缺 reason
const badSpan = structuredClone(doc);
badSpan.words[0].span = [3, 1];
assert.equal(validateFillContract(badSpan, idx).valid, false);
const badUncov = structuredClone(doc);
badUncov.status = 'partial';
badUncov.uncovered = [{ surface: 'x', span: [0, 1] }];
assert.equal(validateFillContract(badUncov, idx).valid, false);

// 候选约束接入契约校验：word.surface=面 但选了不在面候选内的概念 → 拒
const candidates = new Map([['面', mianSenses]]);
const constrained = wrapAsFillContract(mapText('一碗面', lex), '一碗面');
// 强制把某个 word 改成 surface=面 但 root=好181（不在面候选）
const cw = structuredClone(constrained);
if (cw.words.length) { cw.words[0].surface = '面'; cw.words[0].root = { id: 181, s3a: 3, s3b: 8, lemma_zh: '好', field: 'evaluation' }; cw.words[0].span = [0, 1]; }
assert.equal(validateFillContract(cw, { ...idx, candidates }).valid, false);

for (const input of [null, {}, { status: 'ok' }]) assert.equal(validateFillContract(input, idx).valid, false);

// 槽位分工前置量化：place 全覆盖、role 分布自洽、S4/S5/S7 机械默认现状
const { measureSlotCoverage } = await import('../scripts/qa/slot-coverage.mjs');
const sc = measureSlotCoverage(lex);
assert.equal(sc.totalRoots, lex.roots.length);
assert(sc.placeCoverage > 0 && sc.placeCoverage <= 1);
assert.equal(sc.withExplicitPlace, lex.roots.filter((r) => Array.isArray(r.place) && r.place.length).length);
const roleSum = Object.values(sc.roleDistribution).reduce((a, b) => a + b, 0);
assert(roleSum >= sc.totalRoots); // 多 place 词根 role 计数可大于词根数
assert.deepEqual(sc.mechanicalSlotDefaults, { S4: 'INF', S5: 'LG', S7: 'N' });
assert(sc.s4Domain.length === 6 && sc.s7Domain.length === 7);

console.log('模型填空§5契约门禁：机械包装自洽 + root互验防编造 + 槽位值域 + 候选约束 + 三态一致 + coverage同算法 + 槽位量化 + 空输入；无语义批准');