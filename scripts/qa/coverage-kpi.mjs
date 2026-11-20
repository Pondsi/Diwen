// 覆盖率 KPI 看板 + 未覆盖原因分布（任务#10）。
// 聚合既有测量（槽位分工/义项库/义项级基线/概念往返/pinyin），并实测语料 uncovered 原因分布。
// 这是测量看板，不是语义批准；所有语义项 semanticApproval=false。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';
import { mapText } from '../../src/mapping/index.js';
import { splitRuns } from '../../src/mapping/mixed.js';
import { measureSlotCoverage } from './slot-coverage.mjs';
import { buildSenseGoldDraft, baselinePredictions } from './build-sense-gold.mjs';
import { scoreSenseLevel, bootstrapCI } from '../../src/mapping/sense-gold.js';
import { roundtripAll } from './roundtrip-consistency.mjs';

const here = (f) => new URL(f, import.meta.url);
const CJK = /[㐀-鿿豈-﫿]/;

/** 语料 uncovered 原因分布 + 按脚本（han/非han）拆分。当前 reason 统一 'no-concept'（决策⑬）。 */
export function uncoveredDistribution(corpus, lex = loadLexicon()) {
  const reasonCounts = {};
  let hanChars = 0, foreignChars = 0, uncoveredTotal = 0, sentencesWithUncovered = 0;
  for (const text of corpus) {
    const r = mapText(text, lex);
    if (r.uncovered.length) sentencesWithUncovered += 1;
    const runs = splitRuns(text);
    const scriptAt = (i) => { const run = runs.find((x) => i >= x.start && i < x.end); return run ? run.script : 'neutral'; };
    for (const u of r.uncovered) {
      reasonCounts[u.reason] = (reasonCounts[u.reason] || 0) + 1;
      uncoveredTotal += 1;
      for (let i = u.start; i < u.end; i += 1) {
        const s = scriptAt(i);
        if (s === 'han') hanChars += 1;
        else if (s !== 'neutral') foreignChars += 1;
      }
    }
  }
  return {
    corpusSize: corpus.length,
    sentencesWithUncovered,
    uncoveredSpans: uncoveredTotal,
    reasonCounts,
    uncoveredCharsByScript: { han: hanChars, foreign: foreignChars },
    note: "现行 uncovered.reason 统一 'no-concept'（决策⑬契约）；双因拆分（no-lexicon-entry vs no-concept）属待主人决策（任务#9）。foreign 字符=暂停语言片段，如实 verbatim。",
  };
}

export function buildKPI(opts = {}) {
  const lex = opts.lex || loadLexicon();
  const candidates = opts.candidates || JSON.parse(fs.readFileSync(here('../../data/zh-sense-candidates.json'), 'utf8'));
  const sentences = opts.sentences || JSON.parse(fs.readFileSync(here('../../data/zh-sense-ambiguous-sentences.json'), 'utf8'));
  const slot = measureSlotCoverage(lex);
  const { gold } = buildSenseGoldDraft({ lex, candidates, sentences });
  const score = scoreSenseLevel(gold, baselinePredictions(gold, lex));
  const ci = bootstrapCI(score.rows.map((r) => (r.ok ? 1 : 0)), { nResamples: 2000, seed: 1 });
  const rt = roundtripAll(lex);
  // 义项库统计（方案A 金/bulk 分离：gold 库仅计 verified 义 source≠'1-D-curated'；bulk 待验义不计入 gold 认证基准）
  let mapped = 0, verbatim = 0, approximate = 0, senseTotal = 0, goldSurfaces = 0;
  for (const e of candidates.entries) {
    let hasGold = false;
    for (const s of e.senses) {
      if (s.source === '1-D-curated') continue; // bulk 待验义（semanticApproval=false）另计，不入 gold 库
      hasGold = true; senseTotal += 1;
      if (s.verbatim) verbatim += 1;
      else if (s.approximate) approximate += 1;
      else mapped += 1;
    }
    if (hasGold) goldSurfaces += 1;
  }
  // pinyin 覆盖
  const withPinyin = lex.roots.filter((r) => Array.isArray(r.pinyin) && r.pinyin.length).length;
  // 语料 uncovered 分布
  const corpus = sentences.sentences.map((s) => s.sentence);
  const uncov = uncoveredDistribution(corpus, lex);
  return {
    generatedAt: '2026-11-17',
    semanticApproval: false,
    conceptInventory: {
      totalRoots: lex.roots.length,
      visualBandRoots: lex.roots.filter((r) => r.s3a != null && r.s3a <= 127).length,
      glyphlessRoots: lex.roots.filter((r) => r.s3a == null).length,
      visualCodespace: 128 * 25,
      visualUtilization: +(lex.roots.filter((r) => r.s3a != null && r.s3a <= 127).length / (128 * 25)).toFixed(4),
    },
    slotCoverage: slot,
    senseLibrary: { surfaces: goldSurfaces, senses: senseTotal, mappedToExisting: mapped, verbatim, approximate },
    senseLevelBaseline: { accuracy: score.accuracy, correct: score.correct, total: score.total, bootstrap95CI: [ci.lo, ci.hi], verbatim: score.verbatim, overMap: score.overMapVerbatim, underMap: score.underMapMissed },
    pinyinCoverage: { withPinyin, total: lex.roots.length, ratio: +(withPinyin / lex.roots.length).toFixed(4), note: 'D4（第118轮）单字 538 + T29（第123轮）多字词 +1446（全字 Unihan kTGHZ2013/kXHC1983 权威单读机械合成）+ 4 缺陷修复 + T29b（第124轮）kTGHZ2013 现行规范单读判据再解 193 字典分歧词（kXHC1983 多出为古读/变调依2013从略）+ T30（第125轮）抹/嚼单字多音按义取音 curated +2（mǒ/jiáo，zdic+Unihan kTGHZ2013 证据，单字活跃层 535/535 全覆盖）= 2179/3043（round128 建筑面积 +1 → 2180/3044）+ T34（第131轮，决策①b）863 kTGHZ2013 多读词逐词按义取音（5 qwen4 子代理生成→主线机械校验音节∈kTGHZ2013/长度=字数/不覆盖→全量独立盲验证一致率 99.54%（859/863）→4 分歧主线权威裁定（拖把 bǎ 修正/抹刀 mǒ/播种 zhòng/眩晕 yùn 维持）→串行合并，semanticApproval=false 代批可用）→ 3043/3044；逐字音节数组+pinyin_note，warn灰度未切strict；余 1 数字词 id3037「144个」豁免（含 ASCII 数字读音合成不适用）+ T36（第132轮）⑩注水媒体级义项立项虚增(3045) pinyin[xū,zēng] kTGHZ2013 单读机械合成 → 3044/3045（两步法新闻取证+3独立盲判读100%一致，非规范术语边界强制，semanticApproval=false）+ T37（第133轮）⑧人口/population 立项人口(3046) pinyin[rén,kǒu] kTGHZ2013 单读机械合成（单义多字词安全映射，南京统计局指标解释+国家统计局权威定义）→ 3045/3046；候选层 157/157 全覆盖（round128 建筑面积 +1；T36 注水/inflate→映射3045；T37 人口/population→映射3046，义项数不变）' },
    roundtrip: { total: rt.total, identityFailures: rt.identityFailures, determinismFailures: rt.determinismFailures },
    uncoveredDistribution: uncov,
  };
}

export function formatKPIReport(kpi) {
  const L = [];
  L.push('# 迪文中文部分覆盖率 KPI 看板', '');
  L.push('> 生成：' + kpi.generatedAt + ' ｜ semanticApproval=false（测量看板，非语义批准）', '');
  L.push('## 概念库存', '', '| 指标 | 值 |', '|---|---|');
  L.push('| 概念总数 | ' + kpi.conceptInventory.totalRoots + ' |');
  L.push('| 有字形概念（视觉带） | ' + kpi.conceptInventory.visualBandRoots + ' |');
  L.push('| 无字形概念（默认字形） | ' + kpi.conceptInventory.glyphlessRoots + ' |');
  L.push('| 视觉码位空间 | ' + kpi.conceptInventory.visualCodespace + '（利用率 ' + (kpi.conceptInventory.visualUtilization * 100).toFixed(1) + '%） |');
  L.push('', '## 槽位分工', '', '- place 覆盖率：' + (kpi.slotCoverage.placeCoverage * 100).toFixed(1) + '%（多 place 概念 ' + kpi.slotCoverage.multiPlaceRoots + '）');
  L.push('- 机械默认：S4=' + kpi.slotCoverage.mechanicalSlotDefaults.S4 + ' S5=' + kpi.slotCoverage.mechanicalSlotDefaults.S5 + ' S7=' + kpi.slotCoverage.mechanicalSlotDefaults.S7 + '（语境敏感赋值覆盖率=0，须模型填）');
  L.push('', '## 义项库（⑭试点）', '', '- 表面 ' + kpi.senseLibrary.surfaces + ' / 义项 ' + kpi.senseLibrary.senses + '：挂现有概念 ' + kpi.senseLibrary.mappedToExisting + ' / verbatim ' + kpi.senseLibrary.verbatim + ' / 近似 ' + kpi.senseLibrary.approximate);
  L.push('', '## 义项级基线（静态匹配器）', '', '- accuracy ' + (kpi.senseLevelBaseline.accuracy * 100).toFixed(1) + '%（' + kpi.senseLevelBaseline.correct + '/' + kpi.senseLevelBaseline.total + '），bootstrap95%CI [' + kpi.senseLevelBaseline.bootstrap95CI.join(', ') + ']');
  L.push('- verbatim 正确拒答 P/R：' + kpi.senseLevelBaseline.verbatim.precision + ' / ' + kpi.senseLevelBaseline.verbatim.recall + '；过度映射 ' + kpi.senseLevelBaseline.overMap + ' / 漏映射 ' + kpi.senseLevelBaseline.underMap);
  L.push('- 解读：静态词典匹配义项级仅 ' + (kpi.senseLevelBaseline.accuracy * 100).toFixed(1) + '%，证明公理②"自然语→迪文不唯一、须模型理解填空"。');
  L.push('', '## 读音层', '', '- pinyin 覆盖 ' + kpi.pinyinCoverage.withPinyin + '/' + kpi.pinyinCoverage.total + '（' + (kpi.pinyinCoverage.ratio * 100).toFixed(2) + '%）；' + kpi.pinyinCoverage.note);
  L.push('', '## 概念往返（§5.5）', '', '- ' + kpi.roundtrip.total + ' 条身份往返，失败 ' + kpi.roundtrip.identityFailures + '；确定性失败 ' + kpi.roundtrip.determinismFailures);
  L.push('', '## 未覆盖原因分布', '', '- 语料 ' + kpi.uncoveredDistribution.corpusSize + ' 句，含 uncovered ' + kpi.uncoveredDistribution.sentencesWithUncovered + ' 句，uncovered 片段 ' + kpi.uncoveredDistribution.uncoveredSpans);
  L.push('- 原因计数：' + JSON.stringify(kpi.uncoveredDistribution.reasonCounts));
  L.push('- uncovered 字符按脚本：han ' + kpi.uncoveredDistribution.uncoveredCharsByScript.han + ' / foreign ' + kpi.uncoveredDistribution.uncoveredCharsByScript.foreign);
  L.push('- ' + kpi.uncoveredDistribution.note);
  return L.join('\n') + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const kpi = buildKPI();
  const outDir = here('../../tmp/research-20261117/round109-kpi/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('coverage-kpi.json', outDir), JSON.stringify(kpi, null, 2) + '\n', 'utf8');
  fs.writeFileSync(new URL('coverage-kpi.md', outDir), formatKPIReport(kpi), 'utf8');
  console.log(formatKPIReport(kpi));
}