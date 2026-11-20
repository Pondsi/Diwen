// round141 WSD 增强层单元测试（无模型调用）：增强数据完整性/去泄漏/addon/decision选项/__none__/校准拒答。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadEnhance, buildEnhanceAddon, buildDecisionPrompt, abstain, ABSTAIN_THRESHOLD, calibrateThreshold } from '../src/mapping/wsd-enhance.js';
import { decisionSelect, clearDecisionCache } from '../src/mapping/decision-provider.js';
import { checkModelCapacity, requiredChoices, modelAllowed, classifyModelError } from '../src/mapping/model-capacity.js';
import { escalationFlag, buildCritiquePrompt } from '../src/mapping/cloud-enhance.js';
import { loadCandidates } from '../src/mapping/pipeline.js';
const D = new URL('../', import.meta.url);
const cand = loadCandidates();
const ho = JSON.parse(fs.readFileSync(new URL('data/zh-sense-gold-holdout.json', D), 'utf8'));
const hoTexts = new Set(ho.entries.map((e) => e.text));
const enh = loadEnhance();
let passed = 0; const ok = () => passed++;
// 1 增强数据覆盖全部多义面（gold 认证范围；round186 verified-bulk 第三层多义面增强待生成，另计 pending，不在此强制）
const goldCand = JSON.parse(fs.readFileSync(new URL('data/zh-sense-candidates.json', D), 'utf8'));
const poly = goldCand.entries.filter((e) => e.senses.length >= 2);
for (const e of poly) assert(enh[e.surface], '缺增强 ' + e.surface);
ok();
// 2 contrastive 覆盖全部 sense_key
for (const e of poly) for (const s of e.senses) assert(enh[e.surface].contrastive[s.sense_key], e.surface + '/' + s.sense_key + ' 缺对比定义');
ok();
// 3 few-shot 无 holdout 泄漏
for (const v of Object.values(enh)) for (const f of v.fewshot || []) assert(!hoTexts.has(f.sentence), '泄漏 ' + f.sentence);
ok();
// 4 addon 含对比定义
const addon = buildEnhanceAddon(['老']);
assert(addon.includes('former=') && addon.includes('老'), 'addon 缺老对比');
ok();
// 5 decision 选项含 __none__ + 全部 sense_key
const senses = cand.entries.find((e) => e.surface === '老').senses;
const { question, choices } = buildDecisionPrompt('老规矩不变。', '老', senses);
assert(question.includes('老'));
assert(choices.some((c) => c.key === '__none__'), '缺 __none__');
for (const s of senses) assert(choices.some((c) => c.key === s.sense_key), '缺选项 ' + s.sense_key);
ok();
// 6 校准拒答
assert.equal(ABSTAIN_THRESHOLD, 60);
assert.equal(abstain('former', 50), '__none__');
assert.equal(abstain('former', 60), 'former');
assert.equal(abstain('__none__', 10), '__none__');
ok();
// 7 decisionSelect 导出为函数
assert.equal(typeof decisionSelect, 'function');
ok();
// 8 C5 分歧升级
assert.equal(escalationFlag(['former', 'former']).requiresReview, false);
assert.equal(escalationFlag(['former', 'old']).disagree, true);
assert.equal(escalationFlag(['former'], 50).lowConf, true);
assert.equal(escalationFlag(['former'], 90).requiresReview, false);
ok();
// 9 C4 批判 prompt
const cp = buildCritiquePrompt('老规矩不变。', '老', 'old', senses);
assert(cp.includes('old') && cp.includes('老') && cp.includes('复核'));
ok();
// 10 按域阈值校准：构造低conf正确映射行，校准应选低阈值
const rows = [
  { gold: 'good', pred: 'good', conf: 50, goldVerbatim: false, predVerbatim: false },
  { gold: 'good', pred: 'good', conf: 55, goldVerbatim: false, predVerbatim: false },
  { gold: null, pred: 'old', conf: 30, goldVerbatim: true, predVerbatim: false },
];
const cal = calibrateThreshold(rows);
assert(cal.threshold <= 50, '校准应选低阈值以保留低conf正确映射, got ' + cal.threshold);
assert(cal.acc >= 2 / 3);
ok();
// 11 缓存清理函数
assert.equal(typeof clearDecisionCache, 'function');
clearDecisionCache();
ok();
// 12 选项容量：requiredChoices = max义项数+1(__none__)
assert.equal(requiredChoices([{ surface: '老' }], cand), 13); // 老6义+__none__
ok();
// 13 未探测模型 → 不禁止（ok:true），仅建议性提示（使用者自判）
const unprobed = checkModelCapacity('unknown-model', 7, {});
assert.equal(unprobed.ok, true);
assert.equal(unprobed.known, false);
assert.match(unprobed.warn, /unprobed-model/);
ok();
// 14 超硬上限 → 不禁止（ok:true），提示预计报错（使用者自行调整）
const overHard = checkModelCapacity('m', 7, { m: { hardMaxChoices: 5 } });
assert.equal(overHard.ok, true);
assert.match(overHard.warn, /exceeds-hard-cap/);
ok();
// 15 硬上限内但超有效上限 → 允许但质量警告
const warnCap = checkModelCapacity('m', 7, { m: { hardMaxChoices: 255, effectiveMaxChoices: 6 } });
assert.equal(warnCap.ok, true);
assert.match(warnCap.warn, /exceeds-effective-cap/);
ok();
// 16 硬+有效均满足 → 无警告；modelAllowed 恒 true（不禁止任何模型）
const okCap = checkModelCapacity('m', 7, { m: { hardMaxChoices: 255, effectiveMaxChoices: 10 } });
assert.equal(okCap.ok, true);
assert.equal(okCap.warn, null);
assert.equal(modelAllowed('m', 7, { m: { hardMaxChoices: 255 } }), true);
assert.equal(modelAllowed('any-unprobed', 999, {}), true);
ok();
// 17 错误反馈分类：选项超上限 → 标明模型能力问题；其他 → model-error
const capErr = classifyModelError({ stderr: 'Error: questions.q1: too many options (256), this model supports at most 255' });
assert.equal(capErr.kind, 'choice-capacity');
assert.equal(capErr.hardMax, 255);
assert.match(capErr.message, /模型/);
assert.equal(classifyModelError(new Error('connection refused')).kind, 'model-error');
ok();
console.log(JSON.stringify({ passed, total: passed, role: 'WSD 增强层 + 选项容量提示/错误反馈（round141-148）', semanticApproval: false }));