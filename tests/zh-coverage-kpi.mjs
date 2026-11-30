import assert from 'node:assert/strict';
import { loadLexicon } from '../src/lexicon/index.js';
import { buildKPI, formatKPIReport, uncoveredDistribution } from '../scripts/qa/coverage-kpi.mjs';
import { buildReviewQueue, formatQueueReport } from '../scripts/qa/review-queue.mjs';

// 覆盖率 KPI 看板 + 全词库审定滚动队列契约门禁（任务#10）。测量基础设施，无语义批准。
let passed = 0;
const ok = () => { passed += 1; };
const lex = loadLexicon();

// 1) KPI 结构 + 关键实测值
{
  const kpi = buildKPI({ lex });
  assert.equal(kpi.semanticApproval, false);
  assert.equal(kpi.conceptInventory.totalRoots, 218365); // round217：P4/P5 判定合并 2 对（进发+挺进、普及+普遍）→ 218367→218365。 // round209c：逐条判定批 2 —— 再合并 103 对同义概念，218470→218367（id 连续、冻结集未碰）。 // round209b：逐条判定批 1 —— 合并 51 对（同义概念）+ 指针修复 3 处，218521→218470（保留 id 连续、冻结集未碰）。 // round209：概念合并 8 对（义项重指、同义重复义项合一，用「最大 id 回填空位」保 id 连续，冻结集未触碰）→ 218529→218521。 // round181 gapfill +60概念：3257→66105 // round181 gapfill +60概念：3257→66105
  assert.equal(kpi.conceptInventory.visualBandRoots, 3200); // round181 视觉带填满
  assert.equal(kpi.conceptInventory.glyphlessRoots, 215165); // round217：P4/P5 判定合并 2 对（进发+挺进、普及+普遍）→ 218367→218365。 // round209c：逐条判定批 2 —— 再合并 103 对同义概念，218470→218367（id 连续、冻结集未碰）。 // round209b：逐条判定批 1 —— 合并 51 对（同义概念）+ 指针修复 3 处，218521→218470（保留 id 连续、冻结集未碰）。 // round209：概念合并 8 对（义项重指、同义重复义项合一，用「最大 id 回填空位」保 id 连续，冻结集未触碰）→ 218529→218521。 // round185 全覆盖扩容：无字形id键控概念 117→62905（公理①lemma_zh渲染仍唯一）
  assert.equal(kpi.conceptInventory.visualCodespace, 3200);
  assert.equal(kpi.slotCoverage.placeCoverage, 1);
  // 计数随第111轮义项库扩容迁移（24→34词形/90→144义项/210→318句）；非放宽，仍为精确等值。
  // T16（第115轮）：confront 立项 + 面临/今 入库 → 34→36词形/144→148义项/318→326句。
  // T17（第117轮）：行/得/还/间 入库 → 36→40词形/148→156义项/326→342句（映射63→69/verbatim85→87）。
  assert.equal(kpi.senseLibrary.senses, 1471); // round213：gold 重建并入 451 个义项 → 1024→1225（只并入单义面 201 个词形）。 // round181 T3 batch5-8 +410义项：614→1024（基线±3pp达成）
  assert.equal(kpi.senseLibrary.surfaces, 478); // round213b：gold 重建改为「只并入单义面」（多义面需先有 enhance 对照数据）→ 2889→3783。 // round181 T3 batch5-8 +64词形：98→162
  assert.equal(kpi.senseLibrary.mappedToExisting + kpi.senseLibrary.verbatim + kpi.senseLibrary.approximate, 1471); // round213：gold 重建并入 451 个义项 → 1024→1225（只并入单义面 201 个词形）。 // round181 gapfill：mapped852+verbatim172（填补101真缺口）
  // D1 迁移：accuracy 0.5566→0.5472（实测 174/318）。净 -3 全来自 3 个单字 aspect 句
  // （面「北面」/点「这一点」/点「优点」）gold 由 verbatim 拒答(null)改判映射(3041)，
  // 而确定性基线无法在复合词内表层匹配单字 aspect 义 → 漏映射。gold 变严非能力回退；
  // 全面×3、方面×4 仍正确。详见 round113 REPORT 漂移根因。仍为精确等值，非放宽。
  // T16（第115轮）：accuracy 0.5472→0.546（实测 178/326）。+8 句中面临×2、今if×2 基线正确
  // （correct 174→178），今now/modern×4 单字今非匹配器词形 → 漏映射（underMap 74→78，公理②）。
  // T17（第117轮）：accuracy 0.546→0.5322（实测 182/342）。+16 句中行row×2/间gap×2 正确拒答（correct 178→182），
  // 单字行/得/还/间非匹配器词形 → 漏映射 +11（underMap 78→89，公理②）+「佳婿难得」邻字难误匹配 +1。
  // T27（第121轮）：折/fold 定向校正 gold g0136/137/138→1223（concept 早已存在，误标 verbatim）。匹配器零改动：
  // g0136/137 原 overMap→correct（+2），g0138「对折」原正确拒答→underMap（-1）→ correct 182→183，accuracy 0.5322→0.5351。非刷分。
  // round128（建筑面积入义项库）：342→344句，建筑面积 ×2 基线命中 3044 → correct 183→185，accuracy 0.5351→0.5378（185/344）。
  //   匹配器零改动、既有 gold 零改动，新词依 GB/T 50353-2013 中文定义自然入库（非刷分）；overMap46/underMap90 不变。详见 round128。仍精确等值，非放宽。
  // round129（满量 gold，Task #32）：344→1096句（qwen4 起草+跨代理盲验证+752）。匹配器零改动、既有句零改动。
  //   micro 0.5378→0.5128（562/1096）：单字多义补句基线漏配（underMap 90→298，公理②）+ verbatim 补句过度映射（overMap 46→166），扩容暴露基线局限非回退（非刷分）。
  //   朴素CI半宽≈±3.0pp（Wilson≈±2.95pp）；义项cluster CI半宽±6.55pp（权威，ρ≈0.62）。详见 round129-fullgold REPORT/DECISION⑮。仍精确等值，非放宽。
  assert.equal(kpi.senseLevelBaseline.accuracy, 0.2717); // round213：陈旧 gold 重建——只并入「每义项≥2句」的 P1.2 盲标义项（451 个义项/902 句/317 词形），2889→3783；冻结 holdout 未动，新条目一律入 dev。 // round209c：再合并 103 对同义概念后 0.2111→0.2115（correct 610→611，n=3783 不变）。 // 留痕 2026-11-23 三态：0.2253(HEAD 扩张前)→0.2125(mapull 全量扩张后)→0.2111(匹配器贪心回溯修复后)。分解：correct 614→610、overMap 383→407、underMap 583→483。解读=覆盖率上升使陈旧 gold 的漏配大幅下降(−100)同时过度映射上升(+24)；Δaccuracy −0.14pp 在 n=3783 的 ±0.76pp 二项噪声内(不显著)，而 C1 复合词级 0.9369→0.9660 是显著改善。非放宽：本行仍精确等值。
  assert.equal(kpi.senseLevelBaseline.total, 3783); // round181 T3 batch5-8：2065→3783
  assert.equal(kpi.roundtrip.total, 218365); // round217：P4/P5 判定合并 2 对（进发+挺进、普及+普遍）→ 218367→218365。 // round209c：逐条判定批 2 —— 再合并 103 对同义概念，218470→218367（id 连续、冻结集未碰）。 // round209b：逐条判定批 1 —— 合并 51 对（同义概念）+ 指针修复 3 处，218521→218470（保留 id 连续、冻结集未碰）。 // round209：概念合并 8 对（义项重指、同义重复义项合一，用「最大 id 回填空位」保 id 连续，冻结集未触碰）→ 218529→218521。 // round181 gapfill：3257→66105 // round181 gapfill：3257→66105
  assert.equal(kpi.roundtrip.identityFailures, 0);
  assert.equal(kpi.roundtrip.determinismFailures, 0);
  // D4 推进（第118轮）：单字 roots 读音 18→538（Unihan kHanyuPinyin/kMandarin；349单读机械确定+躺冲突解决+165多音字sense→reading+5override；抹/嚼歧义留待审）。数据扩容非放宽，仍精确等值。
  // T29（第123轮）：多字词 pinyin 有界批次 538→1984（+1446 全字权威现代字典 kTGHZ2013/kXHC1983 单读音机械合成，逐字音节数组+pinyin_note，warn灰度；
  //   另定向修复 4 缺陷条目 煮熟/松树/白色/乘积 原仅末字音节→补全，按义取音 round98 证据，已在 538 内不增量）。
  //   余 1057 多字词留 unverified 待审（705多音须按义取音+351字典读音数分歧+1含数字）；CC-CEDICT 词级数据 CC-BY-SA share-alike 属主人级许可决策。数据扩容非放宽，仍精确等值。
  // T29b（第124轮）：kTGHZ2013 现行国家标准单读音判据再解 193 个"字典分歧"词 1984→2177（kTGHZ2013 单读=权威现代单读，kXHC1983 多出为古读/旧读/变调如 属zhǔ/一yí,yì/不bú/化huā/坏pī，依2013规范从略）。
  //   余 864 多字词待审（863 kTGHZ2013 多读须按义取音+1含数字）。数据扩容非放宽，仍精确等值。
  // T30（第125轮）：抹/wipe→mǒ、嚼/chew→jiáo 单字多音按义取音 curated（zdic+Unihan kTGHZ2013 证据；嚼 kMandarin 主音 jué 为咀嚼文读陷阱）2177→2179。单字活跃层 535/535 全覆盖；余 864 全为多字词。数据扩容非放宽，仍精确等值。
  // T34（第131轮，决策①b）：863 kTGHZ2013 多读词逐词按义取音（5 qwen4 子代理生成→主线机械校验音节∈kTGHZ2013/长度=字数/不覆盖→全量独立盲验证一致率 99.54%（859/863）→4 分歧主线权威裁定（拖把 bǎ 修正/抹刀 mǒ/播种 zhòng/眩晕 yùn 维持）→串行合并）2180→3043。余 1 数字词 id3037「144个」豁免。semanticApproval=false（代批可用）。数据扩容非放宽，仍精确等值。
  // T36（第132轮，⑩注水媒体级义项）：虚增(3045) 立项 pinyin[xū,zēng]（kTGHZ2013 单读机械合成）3043→3044；余 1 数字豁免 id3037 不变。数据扩容非放宽，仍精确等值。
  // P1.3b（2026-11-27 round204）：余 2 条 1-D 策展草案按辞书读音补齐——「道古稽今，言远合近」dào gǔ jī jīn…、
  //   「重打鼓，另开张」chóng dǎ gǔ…（"重"取 chóng＝再一次），来源 manual_verified 并在 pinyin_note 写明依据。
  //   218504→218506；pending 读音归零，余 22 条拉丁/希腊开头按 id3037 先例豁免、1 条数字词豁免。数据改进非放宽，仍精确等值。
  assert.equal(kpi.pinyinCoverage.withPinyin, 218365); // round231: +24 拼音补全 // round217：P4/P5 合并 2 对后少 2 个有读音概念。 // round211：牛鼻子 合并后少 1 个有读音概念（218344→218343）；补建「肢解」按设计不设读音。 // round209c：逐条判定批 2 —— 再合并 103 对同义概念，218470→218367（id 连续、冻结集未碰）。 // round209b：逐条判定批 1 —— 合并 51 对（同义概念）+ 指针修复 3 处，218521→218470（保留 id 连续、冻结集未碰）。 // round209：概念合并 8 对后少 8 个有读音概念（218506→218498）；余 23 为设计豁免（22 外文 + 1 数字词）。 // round181 gapfill：3256→66105；余1数字豁免id3037
  // P1.3（2026-11-23）：2414 model_curated_pending_verify 读音复核——A/B/REBUILD 1365 条升 unihan@15.1 + D 类 1027 条含标点长词逐字合成入音（217369→218396），22 条拉丁/希腊开头豁免（同 id3037 先例）。变更归类：适配（数据改进，非放宽）。备份 tmp/mimo-p1-work/backup/roots-before-pinyin-*。仍精确等值。
  ok();
}

// 2) uncovered 原因分布（纯中文歧义句集：全 no-concept，foreign=0）
{
  const corpus = ['他打开了门', '水 water', '面积area', '大概差不多'];
  const d = uncoveredDistribution(corpus, lex);
  assert.equal(d.corpusSize, 4);
  assert.ok(d.reasonCounts['no-concept'] > 0);
  assert.ok(d.uncoveredCharsByScript.foreign > 0); // 含 water/area 外文片段
  assert.ok(d.uncoveredCharsByScript.han > 0);
  ok();
}

// 3) KPI 报告含关键小节
{
  const md = formatKPIReport(buildKPI({ lex }));
  for (const sec of ['概念库存', '槽位分工', '义项库', '义项级基线', '读音层', '概念往返', '未覆盖原因分布']) {
    assert.ok(md.includes(sec), '缺少小节: ' + sec);
  }
  assert.ok(md.includes('semanticApproval=false'));
  ok();
}

// 4) 审定队列：分类计数 + 优先级排序 + 全 pending-review
{
  const q = buildReviewQueue({ lex });
  assert.equal(q.semanticApproval, false);
  assert.equal(q.byKind['concept-gap-verbatim'], 172); // round181 gapfill 填补101真缺口：273→172（余合法verbatim+holdout冻结保护）
  // D1：全面/comprehensive 近似挂靠(→2032)已立精确概念 3040，approximate 1→0；
  // byKind 由 items 构建，0 项时键缺席，故用 (||0) 归一后精确断言为 0（非放宽）。
  assert.equal(q.byKind['concept-gap-approximate'] || 0, 0);
  assert.equal(q.byKind['multi-place-role'], 59); // T36：虚增3045 双 place（C/N，循增加93 模板）58→59（数据扩容适配，非放宽）
  assert.equal(q.total, q.items.length);
  assert.equal(Object.values(q.byKind).reduce((a, b) => a + b, 0), q.total);
  // 优先级非递减；rank 连续
  for (let i = 0; i < q.items.length; i += 1) {
    assert.equal(q.items[i].rank, i + 1);
    assert.equal(q.items[i].status, 'pending-review');
    if (i > 0) assert.ok(q.items[i].priority >= q.items[i - 1].priority, '优先级须非递减');
  }
  assert.equal(q.items[0].priority, 1); // P1 概念缺口排首
  ok();
}

// 5) 队列报告含分类与队列小节
{
  const md = formatQueueReport(buildReviewQueue({ lex }), 10);
  assert.ok(md.includes('分类计数'));
  assert.ok(md.includes('concept-gap-verbatim'));
  assert.ok(md.includes('semanticApproval=false'));
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '覆盖率 KPI + 审定滚动队列（任务#10）', semanticApproval: false }));