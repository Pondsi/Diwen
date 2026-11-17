// round141 WSD 增强层单元测试（无模型调用）：增强数据完整性/去泄漏/addon/decision选项/__none__/校准拒答。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadEnhance, buildEnhanceAddon, buildDecisionPrompt, abstain, ABSTAIN_THRESHOLD, calibrateThreshold } from '../src/mapping/wsd-enhance.js';
import { decisionSelect, clearDecisionCache } from '../src/mapping/decision-provider.js';
import { escalationFlag, buildCritiquePrompt } from '../src/mapping/cloud-enhance.js';
import { loadCandidates } from '../src/mapping/pipeline.js';
const D = new URL('../', import.meta.url);
const cand = loadCandidates();
const ho = JSON.parse(fs.readFileSync(new URL('data/zh-sense-gold-holdout.json', D), 'utf8'));
const hoTexts = new Set(ho.entries.map((e) => e.text));
const enh = loadEnhance();
let passed = 0; const ok = () => passed++;
// 1 增强数据覆盖全部多义面
const poly = cand.entries.filter((e) => e.senses.length >= 2);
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
console.log(JSON.stringify({ passed, total: passed, role: 'WSD 增强层（round141/142/143）', semanticApproval: false }));