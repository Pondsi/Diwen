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
};
fs.writeFileSync(path.join(ROOT, 'tmp', 'relation-calibration.json'), JSON.stringify(result, null, 1) + '\n');
console.log('已写 tmp/relation-calibration.json');
