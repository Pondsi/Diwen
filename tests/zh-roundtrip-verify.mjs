import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLexicon } from '../src/lexicon/index.js';
import {
  renderConcept, roundtripAll, buildEntailmentPacket,
  parseEntailmentResponse, scoreEntailment,
} from '../scripts/qa/roundtrip-consistency.mjs';
import { dualStrategyDivergence } from '../src/mapping/sense-selection.js';

// 决策7（第113轮自行裁定，方案A）：把"迪文→自然语唯一"公理的机械可证侧纳入永久验收门禁。
// 蕴含的**语义判断**留给模型（D10 适配器），本门禁只验证：
//   (1) 概念身份往返 + 渲染确定性（公理①的机械证明）；
//   (2) 蕴含检查包结构契约（entailment=null / semanticApproval=false / modelPhase=true）；
//   (3) 蕴含打分闭环脚手架（完美/全否/缺判三态，null 原型防污染）；
//   (4) 与双策略分歧看板可组合。
// 不在线调用模型；不冒充语义批准。
let passed = 0;
const ok = () => { passed += 1; };
const lex = loadLexicon();
const gold = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-gold-draft.json', import.meta.url), 'utf8'));

// 1) 全词库概念身份往返 + 渲染确定性：零失败，total 等于词库规模（随 D1 扩容自适应）
{
  const rt = roundtripAll(lex);
  assert.equal(rt.total, lex.roots.length);
  assert.equal(rt.identityFailures, 0, JSON.stringify(rt.failures.slice(0, 5)));
  assert.equal(rt.determinismFailures, 0);
  assert.deepEqual(rt.failures, []);
  ok();
}

// 2) 渲染确定性：同一概念渲染两次逐字段相同，且只含既有字段（不引入外部释义）
{
  const r = lex.roots[0];
  const a = renderConcept(r), b = renderConcept(r);
  assert.deepEqual(a, b);
  assert.deepEqual(Object.keys(a).sort(), ['bfo_type', 'field', 'id', 'lemma_zh', 'nsm', 's3a', 's3b'].sort());
  assert.equal(a.id, r.id);
  assert.equal(a.s3a, r.s3a);
  assert.equal(a.s3b, r.s3b);
  ok();
}

// 3) 蕴含检查包结构契约：条数=非 verbatim 且有概念的 gold；每项 entailment=null
{
  const packet = buildEntailmentPacket(gold, lex);
  const expected = gold.entries.filter((e) => !e.verbatim && e.conceptId !== null).length;
  assert.equal(packet.format, 'diwen-zh-entailment-packet/1');
  assert.equal(packet.semanticApproval, false);
  assert.equal(packet.modelPhase, true);
  assert.equal(packet.items.length, expected);
  assert.ok(expected > 0);
  const byId = new Map(lex.roots.map((r) => [r.id, r]));
  for (const it of packet.items) {
    assert.equal(it.entailment, null); // model-phase：不冒充已判
    assert.equal(byId.get(it.rendered.id).id, it.rendered.id); // rendered 指向真实词根
    assert.ok(it.question.includes(it.surface));
    assert.ok(it.question.includes(it.rendered.lemma_zh));
    const ge = gold.entries.find((e) => e.id === it.id);
    assert.equal(ge.conceptId, it.rendered.id);
    assert.deepEqual(it.span, ge.span);
  }
  // verbatim 条目不得进入蕴含包（迪文无概念，如实保留原文）
  const vids = new Set(gold.entries.filter((e) => e.verbatim).map((e) => e.id));
  for (const it of packet.items) assert.ok(!vids.has(it.id));
  ok();
}

// 4) 解析蕴含判断：纯 JSON / 嵌散文 / 非法结构 / null 原型防污染
{
  const good = parseEntailmentResponse('{"results":[{"id":"g0001","entails":true},{"id":"g0002","entails":false}]}');
  assert.equal(good.ok, true);
  assert.equal(good.judgments.g0001, true);
  assert.equal(good.judgments.g0002, false);
  const embedded = parseEntailmentResponse('判断如下\n{"results":[{"id":"g0001","entails":true}]}\n完毕');
  assert.equal(embedded.ok, true);
  assert.equal(embedded.judgments.g0001, true);
  assert.equal(parseEntailmentResponse('不是 JSON').ok, false);
  assert.equal(parseEntailmentResponse('{"foo":1}').ok, false);
  const proto = parseEntailmentResponse('{"results":[{"id":"__proto__","entails":true}]}');
  assert.equal(proto.ok, true);
  assert.equal(Object.prototype.entails, undefined);
  assert.equal(({}).entails, undefined);
  ok();
}

// 5) 完美蕴含选择器：全 true → entailmentRate=1，无未蕴含、无缺判
{
  const packet = buildEntailmentPacket(gold, lex);
  const judgments = Object.create(null);
  for (const it of packet.items) judgments[it.id] = true;
  const sc = scoreEntailment(packet, judgments);
  assert.equal(sc.total, packet.items.length);
  assert.equal(sc.judged, packet.items.length);
  assert.equal(sc.entails, packet.items.length);
  assert.equal(sc.entailmentRate, 1);
  assert.deepEqual(sc.notEntailed, []);
  assert.deepEqual(sc.missing, []);
  assert.equal(sc.semanticApproval, false);
  ok();
}

// 6) 全否选择器：entailmentRate=0，全部进入未蕴含（→回退/降级/verbatim 候选）
{
  const packet = buildEntailmentPacket(gold, lex);
  const judgments = Object.create(null);
  for (const it of packet.items) judgments[it.id] = false;
  const sc = scoreEntailment(packet, judgments);
  assert.equal(sc.entailmentRate, 0);
  assert.equal(sc.notEntailed.length, packet.items.length);
  assert.equal(sc.entails, 0);
  for (const ne of sc.notEntailed) {
    assert.ok(typeof ne.id === 'string');
    assert.ok(typeof ne.conceptId === 'number');
    assert.ok(typeof ne.lemma_zh === 'string');
  }
  ok();
}

// 7) 缺判不计入分母（与 sense-gold missingPredictions 同口径）；空包不崩
{
  const packet = buildEntailmentPacket(gold, lex);
  const half = packet.items.slice(0, Math.floor(packet.items.length / 2));
  const judgments = Object.create(null);
  for (const it of half) judgments[it.id] = true;
  const sc = scoreEntailment(packet, judgments);
  assert.equal(sc.judged, half.length);
  assert.equal(sc.missing.length, packet.items.length - half.length);
  assert.equal(sc.entailmentRate, 1); // 已判全蕴含
  const empty = scoreEntailment({ items: [] }, Object.create(null));
  assert.equal(empty.total, 0);
  assert.equal(empty.entailmentRate, 0);
  assert.deepEqual(empty.missing, []);
  ok();
}

// 8) 与双策略分歧看板可组合：把蕴含包 id 当作两策略概念预测，分歧可机械计算
{
  const packet = buildEntailmentPacket(gold, lex);
  const a = Object.create(null), b = Object.create(null);
  for (const it of packet.items) { a[it.id] = it.rendered.id; b[it.id] = it.rendered.id; }
  const same = dualStrategyDivergence(a, b);
  assert.equal(same.total, packet.items.length);
  assert.equal(same.divergent, 0);
  assert.equal(same.agreementRate, 1);
  if (packet.items.length > 0) {
    b[packet.items[0].id] = null; // 一策略改判 verbatim → 分歧
    const div = dualStrategyDivergence(a, b);
    assert.equal(div.divergent, 1);
  }
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '决策7闭环蕴含验证机械门禁（公理①往返+检查包契约+打分脚手架）', semanticApproval: false, modelPhase: true }));