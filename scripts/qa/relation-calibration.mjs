// relation-calibration.mjs —— 关系类裁判代理校准（round271，处置 round270 §六.2 可选项）。
//
//   node scripts/qa/relation-calibration.mjs
//
// 参照系 = mimo-synthesis 精读裁定标签（87 对）+ 双族同判 35 对（强标签）。
// 对每个裁判计算：与参照系的一致率、混淆方向（哪两类易混）。
// ⚠ 代理校准而非人工金标——synthesis 本身是模型判断，只作先验参考；
//   真金标仍需人工标注（若将来拿到，可直接替换成金标重算权重）。
// semanticApproval=false；只读。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const CLASSES = ['narrower-a', 'narrower-b', 'overlap', 'distinct'];

const links = read('data/zh-concept-links.json').links || [];
// 参照标签：tier=mimo-synthesis（87）或 unanimous2（35 双族同判）
const refs = [];
for (const l of links) {
  const tier = (l.adjudicated && l.adjudicated.tier) || (l.relation !== 'uncertain' ? 'unanimous2' : 'none');
  if (tier === 'mimo-synthesis' || tier === 'unanimous2' || tier === 'majority3' || tier === 'plurality+FS') {
    refs.push({ key: l.surface + '@' + l.a + '@' + l.b, label: l.relation, tier, votes: l.votes || {} });
  }
}
console.log('参照标签:', refs.length, '（tier 分布:', JSON.stringify(refs.reduce((m, r) => ((m[r.tier] = (m[r.tier] || 0) + 1), m), {})), '）');

const judges = [...new Set(refs.flatMap((r) => Object.keys(r.votes)))];
const out = [];
for (const j of judges) {
  let n = 0, hit = 0;
  const conf = {}; // "true->pred" -> count
  for (const r of refs) {
    const v = r.votes[j];
    if (!CLASSES.includes(v)) continue;
    n += 1;
    if (v === r.label) hit += 1;
    else conf[r.label + '->' + v] = (conf[r.label + '->' + v] || 0) + 1;
  }
  const topConf = Object.entries(conf).sort((a, b) => b[1] - a[1]).slice(0, 5);
  out.push({
    judge: j,
    n,
    agree: n ? Math.round(hit / n * 1000) / 1000 : null,
    topConfusions: topConf.map(([k, c]) => ({ pair: k, count: c })),
  });
}
out.sort((a, b) => (b.agree ?? -1) - (a.agree ?? -1));
for (const o of out) console.log(o.judge.padEnd(20), 'n=' + String(o.n).padStart(3), 'agree=' + o.agree, '易混:', o.topConfusions.map((c) => c.pair + '×' + c.count).join(' '));

const result = {
  semanticApproval: false,
  role: '关系类裁判代理校准（参照系=mimo-synthesis 精读+双族同判；非人工金标，仅供先验参考）',
  caveat: 'synthesis 本身是模型判断；真金标需人工标注后可直接替换重算',
  refs: refs.length,
  judges: out,
  // round272 可选项处置：画像→面板使用指引（下次关系类面板直接消费；真金标到位后升级参照系重算）
  guidance: {
    gemma3: 'narrower-a 先验显著（agree≈0.20，误投集中在 narrower-a）——其 narrower-a 票不得单独定型，必须有第二裁判同向；方向类（narrower-a/b）票尤其要交叉核。',
    'qwen3:8b': 'narrower-b→narrower-a 方向混淆高频——方向票需做「定义含关系」抽查（谁是谁的子类）再计数。',
    lfm3: '偏 distinct（overlap/narrower 常判 distinct）——其 distinct 票与他票分歧时降权参考。',
    'mimo-v2.6-flash': '与 synthesis 同向率最高（0.58+）且混淆谱最均衡——关系类首选首裁。',
    'qwen3.8-27b': '总体可用（0.58），overlap→distinct 略多——分歧时可作第三参考。',
    usage: '面板计票仍用无权多数为主（关系类权重需真金标）；本画像只作「异常票识别 + 方向抽查」的校验层，不进计票权重。',
  },
};
fs.writeFileSync(path.join(ROOT, 'tmp', 'relation-calibration.json'), JSON.stringify(result, null, 1) + '\n');
console.log('已写 tmp/relation-calibration.json');
