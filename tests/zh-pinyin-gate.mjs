import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLexicon } from '../src/lexicon/index.js';
import { validatePinyin, isValidPinyin } from '../src/validate/pinyin-guard.js';
import { validateSenseCandidates } from '../scripts/qa/validate-zh-sense-candidates.mjs';

// 决策4（第113轮）pinyin 硬门禁验收：
//  (1) roots R6「同形多义 sense_key 组内唯一」由 warning 升 error（防复发）；
//  (2) 候选层 pinyin 格式硬门禁（ISO7098：小写+声调符号/ü，禁数字/大写/v，音节空格分隔）。
// 机械结构门禁，不冒充语义批准；semanticApproval 不适用（结构校验）。
let passed = 0;
const lex = loadLexicon();
const rootIds = new Set(lex.roots.map((r) => r.id));
const PY = { pinyin_source: 'manual_verified' };
const E = (id, zh, sk, py) => ({ id, lemma_zh: zh, lemma_en: 'x' + id, sense_key: sk, pinyin: py, ...PY });

// 1) 真实 roots：lemma_zh 全唯一 → R6 零触发，整体 ok（升硬不破坏现状）
const real = validatePinyin(lex.roots);
assert.equal(real.ok, true, '真实 roots pinyin 校验应 ok：' + JSON.stringify(real.errors.slice(0, 3)));
assert.equal(real.errors.filter((e) => e.rule === 'R6').length, 0, 'roots 不应有 R6 错误');
passed++;

// 2) 合成同形组 sense_key 重复 → R6 进 errors（硬），ok=false
const dup = validatePinyin([E(1, '测', 'a', ['cè']), E(2, '测', 'a', ['cè'])]);
assert.equal(dup.ok, false, 'sense_key 重复应被硬拦');
assert.ok(dup.errors.some((e) => e.rule === 'R6'), 'R6 须在 errors');
assert.ok(dup.warnings.every((w) => w.rule !== 'R6'), 'R6 不得再降级为 warning');
passed++;

// 3) 合成同形组 sense_key 缺失（且无 lemma_en 兜底）→ R6 硬拦
const M = (id, zh, py) => ({ id, lemma_zh: zh, pinyin: py, ...PY });
const missing = validatePinyin([M(1, '测', ['cè']), M(2, '测', ['cè'])]);
assert.equal(missing.ok, false, 'sense_key 缺失应被硬拦');
assert.ok(missing.errors.some((e) => e.rule === 'R6'), '缺失 sense_key 须 R6 error');
passed++;

// 4) 控制：合法多义（sense_key 互异）→ 无 R6（R2 同音异义在 warn 档仍为 warning，不误升）
const legit = validatePinyin([E(1, '测', 'a', ['cè']), E(2, '测', 'b', ['cè'])]);
assert.equal(legit.errors.filter((e) => e.rule === 'R6').length, 0, '合法多义不应触发 R6');
passed++;

// 5) isValidPinyin 字符集口径（ISO7098 §6/§7）
assert.equal(isValidPinyin('miàn'), true);
assert.equal(isValidPinyin('lü'), true);
assert.equal(isValidPinyin('zhong4'), false); // 数字声调
assert.equal(isValidPinyin('Zhong'), false);  // 大写
assert.equal(isValidPinyin('lv'), false);     // v 代 ü
assert.equal(isValidPinyin(''), false);
passed++;

// 6) 候选层 pinyin 格式硬门禁：合法单/多音节通过，非法格式被拒
const base = { format: 'diwen-zh-sense-candidates/1', sourceLanguage: 'zh', independentGold: false, entries: [{ surface: '面', senses: [{ sense_key: 'face', concept: 1, definitionZh: '脸，头的前部', example: '面带微笑。', source: '《现代汉语词典》第7版', verbatim: false }] }] };
const withPy = (p) => { const x = structuredClone(base); x.entries[0].senses[0].pinyin = p; return validateSenseCandidates(x, { rootIds }); };
assert.equal(withPy('miàn').valid, true, '单音节合法');
assert.equal(withPy('quán miàn').valid, true, '多音节空格分隔合法');
assert.equal(withPy('zhong4').valid, false, '数字声调须拒');
assert.equal(withPy('Zhong').valid, false, '大写须拒');
assert.equal(withPy('lv').valid, false, 'v 代 ü 须拒');
passed++;

// 7) 真实候选库 144 义项 pinyin 全部合规（格式硬门禁不破坏现状）
const cand = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const vc = validateSenseCandidates(cand, { rootIds });
assert.equal(vc.valid, true, '真实候选库应通过格式门禁：' + JSON.stringify(vc.errors.slice(0, 5)));
passed++;

console.log(JSON.stringify({ passed, total: passed, role: '决策4 pinyin 硬门禁（R6 升 error + 候选层 ISO7098 格式），结构校验非语义批准', semanticApproval: false }));