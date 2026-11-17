import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLexicon } from '../src/lexicon/index.js';
import { validateSenseGold, scoreSenseLevel, threeStatePR, bootstrapCI } from '../src/mapping/sense-gold.js';
import { buildSenseGoldDraft, baselinePredictions } from '../scripts/qa/build-sense-gold.mjs';
import { renderConcept, roundtripAll, buildEntailmentPacket } from '../scripts/qa/roundtrip-consistency.mjs';

// 独立中文义项级 gold 基础设施契约门禁（MATH-REVIEW §4.C2/C3 + §5.5）。
// 机械结构校验 + 打分不变式 + bootstrap 可复现 + 概念身份往返；无语义批准。
let passed = 0;
const ok = () => { passed += 1; };
const lex = loadLexicon();
const rootIds = new Set(lex.roots.map((r) => r.id));
const candidates = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const { gold, validation } = buildSenseGoldDraft({ lex });

// 1) 首批草案结构合法 + 独立中文 gold 标记
{
  assert.equal(validation.valid, true, JSON.stringify(validation.errors));
  assert.equal(validation.semanticApproval, false);
  assert.equal(validation.independentGold, true);
  assert.equal(validation.requiresHumanReview, true);
  assert.equal(gold.entries.length, 3783); // round181 T3 batch5-8 +824句：2065→3783（数据迁移，非放宽）
  assert.equal(gold.sourceLanguage, 'zh');
  ok();
}

// 2) 校验器反例（每处独立突变必须被拒）
{
  const base = () => JSON.parse(JSON.stringify(gold));
  const mut = (fn) => { const g = base(); fn(g); return validateSenseGold(g, { rootIds, candidates }).valid; };
  assert.equal(mut((g) => { g.format = 'wrong'; }), false);
  assert.equal(mut((g) => { g.sourceLanguage = 'en'; }), false);
  assert.equal(mut((g) => { g.independentGold = false; }), false);
  assert.equal(mut((g) => { g.semanticApproval = true; }), false);
  assert.equal(mut((g) => { g.entries[0].span = [0, 99]; }), false);
  assert.equal(mut((g) => { g.entries[0].surface = '不存在'; }), false);
  assert.equal(mut((g) => { g.entries[0].sense_key = 'Bad-Key'; }), false);
  assert.equal(mut((g) => { g.entries[0].id = g.entries[1].id; }), false);
  assert.equal(mut((g) => { g.entries[0].domain = ''; }), false);
  // verbatim ↔ conceptId 一致性
  const v = base(); const vi = v.entries.findIndex((e) => e.verbatim); v.entries[vi].conceptId = 958;
  assert.equal(validateSenseGold(v, { rootIds, candidates }).valid, false);
  const nv = base(); const ni = nv.entries.findIndex((e) => !e.verbatim); nv.entries[ni].conceptId = null;
  assert.equal(validateSenseGold(nv, { rootIds, candidates }).valid, false);
  // conceptId 不在词表
  assert.equal(mut((g) => { const i = g.entries.findIndex((e) => !e.verbatim); g.entries[i].conceptId = 999999; }), false);
  // 与候选索引交叉核对：conceptId 改成另一合法 id（不一致）
  assert.equal(mut((g) => { const i = g.entries.findIndex((e) => !e.verbatim); g.entries[i].conceptId = g.entries[i].conceptId === 958 ? 181 : 958; }), false);
  ok();
}

// 3) 义项级打分不变式
{
  // 完美预测 → accuracy 1
  const perfect = {}; for (const e of gold.entries) perfect[e.id] = { conceptId: e.conceptId };
  const ps = scoreSenseLevel(gold, perfect);
  assert.equal(ps.accuracy, 1);
  assert.equal(ps.correct, 3783); // round181：2065→3783（完美选择器）
  assert.equal(ps.overMapVerbatim, 0);
  assert.equal(ps.underMapMissed, 0);
  // 全 null 预测 → 只对 verbatim 条目正确；accuracy = verbatim 占比
  const none = {}; for (const e of gold.entries) none[e.id] = { conceptId: null };
  const ns = scoreSenseLevel(gold, none);
  const vCount = gold.entries.filter((e) => e.verbatim).length;
  assert.equal(ns.correct, vCount);
  assert.equal(ns.underMapMissed, 3783 - vCount); // round181：2065→3783（vCount 动态）
  assert.equal(ns.overMapVerbatim, 0);
  assert.equal(ns.verbatim.recall, 1); // 所有 gold verbatim 都被正确拒答
  // 混淆矩阵单元格 n 之和 = 总条目；preds 计数之和 = n
  let nSum = 0;
  for (const surface of Object.keys(ps.confusion)) for (const sk of Object.keys(ps.confusion[surface])) {
    const c = ps.confusion[surface][sk];
    nSum += c.n;
    assert.equal(Object.values(c.preds).reduce((a, b) => a + b, 0), c.n);
  }
  assert.equal(nSum, 3783); // round181：2065→3783
  ok();
}

// 4) 基线打分与混淆基线一致（交叉验证），bootstrap CI 可复现且包均值
{
  const preds = baselinePredictions(gold, lex);
  const score = scoreSenseLevel(gold, preds);
  // 基线随第111轮扩容迁移（210→318句）：correct 110→177 / overMap 18→48 / underMap 60→71。
  // D1（第113轮）：correct 177→174 / underMap 71→74（overMap 48 不变）。净 -3 全来自 3 单字 aspect 句
  // （面「北面」/点「这一点」/点「优点」）gold 由 verbatim 拒答改判映射 3041，确定性基线无法在复合词内
  // 表层匹配单字 aspect 义 → 漏映射 +3。gold 变严非能力回退；详见 round113 REPORT。仍精确等值，非放宽。
  // T16（第115轮）：318→326句。correct 174→178（面临×2 基线命中 3042 + 今if×2 正确拒答），
  // underMap 74→78（今now/modern×4：单字「今」非匹配器词形，复合句内无法表层匹配 → 漏映射，公理②），
  // overMap 48 不变。详见 round115 REPORT。仍精确等值，非放宽。
  // T17（第117轮）：326→342句（行/得/还/间 +16）。correct 178→182（行row×2 + 间gap×2 verbatim 正确拒答），
  // underMap 78→89（行walk/road×4、得obtain×1、还return/still×4、间between×2：单字行/得/还/间非匹配器词形 → 漏映射，公理②），
  // mismap +1（「佳婿难得」基线匹配邻字难→2347，目标得 gold770），overMap 48 不变。详见 round117 notes。仍精确等值，非放宽。
  // T27（第121轮）：折/fold 定向数据校正（concept 1223 lemma_zh=折 lemma_en=fold 早已存在，fold 义却误标 verbatim）。
  // gold g0136/g0137/g0138 conceptId null→1223。匹配器零改动，纯 gold 校正效应（非刷分）：
  //   g0136「折衣服」/g0137「折纸船」基线本就命中 1223，原 gold=null 误判 overMap → 校正后 correct（+2，overMap 48→46）；
  //   g0138「对折」基线找不到（对折复合词非匹配器词形），原 gold=null 算正确拒答 → 校正后 gold=1223 而 pred=null → underMap（-1 correct，+1 underMap 89→90）。
  // 净 correct 182→183，accuracy 0.5322→0.5351（183/342）。详见 round121-t27-fold。仍精确等值，非放宽。
  // round128（建筑面积入义项库）：342→344句（建筑面积 jianzhu_mianji +2 创作语境句，concept3044 verbatim=false）。
  //   匹配器零改动：建筑面积已入 zh 表层包→3044，matchSpans 最长匹配命中目标 span，g0343/g0344 pred=3044=gold → correct（+2，183→185）。
  //   overMap 46 / underMap 90 不变（新句非 verbatim 且基线命中）。accuracy 0.5351→0.5378（185/344），CI[0.4855,0.593]。
  //   新词自然入库非刷分（gold 依 GB/T 50353-2013 2.0.1 中文定义，未改匹配器/未改既有 gold）。详见 round128-jianzhu-mianji。仍精确等值，非放宽。
  // round129（满量 gold ±3pp，Task #32）：344→1096句。qwen4 子代理起草1226候选→跨代理盲验证（不见目标义项）保留 blind==intended 1208→裁剪752补句（今|if=4 诚实缺口，文言假设义多判null）。
  //   匹配器零改动、既有344句零改动。micro 0.5378→0.5128（562/1096）：新句多为单字多义/verbatim，基线在复合词内漏配单字（underMap 90→298，公理② NL→迪文非机械）
  //   + verbatim 句基线过度映射（overMap 46→166）。gold 扩容暴露基线局限非能力回退（非刷分）。详见 round129-fullgold REPORT.md / DECISION⑮。
  //   朴素95%CI[0.4827,0.5429]半宽0.0301≈±3.0pp（Wilson≈±2.95pp，n=1096>1068阈值）；义项cluster95%CI[0.4443,0.5752]半宽0.0655=±6.55pp（权威口径，ρ≈0.6202/Deff4.709，句按义项聚类，补句不能压到±3pp）。仍精确等值，非放宽。
  // T36（第132轮，⑩注水媒体级义项）：虚增(3045)立项+注水/inflate verbatim→映射3045+别名注水→虚增+dev注水×7 relabel（g0208/0209/0210/g1093-1096）+holdout g0210 定向fix-holdout。
  //   基线中性实测：correct 562/accuracy 0.5128/overMap 166/underMap 298 全不变（7句原正确拒答→正确映射3045，matchSpans命中）；vCount 592→585（动态）；verbatim goldCount 592→585/predCount 724→717/correctRefusals 426→419。非刷分非回退。详见 round132-zhushui-inflate。
  // T37（第133轮，⑧人口概念立项）：人口(3046)立项+人口/population verbatim→映射3046+zh/zh-TW表层+人口+dev人口×7 relabel（g0202-0204/g0887-0890）+holdout g0203 定向fix-holdout。
  //   基线中性实测：correct 562/accuracy 0.5128/overMap 166/underMap 298 全不变（7句原正确拒答→正确映射3046，matchSpans命中root lemma_zh）；vCount 585→578（动态）。非刷分非回退。详见 round133-renkou。
  assert.equal(score.total, 3783); // round181：2065→3783
  // T38（第134轮，B2开/打开边界裁定）：开1001(open)与打开1046(open_x)同义，开1001冗余孤儿（gold/candidate零引用）→demote开1001统一open于打开1046（循干/trunk1142先例）。
  //   基线实测改善：correct 562→567（+5，boil×7正确拒答）/accuracy 0.5128→0.5173/overMap 166→161/underMap 298→313（开多义诚实underMap，公理②模型WSD消歧）。holdout签名不变（开/open不在holdout）。非刷分（移除错误默认1001）。
  assert.equal(score.correct, 1028); // round213：陈旧 gold 重建——只并入「每义项≥2句」的 P1.2 盲标义项（只并入单义面：201 词形/402 句），2889→3783；冻结 holdout 未动，新条目一律入 dev。 // round209c：再合并 103 对后 correct 610→611（合并使部分 gold 表面映射改指，命中 +1）。 // round185 全覆盖扩容：832→685（新增概念对陈旧gold结构性过度映射；C2#90重标后恢复）
  assert.equal(score.overMapVerbatim, 406); // 扩容后 overMap 不变（新句均为可映射 gold，未增加 verbatim 误映射） // round209c：再合并 103 对后 overMap 407→406（合并减少了一次误映射）。 // round185 扩容：194→328（verbatim gold被新增概念过度映射，结构性）
  assert.equal(score.underMapMissed, 520); // round213：陈旧 gold 重建——只并入「每义项≥2句」的 P1.2 盲标义项（451 个义项/902 句/317 词形），2889→3783；冻结 holdout 未动，新条目一律入 dev。 // round209b：概念合并 51 对后 underMap 483→486（合并使部分 gold 的表面映射改指，漏配 +3）；语义内容未变。
  const vals = score.rows.map((r) => (r.ok ? 1 : 0));
  const ci1 = bootstrapCI(vals, { nResamples: 500, seed: 7 });
  const ci2 = bootstrapCI(vals, { nResamples: 500, seed: 7 });
  assert.deepEqual(ci1, ci2); // 确定性
  assert.ok(ci1.lo <= ci1.mean && ci1.mean <= ci1.hi);
  assert.equal(bootstrapCI([1, 1, 1], { nResamples: 100 }).lo, 1);
  assert.equal(bootstrapCI([0, 0, 0], { nResamples: 100 }).hi, 0);
  assert.equal(bootstrapCI([], {}).n, 0);
  ok();
}

// 5) 三态 precision/recall 分开报
{
  const rows = [
    { status: 'STRUCTURED', expectStatus: 'STRUCTURED' },
    { status: 'STRUCTURED', expectStatus: 'REJECT' },
    { status: 'REJECT', expectStatus: 'REJECT' },
    { status: 'FALLBACK_TEXT', expectStatus: 'STRUCTURED' },
  ];
  const pr = threeStatePR(rows);
  assert.equal(pr.byState.STRUCTURED.tp, 1);
  assert.equal(pr.byState.STRUCTURED.fp, 1);
  assert.equal(pr.byState.STRUCTURED.fn, 1);
  assert.equal(pr.byState.STRUCTURED.precision, 0.5);
  assert.equal(pr.byState.STRUCTURED.recall, 0.5);
  assert.equal(pr.byState.REJECT.precision, 1);
  assert.equal(pr.n, 4);
  const perfect = threeStatePR([{ status: 'REJECT', expectStatus: 'REJECT' }]);
  assert.equal(perfect.byState.REJECT.f1, 1);
  ok();
}

// 6) 概念身份往返 + 渲染确定性（§5.5 机械可证侧）
{
  const rt = roundtripAll(lex);
  assert.equal(rt.total, 218365); // round217：P4/P5 判定合并 2 对（进发+挺进、普及+普遍）→ 218367→218365。 // round209c：逐条判定批 2 —— 再合并 103 对同义概念，218470→218367（id 连续、冻结集未碰）。 // round209b：逐条判定批 1 —— 合并 51 对（同义概念）+ 指针修复 3 处，218521→218470（保留 id 连续、冻结集未碰）。 // round209：概念合并 8 对（义项重指、同义重复义项合一，用「最大 id 回填空位」保 id 连续，冻结集未触碰）→ 218529→218521。 // round181 gapfill：3257→66105 // round181 gapfill：3257→66105
  assert.equal(rt.identityFailures, 0);
  assert.equal(rt.determinismFailures, 0);
  const r = lex.roots.find((x) => x.id === 1046);
  assert.deepEqual(renderConcept(r), renderConcept(r));
  assert.equal(renderConcept(r).lemma_zh, '打开');
  ok();
}

// 7) 蕴含检查包：仅非 verbatim、entailment=null（model-phase，不冒充语义判断）
{
  const packet = buildEntailmentPacket(gold, lex);
  const nonVerbatim = gold.entries.filter((e) => !e.verbatim).length;
  assert.equal(packet.items.length, nonVerbatim);
  assert.equal(packet.modelPhase, true);
  assert.equal(packet.semanticApproval, false);
  const goldById = new Map(gold.entries.map((e) => [e.id, e]));
  for (const it of packet.items) {
    assert.equal(it.entailment, null);
    assert.equal(it.rendered.id, goldById.get(it.id).conceptId); // 渲染概念须等于 gold 概念（非空断言）
    assert.ok(typeof it.question === 'string' && it.question.length > 0);
  }
  ok();
}

// 8) 落盘 gold 草案文件自洽
{
  const onDisk = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-gold-draft.json', import.meta.url), 'utf8'));
  const v = validateSenseGold(onDisk, { rootIds, candidates });
  assert.equal(v.valid, true, JSON.stringify(v.errors));
  assert.equal(onDisk.entries.length, 3783); // round181：2065→3783（draft 随句集再生）
  assert.equal(onDisk.semanticApproval, false);
  ok();
}

// 9) 原型污染防护：surface='__proto__' 不得写入 Object.prototype
{
  const malicious = { entries: [{ id: 'm1', surface: '__proto__', sense_key: 'polluted', conceptId: null, verbatim: true }] };
  const s = scoreSenseLevel(malicious, {});
  assert.equal(Object.prototype.polluted, undefined, 'Object.prototype 不得被污染');
  assert.equal(({}).polluted, undefined);
  assert.equal(s.total, 1);
  assert.ok(s.confusion['__proto__']); // 仍可正常统计（null 原型对象自有键）
  ok();
}

// 10) bootstrapCI 边界：nResamples=0 不崩溃；缺失预测单独计数
{
  const ci = bootstrapCI([1, 0, 1], { nResamples: 0 });
  assert.ok(Number.isFinite(ci.lo) && Number.isFinite(ci.hi));
  assert.equal(ci.nResamples, 1); // 钳到最小 1
  const g = { entries: [{ id: 'a', surface: '面', sense_key: 'face', conceptId: 958, verbatim: false }] };
  const sc = scoreSenseLevel(g, {}); // 无预测
  assert.equal(sc.missingPredictions, 1);
  assert.equal(sc.rows[0].missing, true);
  const sc2 = scoreSenseLevel(g, { a: { conceptId: 958 } });
  assert.equal(sc2.missingPredictions, 0);
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '独立中文义项级 gold 基础设施（C2/C3 + §5.5）', semanticApproval: false }));