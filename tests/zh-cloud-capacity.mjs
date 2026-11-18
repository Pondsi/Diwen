// 云端新特性单元测试（独立新文件，不改 src/data/既有测试）：
//   C14 cascadeSelect 云内级联（小云易例/大云难例升级）+ C3 ensembleSelect 加权投票
//   + 选项容量建议性提示 checkModelCapacity/requiredChoices/modelAllowed/classifyModelError
//   + normalizeKey 拼音/括号归一化（当前未导出，经 selectWithModel 路径间接验证；若导出则直接补测）。
// 零网络手法：
//   1) node:module registerHooks 模块级 mock：拦截 src/mapping/model-adapter.js 的加载，
//      以 `export * from 真实模块?diwen-real` 保留 resolveProvider 等真实实现，
//      仅将 openAICompatibleTransport 替换为受控 mock（显式导出优先于星号导出）。
//   2) globalThis.fetch 守卫：测试期间任何真实 fetch 直接抛错并计数（断言零触发）。
//   3) loadKeys 必需密钥文件：DIWEN_KEYS_FILE 指向 tmp/ 下临时构造的**假密钥**文件（测后清理），
//      DIWEN_CLOUD_BASE 指向假 base。绝不读取/打印真实密钥。
// 语言独立映射硬规则：用例为中文句子，sense_key 仅为仓库既有机械候选键标签，不作英文枢轴。
// 运行：node tests/zh-cloud-capacity.mjs （纯 mock，离线可跑；亦被 run-standalone.mjs 自动发现）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { checkModelCapacity, requiredChoices, modelAllowed, classifyModelError } from '../src/mapping/model-capacity.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ADAPTER_URL = new URL('../src/mapping/model-adapter.js', import.meta.url).href;
const FAKE_BASE = 'http://127.0.0.1:9/v1'; // 假 base（transport 已被 mock，不会真正连接）
const FAKE_KEY = 'sk-diwen-unit-test-fake-000'; // 显式假密钥，仅内存断言用，不打印
const KEY_LABEL = '测试标签';

// ---- 模块级 mock：仅替换 openAICompatibleTransport，其余导出走真实模块 ----
registerHooks({
  load(url, context, nextLoad) {
    if (url === ADAPTER_URL) {
      const source =
        'export * from ' + JSON.stringify(ADAPTER_URL + '?diwen-real') + ';\n' +
        'export async function openAICompatibleTransport(prompt, schema, cfg) {\n' +
        '  const fn = globalThis.__diwenCloudMock;\n' +
        "  if (typeof fn !== 'function') throw new Error('mock transport 未安装：禁止真实网络调用');\n" +
        '  return fn(prompt, schema, cfg);\n' +
        '}\n';
      return { format: 'module', shortCircuit: true, source };
    }
    return nextLoad(url, context);
  },
});

// ---- 假密钥文件 + 环境变量（须在 import cloud-ensemble 之前设置：KEY_PATH 为模块级常量） ----
fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(ROOT, 'tmp', 'zh-cloud-capacity-'));
const keysFile = path.join(tmpDir, 'fake-keys.txt');
fs.writeFileSync(keysFile, KEY_LABEL + ':\n' + FAKE_KEY + '\n' + FAKE_BASE + '\n', 'utf8');
const prevKeysFile = process.env.DIWEN_KEYS_FILE;
const prevBase = process.env.DIWEN_CLOUD_BASE;
process.env.DIWEN_KEYS_FILE = keysFile;
process.env.DIWEN_CLOUD_BASE = FAKE_BASE;

// ---- fetch 守卫：零网络硬保证 ----
const realFetch = globalThis.fetch;
let networkAttempts = 0;
globalThis.fetch = () => { networkAttempts += 1; throw new Error('零网络违规：测试期间禁止真实 fetch'); };

const cloud = await import(new URL('../src/mapping/cloud-ensemble.js', import.meta.url).href);
const { cascadeSelect, ensembleSelect } = cloud;

// ---- 受控 mock transport：按 cfg.model 查答案表，从 prompt 提取本块用例 id ----
const ALL_CALLS = [];
function installMock(answers, { failModels = [] } = {}) {
  const calls = [];
  globalThis.__diwenCloudMock = async (prompt, schema, cfg) => {
    const ids = [...prompt.matchAll(/\[([a-z][a-z0-9_]*)\]/g)].map((m) => m[1]);
    const rec = { model: cfg.model, ids, base: cfg.baseURL, hasKey: cfg.hasKey, apiKey: cfg.apiKey, schema };
    calls.push(rec); ALL_CALLS.push(rec);
    if (failModels.includes(cfg.model)) throw new Error('mock transport 故障注入: ' + cfg.model);
    const table = answers[cfg.model] || {};
    return JSON.stringify({ results: ids.map((id) => ({ id, sense_key: Object.prototype.hasOwnProperty.call(table, id) ? table[id] : null })) });
  };
  return calls;
}

// ---- 合成候选 fixture（中文定义；concept id 为合成值，不指认真实概念表） ----
const CAND = { entries: [
  { surface: '老', senses: [
    { sense_key: 'former', pinyin: 'lǎo', definitionZh: '以前的；旧的', concept: 9001 },
    { sense_key: 'old', pinyin: 'lǎo', definitionZh: '年岁大', concept: 9002 },
    { sense_key: 'always', pinyin: 'lǎo', definitionZh: '总是；一直', verbatim: true },
  ] },
  { surface: '打', senses: [
    { sense_key: 'hit', pinyin: 'dǎ', definitionZh: '击打', concept: 9101 },
    { sense_key: 'play', pinyin: 'dǎ', definitionZh: '进行球类运动', concept: 9102 },
  ] },
] };
const CASES = [
  { id: 'e1', surface: '老', sentence: '老规矩不变。' },
  { id: 'e2', surface: '老', sentence: '他年纪老了。' },
  { id: 'e3', surface: '打', sentence: '他打篮球。' },
  { id: 'h1', surface: '打', sentence: '杯子打碎了。' },
  { id: 'h2', surface: '老', sentence: '老张来了。' },
  { id: 'h3', surface: '老', sentence: '最近老是下雨。' },
];
const SMALL = { key: KEY_LABEL, model: 'small-test' };
const LARGE = { key: KEY_LABEL, model: 'large-test' };
const SMALL_ANS = { e1: 'former', e2: 'old', e3: 'play', h1: null, h2: 'always', h3: 'bogus (x)' };
const LARGE_ANS = { h1: 'hit', h2: null, h3: 'always' };
const W_CASES = [{ id: 'w1', surface: '老', sentence: '老规矩不变。' }];
const SPECS3 = [{ key: KEY_LABEL, model: 'mA' }, { key: KEY_LABEL, model: 'mB' }, { key: KEY_LABEL, model: 'mC' }];

let passed = 0; const ok = () => passed++;

try {
  // ================================================================ C14 cascadeSelect
  // 1 难例升级/易例不升级 + predictions 合并 + escalated/total/models
  const calls1 = installMock({ 'small-test': SMALL_ANS, 'large-test': LARGE_ANS });
  const r1 = await cascadeSelect(CASES, CAND, { small: SMALL, large: LARGE });
  assert.equal(r1.escalated, 3, 'h1(null)/h2(verbatim)/h3(候选外→null) 三难例应升级');
  assert.equal(r1.total, 6);
  assert.deepEqual(r1.models, ['small-test', 'large-test']);
  assert.equal(r1.semanticApproval, false);
  const P1 = r1.predictions;
  assert.deepEqual({ ...P1.e1 }, { conceptId: 9001, verbatim: false, sense_key: 'former' }, '易例保留小模型结果');
  assert.deepEqual({ ...P1.e2 }, { conceptId: 9002, verbatim: false, sense_key: 'old' });
  assert.deepEqual({ ...P1.e3 }, { conceptId: 9102, verbatim: false, sense_key: 'play' });
  assert.equal('escalated' in P1.e1, false, '易例不得带升级标记');
  assert.equal('escalated' in P1.e2, false);
  assert.equal('escalated' in P1.e3, false);
  assert.deepEqual({ ...P1.h1 }, { conceptId: 9101, verbatim: false, sense_key: 'hit', escalated: true }, 'null 难例由大模型改判');
  assert.deepEqual({ ...P1.h2 }, { conceptId: null, verbatim: true, sense_key: null, escalated: true }, '大模型仍拒答→verbatim');
  assert.equal(P1.h3.escalated, true);
  assert.equal(P1.h3.sense_key, 'always', '候选外键归一化为 null 后升级，大模型选 verbatim 义项');
  assert.equal(P1.h3.verbatim, true);
  assert.equal(P1.h3.conceptId ?? null, null);
  ok();

  // 2 调用审计：小模型全量、大模型仅难例；假 base/假 key 注入；批次 schema 形状
  assert.equal(calls1.length, 2);
  assert.equal(calls1[0].model, 'small-test');
  assert.deepEqual(calls1[0].ids, ['e1', 'e2', 'e3', 'h1', 'h2', 'h3'], '小模型跑全部用例');
  assert.equal(calls1[1].model, 'large-test');
  assert.deepEqual(calls1[1].ids, ['h1', 'h2', 'h3'], '大模型只收难例，易例不外送');
  for (const c of calls1) {
    assert.equal(c.base, FAKE_BASE);
    assert.equal(c.hasKey, true);
    assert.equal(c.apiKey, FAKE_KEY, 'key 经 loadKeys 从假密钥文件注入（不打印）');
    assert.equal(c.schema.properties.results.type, 'array');
    assert.deepEqual(c.schema.required, ['results']);
  }
  ok();

  // 3 全易例 → 大模型零调用、escalated=0
  const easyCases = [{ id: 'a1', surface: '老', sentence: '老规矩不变。' }, { id: 'a2', surface: '老', sentence: '他年纪老了。' }];
  const calls3 = installMock({ 'small-test': { a1: 'former', a2: 'old' }, 'large-test': {} });
  const r3 = await cascadeSelect(easyCases, CAND, { small: SMALL, large: LARGE });
  assert.equal(r3.escalated, 0);
  assert.equal(calls3.length, 1, '无难例不得调用大模型');
  assert.equal(r3.predictions.a1.sense_key, 'former');
  assert.equal(r3.predictions.a2.sense_key, 'old');
  ok();

  // 4 分块 20/调用：25 易例 → 小模型 2 次（20+5），大模型 0 次
  const chunkCases = Array.from({ length: 25 }, (_, i) => ({ id: 'x' + String(i).padStart(2, '0'), surface: '老', sentence: '老规矩不变。' }));
  const chunkAns = Object.fromEntries(chunkCases.map((c) => [c.id, 'former']));
  const calls4 = installMock({ 'small-test': chunkAns, 'large-test': {} });
  const r4 = await cascadeSelect(chunkCases, CAND, { small: SMALL, large: LARGE });
  assert.equal(calls4.length, 2);
  assert.deepEqual(calls4.map((c) => c.ids.length), [20, 5], '按 20 例分块');
  assert.deepEqual(calls4[1].ids, ['x20', 'x21', 'x22', 'x23', 'x24']);
  assert.equal(r4.escalated, 0);
  assert.equal(r4.total, 25);
  for (const c of chunkCases) assert.equal(r4.predictions[c.id].sense_key, 'former');
  ok();

  // 5 大模型 transport 故障 → 单模型失败跳过，保留小模型结果（不崩溃、不误标升级）
  const calls5 = installMock({ 'small-test': SMALL_ANS, 'large-test': LARGE_ANS }, { failModels: ['large-test'] });
  const r5 = await cascadeSelect(CASES, CAND, { small: SMALL, large: LARGE });
  assert.equal(r5.escalated, 0, '大模型失败则无升级命中');
  assert.equal(calls5.length, 2, '大模型尝试过但失败');
  assert.equal(r5.predictions.e1.sense_key, 'former', '易例不受影响');
  assert.equal(r5.predictions.h1.verbatim, true, '难例回退小模型 null 判定');
  assert.equal(r5.predictions.h1.sense_key, null);
  assert.equal('escalated' in r5.predictions.h1, false);
  ok();

  // 6 小模型整体故障 → 全部用例视为难例升级大模型
  const calls6 = installMock({ 'small-test': SMALL_ANS, 'large-test': LARGE_ANS }, { failModels: ['small-test'] });
  const r6 = await cascadeSelect(CASES, CAND, { small: SMALL, large: LARGE });
  assert.equal(r6.escalated, 6, '小模型无结果→全量升级');
  assert.deepEqual(calls6[1].ids, ['e1', 'e2', 'e3', 'h1', 'h2', 'h3']);
  assert.equal(r6.predictions.h1.sense_key, 'hit', '大模型结果接管');
  assert.equal(r6.predictions.e1.verbatim, true, '大模型未覆盖的例→null/verbatim');
  assert.equal(r6.predictions.e1.escalated, true);
  ok();

  // 7 严禁 cc key / ultraspeed 模型：零 transport 调用、零投票（经 ensembleSelect specs 验证）
  const calls7 = installMock({ 'ok-model': { w1: 'former' } });
  const r7 = await ensembleSelect(W_CASES, CAND, { specs: [
    { key: 'cc', model: 'cc-model' },
    { key: KEY_LABEL, model: 'ultraspeed-x' },
    { key: KEY_LABEL, model: 'ok-model' },
  ] });
  assert.equal(calls7.length, 1, 'cc/ultraspeed 不得发起调用');
  assert.equal(calls7[0].model, 'ok-model');
  assert.deepEqual(r7.predictions.w1.votes, [null, null, 'former'], '被禁规格 preds 为空→null 票');
  assert.equal(r7.predictions.w1.verbatim, true, '两个被禁规格的 null 票占多数→verbatim（机械多数决）');
  assert.equal(r7.predictions.w1.conceptId, null);
  ok();

  // ================================================================ C3 ensembleSelect 加权投票
  // 8 等权默认：2/3 多数胜出；weights 默认 [1,1,1]；votes 留痕
  installMock({ mA: { w1: 'former' }, mB: { w1: 'old' }, mC: { w1: 'old' } });
  const r8 = await ensembleSelect(W_CASES, CAND, { specs: SPECS3 });
  assert.deepEqual(r8.models, ['mA', 'mB', 'mC']);
  assert.deepEqual(r8.weights, [1, 1, 1], '默认等权');
  assert.deepEqual(r8.predictions.w1.votes, ['former', 'old', 'old']);
  assert.equal(r8.predictions.w1.sense_key, 'old', '等权多数决');
  assert.equal(r8.predictions.w1.conceptId, 9002);
  assert.equal(r8.predictions.w1.verbatim, false);
  assert.equal(r8.semanticApproval, false);
  ok();

  // 9 高权重模型胜出：mA 权重 5 > mB+mC 权重 2
  installMock({ mA: { w1: 'former' }, mB: { w1: 'old' }, mC: { w1: 'old' } });
  const r9 = await ensembleSelect(W_CASES, CAND, { specs: SPECS3, weights: { mA: 5 } });
  assert.deepEqual(r9.weights, [5, 1, 1]);
  assert.equal(r9.predictions.w1.sense_key, 'former', '加权多数决：高权重模型胜出');
  assert.equal(r9.predictions.w1.conceptId, 9001);
  ok();

  // 10 部分赋权：未指定模型默认权重 1；mC=3 → old 共 4 票 > former 1 票
  installMock({ mA: { w1: 'former' }, mB: { w1: 'old' }, mC: { w1: 'old' } });
  const r10 = await ensembleSelect(W_CASES, CAND, { specs: SPECS3, weights: { mC: 3 } });
  assert.deepEqual(r10.weights, [1, 1, 3]);
  assert.equal(r10.predictions.w1.sense_key, 'old');
  ok();

  // 11 多数拒答(null) → verbatim；注：当前实现 Object.entries 键字符串化，null 票胜出时 sense_key 为字符串 'null'（机械行为留痕，非语义批准）
  installMock({ mA: { w1: 'former' }, mB: { w1: null }, mC: { w1: null } });
  const r11 = await ensembleSelect(W_CASES, CAND, { specs: SPECS3 });
  assert.deepEqual(r11.predictions.w1.votes, ['former', null, null]);
  assert.equal(r11.predictions.w1.verbatim, true);
  assert.equal(r11.predictions.w1.conceptId, null);
  assert.equal(r11.predictions.w1.sense_key, 'null', '当前实现的字符串化行为（钉住防回归）');
  ok();

  // 12 等权平票：稳定排序取先序模型（当前实现行为）
  installMock({ mA: { w1: 'former' }, mB: { w1: 'old' } });
  const r12 = await ensembleSelect(W_CASES, CAND, { specs: [SPECS3[0], SPECS3[1]] });
  assert.equal(r12.predictions.w1.sense_key, 'former', '1:1 平票取先序模型');
  ok();

  // ================================================================ normalizeKey 归一化（未导出→经单模型 ensemble 间接验证）
  // 13 拼音/括号剥离：半角括号+空格、全角括号、无空格括号、方括号
  const normCases = [
    { id: 'n1', surface: '老', sentence: '老规矩不变。' },
    { id: 'n2', surface: '老', sentence: '他年纪老了。' },
    { id: 'n3', surface: '老', sentence: '老房子还在。' },
    { id: 'n4', surface: '老', sentence: '他老迟到。' },
  ];
  installMock({ 'norm-m': { n1: 'former (lǎo)', n2: 'old（lǎo）', n3: 'former(lǎo)', n4: 'always [lǎo]' } });
  const r13 = await ensembleSelect(normCases, CAND, { specs: [{ key: KEY_LABEL, model: 'norm-m' }] });
  assert.equal(r13.predictions.n1.sense_key, 'former', '"former (lǎo)"→former');
  assert.equal(r13.predictions.n1.conceptId, 9001);
  assert.equal(r13.predictions.n2.sense_key, 'old', '全角括号剥离');
  assert.equal(r13.predictions.n2.conceptId, 9002);
  assert.equal(r13.predictions.n3.sense_key, 'former', '无空格括号剥离');
  assert.equal(r13.predictions.n4.sense_key, 'always', '方括号剥离');
  assert.equal(r13.predictions.n4.verbatim, true);
  ok();

  // 14 精确匹配原样返回（不经剥离）
  installMock({ 'norm-m': { n1: 'former' } });
  const r14 = await ensembleSelect([normCases[0]], CAND, { specs: [{ key: KEY_LABEL, model: 'norm-m' }] });
  assert.equal(r14.predictions.n1.sense_key, 'former');
  assert.equal(r14.predictions.n1.conceptId, 9001);
  ok();

  // 15 候选外键（含拼音后缀）→ null → verbatim → 级联升级大模型
  const calls15 = installMock({ 'small-test': { u1: 'nonexistent (x)' }, 'large-test': { u1: 'old' } });
  const r15 = await cascadeSelect([{ id: 'u1', surface: '老', sentence: '他年纪老了。' }], CAND, { small: SMALL, large: LARGE });
  assert.equal(r15.escalated, 1, '归一化失败→null→难例升级');
  assert.deepEqual(calls15[1].ids, ['u1']);
  assert.equal(r15.predictions.u1.sense_key, 'old');
  assert.equal(r15.predictions.u1.escalated, true);
  ok();

  // 若将来 normalizeKey 导出，则直接补测（当前为私有函数，上方已间接覆盖）
  if (typeof cloud.normalizeKey === 'function') {
    const senses = CAND.entries[0].senses;
    assert.equal(cloud.normalizeKey('former (lǎo)', senses), 'former');
    assert.equal(cloud.normalizeKey('former', senses), 'former');
    assert.equal(cloud.normalizeKey(null, senses), null);
    assert.equal(cloud.normalizeKey('nonexistent (x)', senses), null);
    ok();
  }

  // ================================================================ 选项容量（建议性提示，不禁止）
  // 16 requiredChoices = max(各 surface 义项数) + 1（__none__）
  assert.equal(requiredChoices([{ surface: '老' }, { surface: '打' }], CAND), 4, '老3义/打2义 → max3+1');
  assert.equal(requiredChoices([{ surface: '打' }], CAND), 3);
  assert.equal(requiredChoices([{ surface: '无候选词' }], CAND), 1, '未知 surface 0 义+1');
  assert.equal(requiredChoices([], CAND), 1, '空用例集仍含 __none__');
  ok();

  // 17 未探测模型 → ok:true（不禁止）+ 建议性 warn unprobed-model
  const unprobed = checkModelCapacity('unknown-model', 4, {});
  assert.equal(unprobed.ok, true);
  assert.equal(unprobed.known, false);
  assert.equal(unprobed.hardMax, null);
  assert.equal(unprobed.effectiveMax, null);
  assert.match(unprobed.warn, /unprobed-model/);
  assert.equal(unprobed.required, 4);
  ok();

  // 18 超硬上限 → ok:true + warn exceeds-hard-cap（预计报错，使用者自判）
  const overHard = checkModelCapacity('m', 4, { m: { hardMaxChoices: 3 } });
  assert.equal(overHard.ok, true);
  assert.equal(overHard.known, true);
  assert.equal(overHard.hardMax, 3);
  assert.match(overHard.warn, /exceeds-hard-cap/);
  ok();

  // 19 硬上限内但超有效判别上限 → ok:true + warn exceeds-effective-cap（质量风险）
  const overEff = checkModelCapacity('m', 4, { m: { hardMaxChoices: 255, effectiveMaxChoices: 3 } });
  assert.equal(overEff.ok, true);
  assert.equal(overEff.effectiveMax, 3);
  assert.match(overEff.warn, /exceeds-effective-cap/);
  ok();

  // 20 边界相等不警告；硬+有效均满足 → warn:null
  const boundary = checkModelCapacity('m', 3, { m: { hardMaxChoices: 3, effectiveMaxChoices: 3 } });
  assert.equal(boundary.warn, null, 'required==上限 不触发警告（仅 > 触发）');
  const within = checkModelCapacity('m', 4, { m: { hardMaxChoices: 255, effectiveMaxChoices: 10 } });
  assert.equal(within.ok, true);
  assert.equal(within.warn, null);
  ok();

  // 21 modelAllowed 恒 true（不禁止任何模型，选用由使用者决定）
  assert.equal(modelAllowed('m', 999, { m: { hardMaxChoices: 3 } }), true, '超硬上限也不禁止');
  assert.equal(modelAllowed('any-unprobed', 999, {}), true);
  ok();

  // 22 classifyModelError：选项超上限 → choice-capacity + hardMax（任务示例：无空格括号变体）
  const capErr = classifyModelError({ stderr: 'Error: questions.q1: too many options(256), this model supports at most 255' });
  assert.equal(capErr.kind, 'choice-capacity');
  assert.equal(capErr.hardMax, 255);
  assert.match(capErr.message, /模型/, '归因为模型能力问题而非迪文逻辑');
  ok();

  // 23 变体：带空格括号（Error 对象）/ 仅 "at most N" 片段
  const capErr2 = classifyModelError(new Error('too many options (256), this model supports at most 255'));
  assert.equal(capErr2.kind, 'choice-capacity');
  assert.equal(capErr2.hardMax, 255);
  const capErr3 = classifyModelError('provider replied: at most 128');
  assert.equal(capErr3.kind, 'choice-capacity');
  assert.equal(capErr3.hardMax, 128);
  ok();

  // 24 其他错误 → model-error（hardMax:null）；空错误亦不崩溃
  const other = classifyModelError(new Error('connection refused'));
  assert.equal(other.kind, 'model-error');
  assert.equal(other.hardMax, null);
  assert.match(other.message, /connection refused/);
  assert.equal(classifyModelError({ stderr: 'HTTP 500' }).kind, 'model-error');
  assert.equal(classifyModelError(null).kind, 'model-error');
  ok();

  // ================================================================ 零网络审计
  // 25 fetch 守卫零触发；全部 transport 调用均走假 base/假 key（绝无真实端点/真实密钥）
  assert.equal(networkAttempts, 0, '测试期间不得发生任何真实 fetch');
  assert.ok(ALL_CALLS.length >= 10, 'mock transport 确实被调用');
  for (const c of ALL_CALLS) {
    assert.equal(c.base, FAKE_BASE, '不得调用真实云端 base');
    assert.equal(c.apiKey, FAKE_KEY, '不得注入真实密钥');
  }
  ok();

  console.log(JSON.stringify({ passed, total: passed, role: 'C14云内级联 + C3加权投票 + 选项容量提示/错误反馈 + normalizeKey归一化（mock transport 零网络）', semanticApproval: false }));
} finally {
  // 清理：临时假密钥文件、环境变量、fetch 守卫、mock 挂点（不触碰真实密钥/共享文件）
  globalThis.__diwenCloudMock = undefined;
  globalThis.fetch = realFetch;
  if (prevKeysFile === undefined) delete process.env.DIWEN_KEYS_FILE; else process.env.DIWEN_KEYS_FILE = prevKeysFile;
  if (prevBase === undefined) delete process.env.DIWEN_CLOUD_BASE; else process.env.DIWEN_CLOUD_BASE = prevBase;
  fs.rmSync(tmpDir, { recursive: true, force: true });
}