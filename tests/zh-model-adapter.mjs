import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLexicon } from '../src/lexicon/index.js';
import { buildSenseGoldDraft } from '../scripts/qa/build-sense-gold.mjs';
import {
  buildSenseSchema, PROVIDER_PRESETS, resolveProvider, deterministicSelect,
  isBlankContent, selectSenses, evaluateAdapter,
} from '../src/mapping/model-adapter.js';
import { candidateIndex } from '../src/mapping/sense-selection.js';

// 决策10（第113轮，方案C）provider-agnostic 适配器离线门禁。
// 全部用注入 mock transport，零网络、零 key、确定性；验证 schema/校验链/重试升级/确定性保底。
// 真实本地模型 smoke 见 scripts/qa/model-adapter-smoke.mjs（不入回归，需 Ollama）。semanticApproval=false。
let passed = 0;
const ok = () => { passed += 1; };
const lex = loadLexicon();
const candidates = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const { gold } = buildSenseGoldDraft({ lex });
const cases = gold.entries.map((e) => ({ id: e.id, surface: e.surface, sentence: e.text }));
const goldById = new Map(gold.entries.map((e) => [e.id, e]));
const perfectText = () => JSON.stringify({ results: cases.map((c) => ({ id: c.id, sense_key: goldById.get(c.id).sense_key })) });

// 1) schema：扁平、sense_key enum=候选并集+null、type[string,null]、全 required、additionalProperties:false、无 anyOf
{
  const schema = buildSenseSchema(cases, candidates);
  assert.equal(schema.type, 'object');
  assert.deepEqual(schema.required, ['results']);
  assert.equal(schema.additionalProperties, false);
  const item = schema.properties.results.items;
  assert.equal(item.additionalProperties, false);
  assert.deepEqual(item.required, ['id', 'sense_key']);
  assert.deepEqual(item.properties.sense_key.type, ['string', 'null']);
  const idx = candidateIndex(candidates);
  const union = new Set();
  for (const c of cases) for (const sk of idx.get(c.surface).keys()) union.add(sk);
  const enumVals = item.properties.sense_key.enum;
  assert.ok(enumVals.includes(null));
  for (const sk of union) assert.ok(enumVals.includes(sk), 'enum 缺 ' + sk);
  assert.equal(JSON.stringify(schema).includes('anyOf'), false); // llama.cpp #7703 兼容
  ok();
}

// 2) 确定性保底：取候选首个 sense_key，无候选→null，可复现，不用 gold
{
  const s1 = deterministicSelect(cases, candidates);
  const s2 = deterministicSelect(cases, candidates);
  assert.deepEqual(s1, s2);
  const idx = candidateIndex(candidates);
  for (const c of cases) {
    const first = idx.get(c.surface).keys().next().value;
    assert.equal(s1[c.id], first);
  }
  const noCand = deterministicSelect([{ id: 'x', surface: '不存在词', sentence: 'x' }], candidates);
  assert.equal(noCand.x, null);
  ok();
}

// 3) DeepSeek 空格坑判空
{
  assert.equal(isBlankContent('   '), true);
  assert.equal(isBlankContent(''), true);
  assert.equal(isBlankContent(null), true);
  assert.equal(isBlankContent(undefined), true);
  assert.equal(isBlankContent('{"results":[]}'), false);
  ok();
}

// 4) provider 解析：local 预设含 baseURL/model；apiKey 从 env（未设→null，不硬编码）；非法 spec 抛错
{
  const local = resolveProvider('local');
  assert.equal(local.baseURL, PROVIDER_PRESETS.local.baseURL);
  assert.ok(local.model);
  assert.equal(local.schemaMode, 'strict');
  const remote = resolveProvider('bailian');
  assert.equal(remote.hasKey, !!process.env.DASHSCOPE_API_KEY); // 不泄露明文 key 到断言
  assert.throws(() => resolveProvider({ name: 'x' }), RangeError);
  assert.throws(() => resolveProvider('nonexistent'), RangeError);
  const custom = resolveProvider({ name: 'local', model: 'qwen3:8b', baseURL: 'http://localhost:11434/v1' });
  assert.equal(custom.model, 'qwen3:8b');
  ok();
}

// 5) happy path：mock 返回完美 JSON → 预测正确、audit.provider 记录、无保底
{
  const mock = async () => perfectText();
  const r = await selectSenses(cases, candidates, { providers: ['local'], transport: mock });
  assert.equal(r.semanticApproval, false);
  assert.equal(r.audit.fallback, null);
  assert.equal(r.audit.provider, 'local');
  for (const c of cases) assert.equal(r.predictions[c.id].sense_key, goldById.get(c.id).sense_key);
  ok();
}

// 6) 非法 sense_key → 重试耗尽 → 确定性保底；attempts 留痕
{
  const mock = async () => JSON.stringify({ results: cases.map((c) => ({ id: c.id, sense_key: 'not_a_sense' })) });
  const r = await selectSenses(cases, candidates, { providers: ['local'], transport: mock, maxRetries: 1 });
  assert.equal(r.audit.fallback, 'deterministic');
  assert.equal(r.audit.provider, null);
  assert.ok(r.audit.attempts.length >= 2); // 至少两次尝试
  assert.ok(r.audit.attempts.every((a) => a.ok === false));
  // 保底预测仍合法（候选内或 null），不编造
  for (const c of cases) assert.equal(r.predictions[c.id].invalid, undefined);
  ok();
}

// 7) provider1 解析失败 → 换 provider2 成功
{
  const mock = async (prompt, schema, cfg) => {
    if (cfg.name === 'local') return '不是 JSON';
    return perfectText();
  };
  const r = await selectSenses(cases, candidates, { providers: ['local', 'bailian'], transport: mock });
  assert.equal(r.audit.provider, 'bailian');
  assert.equal(r.audit.fallback, null);
  assert.ok(r.audit.attempts.some((a) => a.provider === 'local' && !a.ok));
  ok();
}

// 8) transport 抛错（空内容/网络）→ 保底，不崩
{
  const mock = async () => { throw new Error('provider 返回空内容'); };
  const r = await selectSenses(cases, candidates, { providers: ['local'], transport: mock });
  assert.equal(r.audit.fallback, 'deterministic');
  assert.ok(r.audit.attempts[0].reason.includes('空内容'));
  ok();
}

// 9) evaluateAdapter：完美 mock → sense_key 命中率 1 + 概念级 accuracy 1
{
  const mock = async () => perfectText();
  const ev = await evaluateAdapter(cases, candidates, gold, { providers: ['local'], transport: mock });
  assert.equal(ev.senseKeyAccuracy, 1);
  assert.equal(ev.senseKeyCorrect, cases.length);
  assert.equal(ev.invalidSelections, 0);
  assert.equal(ev.conceptScore.accuracy, 1);
  assert.equal(ev.semanticApproval, false);
  assert.equal(ev.audit.provider, 'local');
  ok();
}

// 10) maxInvalidRate 放宽：允许部分 invalid 不触发保底（可配置）
{
  let i = 0;
  const mock = async () => JSON.stringify({ results: cases.map((c) => ({ id: c.id, sense_key: (i++ === 0 ? 'bad_key' : goldById.get(c.id).sense_key) })) });
  const r = await selectSenses(cases, candidates, { providers: ['local'], transport: mock, maxInvalidRate: 0.5 });
  assert.equal(r.audit.fallback, null); // 1/318 invalid < 0.5 → 接受
  assert.ok(r.audit.invalidRate > 0 && r.audit.invalidRate <= 0.5);
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '决策10 provider-agnostic 适配器离线门禁（schema+校验链+重试升级+确定性保底）', semanticApproval: false, network: 'none（mock transport）' }));