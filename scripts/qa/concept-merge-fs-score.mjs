// concept-merge-fs-score.mjs —— Fellegi-Sunter 式证据分（round269 方案 S2）。
//
//   node scripts/qa/concept-merge-fs-score.mjs
//
// 对合并对按字段比较模式算证据权重 W = Σ ln(m_i/u_i)（m=模式在已合并组的频率，
// u=在未合并组的频率，Laplace 平滑），标注来自既有裁定（46 合并 / 166+ 未合并）。
// 用途：① 复核既有合并的证据强度分布；② 给 132 uncertain 链接对排人工抽查优先级。
// 不产生新裁定（semanticApproval=false）。数学：Neyman-Pearson 似然比最优性，
// M1-M4 硬门是 W 的 ∞ 权退化特例（见 docs/QUALITY-AUDIT-ROUND269.md 三节 S2）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const roots = new Map(read('data/roots.json').map((r) => [r.id, r]));
const refsByConcept = new Map();
for (const f of ['data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json']) {
  for (const e of read(f).entries) for (const s of e.senses || []) {
    if (s.concept == null) continue;
    if (!refsByConcept.has(s.concept)) refsByConcept.set(s.concept, []);
    const arr = refsByConcept.get(s.concept);
    const id = e.surface + '#' + s.sense_key;
    if (!arr.some((x) => x.id === id)) arr.push({ id, def: s.definitionZh || '' });
  }
}
function defsOf(cid) {
  const r = roots.get(cid);
  const out = [];
  if (r && r.grounding && r.grounding.chainExcerpt) out.push(r.grounding.chainExcerpt);
  for (const x of (refsByConcept.get(cid) || [])) if (x.def && !out.includes(x.def)) out.push(x.def);
  return out;
}
function bigrams(t) { const s = String(t || '').replace(/[\s，。、；：？！（）《》「」·,.:;?!"'()]/g, ''); const out = new Set(); for (let i = 0; i < s.length - 1; i += 1) out.add(s.slice(i, i + 2)); return out; }
function coverSim(a, b) {
  const A = bigrams(a), B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const t of A) if (B.has(t)) inter += 1;
  return inter / Math.min(A.size, B.size);
}
function pairFeatures(a, b) {
  const A = roots.get(a), B = roots.get(b);
  const alA = (A && A.alignment) || {}, alB = (B && B.alignment) || {};
  const da = defsOf(a), db = defsOf(b);
  let best = 0;
  for (const x of da) for (const y of db) best = Math.max(best, coverSim(x, y));
  return {
    sameField: alA.field_en && alA.field_en === alB.field_en ? 1 : 0,
    sameBfo: alA.bfo_type && alA.bfo_type === alB.bfo_type ? 1 : 0,
    defHigh: best >= 0.5 ? 1 : 0,
    defMid: best >= 0.25 && best < 0.5 ? 1 : 0,
  };
}

// 标注组：merged（台账）vs notMerged（proofs skip）
const merged = (read('data/zh-concept-merged.json').merged || []).map((m) => ({ a: m.keepId, b: m.dropId }));
const P = read('tmp/mimo-p1-work/concept-merge-proofs.json');
const notMerged = (P.proofs || []).filter((x) => x.verdict === 'skip' && x.conceptA != null).map((x) => ({ a: x.conceptA, b: x.conceptB, surface: x.surface }));
console.log('标注组: merged', merged.length, '｜notMerged', notMerged.length);

const FEATS = ['sameField', 'sameBfo', 'defHigh', 'defMid'];
function freqs(group) {
  const f = {};
  for (const k of FEATS) f[k] = 0;
  for (const p of group) {
    const ft = pairFeatures(p.a, p.b);
    for (const k of FEATS) f[k] += ft[k] || 0;
  }
  return f;
}
const fm = freqs(merged), fu = freqs(notMerged);
const nm = merged.length, nu = notMerged.length;
// Laplace 平滑的 m/u（模式概率）
const weights = {};
for (const k of FEATS) {
  const m = (fm[k] + 1) / (nm + 2), u = (fu[k] + 1) / (nu + 2);
  weights[k] = { m: Math.round(m * 1000) / 1000, u: Math.round(u * 1000) / 1000, w: Math.round(Math.log(m / u) * 1000) / 1000, wNeg: Math.round(Math.log((1 - m) / (1 - u)) * 1000) / 1000 };
}
console.log('特征权重（ln m/u）:', JSON.stringify(weights));

function scorePair(p) {
  const ft = pairFeatures(p.a, p.b);
  let W = 0;
  for (const k of FEATS) W += ft[k] ? weights[k].w : weights[k].wNeg;
  return { W: Math.round(W * 1000) / 1000, ft };
}
const mergedScored = merged.map((p) => scorePair(p));
const notScored = notMerged.map((p) => ({ ...p, ...scorePair(p) }));
const sep = (arr) => { const xs = arr.map((x) => x.W).sort((a, b) => a - b); return { min: xs[0], med: xs[Math.floor(xs.length / 2)], max: xs[xs.length - 1] }; };
console.log('W 分布 merged:', JSON.stringify(sep(mergedScored)), '｜notMerged:', JSON.stringify(sep(notScored)));

// uncertain 链接对的证据排序（人工抽查优先级）
const links = fs.existsSync(path.join(ROOT, 'data/zh-concept-links.json')) ? read('data/zh-concept-links.json').links || [] : [];
const uncertain = links.filter((l) => l.relation === 'uncertain').map((l) => ({ surface: l.surface, a: l.a, b: l.b, votes: l.votes, ...scorePair(l) }));
uncertain.sort((x, y) => y.W - x.W);
const out = {
  semanticApproval: false,
  role: 'Fellegi-Sunter 式证据分（标注=既有裁定；排序人工抽查，不产生新裁定）',
  method: 'W = Σ ln(m_i/u_i)（Laplace 平滑；m/u 来自 merged/notMerged 组特征频率）；NP 最优性见 QUALITY-AUDIT-ROUND269 三节 S2',
  weights,
  distributions: { merged: sep(mergedScored), notMerged: sep(notScored) },
  uncertainRanked: uncertain,
};
fs.writeFileSync(path.join(ROOT, 'tmp/concept-merge-fs-score.json'), JSON.stringify(out, null, 1) + '\n');
console.log('uncertain 前 8（人工抽查优先）:');
for (const u of uncertain.slice(0, 8)) console.log('  ', (u.surface || '?').padEnd(8), 'W=' + u.W, JSON.stringify(u.votes));
console.log('已写 tmp/concept-merge-fs-score.json');
