// 决策⑭候选索引层数据门禁：data/zh-sense-candidates.json 必须结构合法、concept 真实存在、规模达标。
// 结构通过 ≠ 语义批准（semanticApproval=false）；本测试不声称义项正确或人工审定。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLexicon } from '../src/lexicon/index.js';
import { validateSenseCandidates } from '../scripts/qa/validate-zh-sense-candidates.mjs';

const data = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const lex = loadLexicon();
const rootIds = new Set(lex.roots.map((r) => r.id));
const res = validateSenseCandidates(data, { rootIds });
assert(res.valid, '候选索引结构校验失败:\n' + res.errors.join('\n'));
assert.equal(res.semanticApproval, false);
assert.equal(res.independentGold, false);
assert.equal(res.requiresHumanReview, true);
assert.equal(data.sourceLanguage, 'zh');
assert.equal(data.independentGold, false);

// 规模门禁（SENSE-INVENTORY 试点目标 ≥55 义项；18 字 + 6 词 = 24 词形）
const totalSenses = data.entries.reduce((n, e) => n + e.senses.length, 0);
assert(data.entries.length >= 24, '词形数须 ≥24，实际 ' + data.entries.length);
assert(totalSenses >= 55, '义项数须 ≥55，实际 ' + totalSenses);

// 每个映射 concept 必须真实存在于 roots（禁止悬空映射）
let mapped = 0, verbatim = 0, approx = 0;
for (const e of data.entries) {
  for (const s of e.senses) {
    if (s.verbatim) { verbatim++; assert.equal(s.concept, null); assert(s.verbatimNote && s.verbatimNote.trim()); }
    else { mapped++; assert(rootIds.has(s.concept), 'concept 不存在: ' + s.concept); }
    if (s.approximate) { approx++; assert(s.migrateTo && s.migrateTo.trim()); }
    assert(/[㐀-鿿]/u.test(s.definitionZh), 'definitionZh 须含中文');
    assert(/[㐀-鿿]/u.test(s.example), 'example 须含中文');
    assert(s.source && s.source.trim(), 'source 引证留痕缺失');
  }
}
assert.equal(mapped + verbatim, totalSenses);
// D1 迁移（第113轮自行裁定）：原 approx>=1（全面→完整 唯一近似挂靠）已升级为精确立项。
// 全面/comprehensive 现映射独立概念 3040（lemma_en=comprehensive），不再近似挂靠 complete(2032)。
// 这是比"存在某条近似"更强的正确性断言：approximate 归零 + 精确概念存在 + 词形/义项匹配。
assert.equal(approx, 0, 'D1 后全面近似挂靠已消除，approximate 须归零');
{
  const e = data.entries.find((x) => x.surface === '全面');
  assert(e, '缺词形 全面');
  const s = e.senses.find((x) => x.sense_key === 'comprehensive');
  assert(s, '缺义项 全面/comprehensive');
  assert.equal(s.verbatim, false, '全面/comprehensive 须为映射（非 verbatim）');
  assert.ok(!s.approximate, '全面/comprehensive 须为精确映射（非 approximate）');
  assert.equal(s.concept, 3040, '全面/comprehensive 须映射到独立概念 3040');
  assert.equal(lex.getId(s.concept).lemma_en, 'comprehensive', '概念 3040 lemma_en 须为 comprehensive');
  assert.equal(lex.getId(s.concept).lemma_zh, '全面', '概念 3040 lemma_zh 须为 全面');
}

// 决策9 治理不变式（第119轮迁移）：⑨面积 已按 path(b) 一手引证（zdic 词语解释/国语辞典
// 「平面或物体表面的大小」）精确立项 3043（measure2/Quality），由 verbatim 守护升级为精确映射守护
// （更强断言：钉死 concept id + lemma_en + lemma_zh，非放宽，循 D1 全面 precedent）；
// ⑩注水 T36（round132）媒体级立项：新闻书面语两步法取证（round130 十源 + round132 84条3独立盲判读100%一致）→ 映射虚增3045（非规范术语边界强制）。
{
  const e = data.entries.find((x) => x.surface === '面积');
  assert(e, '缺词形 面积');
  const s = e.senses.find((x) => x.sense_key === 'area');
  assert(s, '缺义项 面积/area');
  assert.equal(s.verbatim, false, '面积/area ⑨立项后须为映射（非 verbatim）');
  assert.equal(s.concept, 3043, '面积/area 须映射到独立概念 3043');
  assert.equal(lex.getId(s.concept).lemma_en, 'area_measure', '概念 3043 lemma_en 须为 area_measure');
  assert.equal(lex.getId(s.concept).lemma_zh, '面积', '概念 3043 lemma_zh 须为 面积');
}
// T27 治理不变式（第121轮迁移）：折/fold 已按一手引证（zdic「折叠 [fold]」）定向校正映射到早已存在的
// concept 1223（lemma_zh=折 lemma_en=fold），由 verbatim 守护升级为精确映射守护（钉死 concept id + lemma_en + lemma_zh，
// 非放宽，循 D1 全面 / ⑨面积 precedent）。折的 break/bend/discount 三义迪文确无对应概念 → 仍维持 verbatim（无证不立）。
{
  const e = data.entries.find((x) => x.surface === '折');
  assert(e, '缺词形 折');
  const s = e.senses.find((x) => x.sense_key === 'fold');
  assert(s, '缺义项 折/fold');
  assert.equal(s.verbatim, false, '折/fold T27校正后须为映射（非 verbatim）');
  assert.equal(s.concept, 1223, '折/fold 须映射到概念 1223');
  assert.equal(lex.getId(s.concept).lemma_en, 'fold', '概念 1223 lemma_en 须为 fold');
  assert.equal(lex.getId(s.concept).lemma_zh, '折', '概念 1223 lemma_zh 须为 折');
  // 折/bend round181 gapfill 复用 弯/bend(1181) 升级为映射（折 bend=弯转屈曲，语义匹配）；break/discount 仍 verbatim（holdout 冻结保护）。
  {
    const bs = e.senses.find((x) => x.sense_key === 'bend');
    assert(bs, '缺义项 折/bend');
    assert.equal(bs.verbatim, false, '折/bend gapfill 后须为映射（非 verbatim）');
    assert.equal(bs.concept, 1181, '折/bend 复用 弯/bend 概念 1181');
  }
  for (const key of ['break', 'discount']) {
    const vs = e.senses.find((x) => x.sense_key === key);
    assert(vs, '缺义项 折/' + key);
    assert.equal(vs.verbatim, true, '折/' + key + ' 须维持 verbatim（holdout 冻结保护，暂不升级）');
    assert.equal(vs.concept, null, '折/' + key + ' 禁止强映射到概念');
  }
}
// ⑩注水/inflate T36（round132）由 verbatim 守护升级为精确映射守护（钉死 concept id + lemma_en + lemma_zh，
// 循 ⑨面积/D1 全面 precedent，更强断言非放宽）：媒体级义项，definitionZh 内强制「非规范术语」边界声明，不得反推规范地位。
{
  const e = data.entries.find((x) => x.surface === '注水');
  assert(e, '缺词形 注水');
  const s = e.senses.find((x) => x.sense_key === 'inflate');
  assert(s, '缺义项 注水/inflate');
  assert.equal(s.verbatim, false, '注水/inflate T36 媒体级立项后须为映射（非 verbatim）');
  assert.equal(s.concept, 3045, '注水/inflate 须映射到虚增概念 3045');
  assert.equal(lex.getId(s.concept).lemma_en, 'xuzeng', '概念 3045 lemma_en 须为 xuzeng（拼音技术键）');
  assert.equal(lex.getId(s.concept).lemma_zh, '虚增', '概念 3045 lemma_zh 须为 虚增');
  assert.ok(s.definitionZh.includes('非规范术语'), '注水/inflate 须含强制非规范术语边界声明');
}
// ⑧人口/population T37（round133）由 verbatim 升级为精确映射守护（钉死 concept id + lemma_en + lemma_zh，循 ⑨面积 precedent，更强非放宽）：
// 单义多字词安全映射，权威定义=南京统计局《主要统计指标解释》「人口数」+国家统计局常住人口口径。
{
  const e = data.entries.find((x) => x.surface === '人口');
  assert(e, '缺词形 人口');
  const s = e.senses.find((x) => x.sense_key === 'population');
  assert(s, '缺义项 人口/population');
  assert.equal(s.verbatim, false, '人口/population T37 立项后须为映射（非 verbatim）');
  assert.equal(s.concept, 3046, '人口/population 须映射到人口概念 3046');
  assert.equal(lex.getId(s.concept).lemma_en, 'renkou', '概念 3046 lemma_en 须为 renkou（拼音技术键）');
  assert.equal(lex.getId(s.concept).lemma_zh, '人口', '概念 3046 lemma_zh 须为 人口');
}
console.log(`中文义项候选数据门禁：${data.entries.length} 词形 / ${totalSenses} 义项（映射 ${mapped} / verbatim ${verbatim} / 近似 ${approx}），concept 全部真实存在；⑨面积/⑩注水/⑧人口已立项映射（守护钉死）；无语义批准`);