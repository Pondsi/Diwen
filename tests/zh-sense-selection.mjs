import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLexicon } from '../src/lexicon/index.js';
import { buildSenseGoldDraft } from '../scripts/qa/build-sense-gold.mjs';
import {
  candidateIndex, buildSenseSelectionPrompt, parseSenseSelectionResponse,
  senseSelectionPredictions, evaluateSenseSelection, dualStrategyDivergence,
} from '../src/mapping/sense-selection.js';

// 策略 B 义项选择协议契约门禁（§1.1 策略B / §5.6）。
// 用确定性"完美选择器"（直接取 gold sense_key）跑通 提示词→解析→查表→义项级打分 全链路，
// 不在线调用模型；semanticApproval=false。
let passed = 0;
const ok = () => { passed += 1; };
const lex = loadLexicon();
const candidates = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const { gold } = buildSenseGoldDraft({ lex });
const cases = gold.entries.map((e) => ({ id: e.id, surface: e.surface, sentence: e.text }));
const goldById = new Map(gold.entries.map((e) => [e.id, e]));

// 1) 提示词含目标词、候选 sense_key、verbatim 标注与 JSON 输出约定
{
  const prompt = buildSenseSelectionPrompt(cases, candidates);
  assert.ok(prompt.includes('目标词：面'));
  assert.ok(prompt.includes('sense_key'));
  assert.ok(prompt.includes('无概念(verbatim)'));
  assert.ok(prompt.includes('"results"'));
  // 每个 case 的 id 都出现
  for (const c of cases.slice(0, 20)) assert.ok(prompt.includes('[' + c.id + ']'));
  ok();
}

// 2) 解析：纯 JSON / 嵌散文 JSON / 非法结构
{
  const good = parseSenseSelectionResponse('{"results":[{"id":"g0001","sense_key":"face"},{"id":"g0002","sense_key":null}]}');
  assert.equal(good.ok, true);
  assert.equal(good.selections.g0001, 'face');
  assert.equal(good.selections.g0002, null);
  const embedded = parseSenseSelectionResponse('解释如下\n{"results":[{"id":"g0001","sense_key":"face"}]}\n完毕');
  assert.equal(embedded.ok, true);
  assert.equal(embedded.selections.g0001, 'face');
  const bad = parseSenseSelectionResponse('不是 JSON');
  assert.equal(bad.ok, false);
  assert.ok(typeof bad.error === 'string');
  const badShape = parseSenseSelectionResponse('{"foo":1}');
  assert.equal(badShape.ok, false);
  ok();
}

// 3) 查表映射：合法→conceptId；null→verbatim；候选外→invalid 不编造；缺失→null
{
  const c = cases.find((x) => x.surface === '面' && goldById.get(x.id).sense_key === 'face');
  const preds = senseSelectionPredictions([c], { [c.id]: 'face' }, candidates);
  assert.equal(preds[c.id].conceptId, 958);
  assert.equal(preds[c.id].verbatim, false);
  const pv = senseSelectionPredictions([c], { [c.id]: null }, candidates);
  assert.equal(pv[c.id].conceptId, null);
  assert.equal(pv[c.id].verbatim, true);
  const pi = senseSelectionPredictions([c], { [c.id]: 'not_a_sense' }, candidates);
  assert.equal(pi[c.id].invalid, true);
  assert.equal(pi[c.id].conceptId, null); // 不静默伪造概念
  const pm = senseSelectionPredictions([c], {}, candidates);
  assert.equal(pm[c.id].sense_key, null);
  assert.equal(pm[c.id].conceptId, null);
  ok();
}

// 4) 完美选择器全链路：sense_key 命中率 1 + 概念级 accuracy 1
{
  const results = cases.map((c) => ({ id: c.id, sense_key: goldById.get(c.id).sense_key }));
  const text = JSON.stringify({ results });
  const ev = evaluateSenseSelection(cases, text, candidates, gold);
  assert.equal(ev.ok, true);
  assert.equal(ev.senseKeyTotal, 1258); // 第111轮扩容 210→318；T16（第115轮）面临/今 +8 → 326；T17（第117轮）行/得/还/间 +16 → 342；round128 建筑面积 +2 → 344；round129 满量 gold +752 → 1096
  assert.equal(ev.senseKeyCorrect, 1258); // round129：344→1096（完美选择器）
  assert.equal(ev.senseKeyAccuracy, 1);
  assert.equal(ev.invalidSelections, 0);
  assert.equal(ev.conceptScore.accuracy, 1);
  assert.equal(ev.conceptScore.correct, 1258); // round129：344→1096（完美选择器概念级）
  assert.equal(ev.semanticApproval, false);
  ok();
}

// 5) 全 null 选择器：只对 verbatim 正确；概念级 underMap = 非 verbatim 数
{
  const text = JSON.stringify({ results: cases.map((c) => ({ id: c.id, sense_key: null })) });
  const ev = evaluateSenseSelection(cases, text, candidates, gold);
  const vCount = gold.entries.filter((e) => e.verbatim).length;
  assert.equal(ev.conceptScore.correct, vCount);
  assert.equal(ev.conceptScore.underMapMissed, 1258 - vCount); // round129：344→1096（vCount 动态；round129=592→T36 round132 注水×7 relabel 后=585→T37 round133 人口×7 relabel 后=578）
  assert.equal(ev.conceptScore.overMapVerbatim, 0);
  // sense_key 命中率 = gold 中 sense_key 为 null 的比例（verbatim 义项仍带 sense_key，故通常 0）
  assert.equal(ev.senseKeyCorrect, gold.entries.filter((e) => e.sense_key === null).length);
  ok();
}

// 6) 非法输出 → ok:false，不产出假分数
{
  const ev = evaluateSenseSelection(cases, 'garbage', candidates, gold);
  assert.equal(ev.ok, false);
  assert.equal(ev.result, null);
  assert.ok(typeof ev.error === 'string');
  ok();
}

// 7) 双策略分歧看板：已知值
{
  const d = dualStrategyDivergence({ a: 958, b: null, c: 359 }, { a: 958, b: 1498, c: 359 });
  assert.equal(d.total, 3);
  assert.equal(d.divergent, 1);
  assert.equal(d.agreementRate, Number((2 / 3).toFixed(4)));
  assert.deepEqual(d.divergentCases, [{ id: 'b', a: null, b: 1498 }]);
  const same = dualStrategyDivergence({ a: 1 }, { a: 1 });
  assert.equal(same.divergent, 0);
  assert.equal(same.agreementRate, 1);
  const empty = dualStrategyDivergence({}, {});
  assert.equal(empty.total, 0);
  assert.equal(empty.agreementRate, 0);
  ok();
}

// 8) 原型污染防护：id='__proto__' 不得写入 Object.prototype
{
  const parsed = parseSenseSelectionResponse('{"results":[{"id":"__proto__","sense_key":"face"}]}');
  assert.equal(parsed.ok, true);
  assert.equal(Object.prototype.sense_key, undefined);
  assert.equal(Object.prototype.face, undefined);
  assert.equal(({}).face, undefined);
  const preds = senseSelectionPredictions([{ id: '__proto__', surface: '面', sentence: 'x' }], parsed.selections, candidates);
  assert.equal(Object.prototype.conceptId, undefined);
  assert.equal(preds['__proto__'].conceptId, 958); // null 原型自有键仍可正常读写
  ok();
}

// 9) candidateIndex 与候选库自洽
{
  const idx = candidateIndex(candidates);
  assert.equal(idx.size, 42); // 第111轮扩容 24→34 词形；T16（第115轮）面临/今 +2 → 36；T17（第117轮）行/得/还/间 +4 → 40；round128 建筑面积 +1 → 41
  assert.equal(idx.get('面').get('face').concept, 958);
  // D1（第113轮）：面/aspect 已立概念 aspect(3041)，由 verbatim 转为精确映射（更强：断言具体概念）。
  assert.equal(idx.get('面').get('aspect').verbatim, false);
  assert.equal(idx.get('面').get('aspect').concept, 3041);
  ok();
}

// 10) 防复发（第112轮审查缺陷③）：原型名键不得因继承值误判分歧
{
  // plain 对象上 constructor/toString 为继承函数；自有 null 对缺失键应判一致（皆 null），不得报分歧
  const d1 = dualStrategyDivergence({ constructor: null }, {});
  assert.equal(d1.divergent, 0, JSON.stringify(d1.divergentCases));
  const d2 = dualStrategyDivergence({ toString: null }, {});
  assert.equal(d2.divergent, 0);
  // 反向：缺失键对自有 null 同样一致
  const d3 = dualStrategyDivergence({}, { constructor: null });
  assert.equal(d3.divergent, 0);
  // 真实分歧仍须被捕获（自有值不同）
  const d4 = dualStrategyDivergence({ constructor: 958 }, { constructor: 359 });
  assert.equal(d4.divergent, 1);
  assert.deepEqual(d4.divergentCases, [{ id: 'constructor', a: 958, b: 359 }]);
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '策略B义项选择协议+双策略分歧脚手架', semanticApproval: false }));