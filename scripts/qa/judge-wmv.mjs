// judge-wmv.mjs —— 裁判校准加权多数（round269 方案 S1；round270 固化权重语义并扩到多类票面）。
//
//   node scripts/qa/judge-wmv.mjs
//
// 从已存档票面（合并审计 / 五裁判终裁 / 链接表）无标注估计各裁判可靠度，回放对比
// 「无权多数 vs 加权多数」。数学依据 docs/QUALITY-AUDIT-ROUND269.md 三节 S1：
//   二元判据下 P(agree_ij) = p_i p_j + (1-p_i)(1-p_j)
//   => B_ij := 2*A_ij - 1 = q_i q_j（q_i = 2p_i-1），B 为秩 1 矩阵
// 权重语义见 scripts/qa/wmv-vote.mjs（校准裁判用 NP 对数几率；未校准用经验贝叶斯收缩，
// 不再给 w=0——未知可靠度≠零影响，round269 的 w=0 会把 5 人面板缩成 2 人）。
// semanticApproval=false；只读票面，不改任何判定。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leaveOneOutEstimate, resolveWeights, binaryMajority, classMajority, MIN_N } from './wmv-vote.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// 1) 汇集二元票面（covered 布尔判定；≥2 票才入池）
const items = [];
function addBinary(id, votesRaw) {
  const votes = {};
  for (const [j, v] of Object.entries(votesRaw || {})) {
    const val = v && typeof v === 'object' ? v.covered : v;
    if (typeof val === 'boolean') votes[j] = val ? 1 : 0;
  }
  if (Object.keys(votes).length >= 2) items.push({ id, votes });
}
for (const [file, prefix] of [['tmp/concept-merge-audit.json', 'audit'], ['tmp/concept-merge-adjudicate.json', 'adj']]) {
  if (!fs.existsSync(path.join(ROOT, file))) continue;
  const doc = read(file);
  for (const r of doc.results || doc.verdicts || []) addBinary(prefix + ':' + (r.surface || ''), r.votes);
}
console.log('二元票面项:', items.length);

// 1b) 多类票面（链接关系类型；≥2 票才入池）——只回放，不参与二元可靠度估计
const LINK_CLASSES = ['narrower-a', 'narrower-b', 'overlap', 'distinct'];
const multiItems = [];
if (fs.existsSync(path.join(ROOT, 'data/zh-concept-links.json'))) {
  for (const l of read('data/zh-concept-links.json').links || []) {
    const votes = {};
    for (const [j, v] of Object.entries(l.votes || {})) if (LINK_CLASSES.includes(v)) votes[j] = v;
    if (Object.keys(votes).length >= 2) multiItems.push({ id: 'link:' + l.surface + '@' + l.a + '@' + l.b, votes, recorded: l.relation });
  }
}
console.log('多类票面项:', multiItems.length);

// 2) 一致矩阵 -> 秩 1 分解（幂迭代，零依赖）——交叉参照，主估计在留一法
const judges = [...new Set(items.flatMap((it) => Object.keys(it.votes)))];
if (judges.length < 3) { console.error('裁判数 <3，无法辨识可靠度'); process.exit(1); }
const SEP = '|';
const pairN = new Map(), pairA = new Map();
for (const it of items) {
  for (let a = 0; a < judges.length; a += 1) {
    for (let b = a + 1; b < judges.length; b += 1) {
      const i = judges[a], j = judges[b];
      if (!(i in it.votes) || !(j in it.votes)) continue;
      const k = i + SEP + j;
      pairN.set(k, (pairN.get(k) || 0) + 1);
      pairA.set(k, (pairA.get(k) || 0) + (it.votes[i] === it.votes[j] ? 1 : 0));
    }
  }
}
const n = judges.length;
const B = Array.from({ length: n }, () => Array(n).fill(0));
for (let a = 0; a < n; a += 1) {
  B[a][a] = 1;
  for (let b = 0; b < n; b += 1) {
    if (a === b) continue;
    // 键序对称查找（曾因只查单序把矩阵填成上三角）
    const k = judges[a] + SEP + judges[b], kr = judges[b] + SEP + judges[a];
    const cnt = (pairN.get(k) || 0) + (pairN.get(kr) || 0);
    const agree = (pairA.get(k) || 0) + (pairA.get(kr) || 0);
    B[a][b] = cnt >= 3 ? (2 * (agree / cnt) - 1) : 0;
  }
}
let v = Array(n).fill(1 / Math.sqrt(n));
for (let it = 0; it < 300; it += 1) {
  const w = Array.from({ length: n }, (_, i) => judges.reduce((s, _x, j) => s + B[i][j] * v[j], 0));
  const norm = Math.sqrt(w.reduce((s, x) => s + x * x, 0)) || 1;
  v = w.map((x) => x / norm);
}
if (v.reduce((s, x) => s + x, 0) < 0) v = v.map((x) => -x);
const rank1 = judges.map((j, i) => ({ judge: j, q: Math.round(Math.max(-0.999, Math.min(0.999, v[i])) * 1000) / 1000 }));

// 主估计：留一严格多数一致率（平局弃权）；权重经经验贝叶斯收缩（见 wmv-vote.mjs）
const estimates = leaveOneOutEstimate(items);
const weights = resolveWeights(estimates);
const calib = judges.map((j) => {
  const e = estimates.get(j) || { p: 0.5, n: 0 };
  return {
    judge: j,
    n: e.n,
    p: Math.round(e.p * 1000) / 1000,
    calibrated: e.n >= MIN_N,
    weight: Math.round((weights.get(j) ?? 1) * 1000) / 1000,
    rank1Q: (rank1.find((r) => r.judge === j) || {}).q,
  };
});

// 3) 二元回放：无权多数 vs 加权多数
let flips = 0, same = 0;
const details = [];
for (const it of items) {
  const wv = binaryMajority(it.votes, weights);
  const uv = binaryMajority(it.votes, new Map(judges.map((j) => [j, 1])));
  if (wv !== uv) { flips += 1; if (details.length < 8) details.push({ id: it.id, unweighted: uv, weighted: wv }); }
  else same += 1;
}
// 3b) 多类回放：记录的双族定型 vs 五类加权计票（链接定型脚本的预演）
let multiFlips = 0, multiSame = 0, multiTie = 0;
const multiDetails = [];
for (const it of multiItems) {
  const wv = classMajority(it.votes, weights, LINK_CLASSES);
  const uv = classMajority(it.votes, new Map(judges.map((j) => [j, 1])), LINK_CLASSES);
  if (wv === 'tie') multiTie += 1;
  if (wv !== uv) {
    multiFlips += 1;
    if (multiDetails.length < 8) multiDetails.push({ id: it.id, recorded: it.recorded, unweighted: uv, weighted: wv });
  } else multiSame += 1;
}

const out = {
  semanticApproval: false,
  role: '裁判校准加权多数（留一严格多数主估计 + 秩1分解交叉参照；round270 权重改为经验贝叶斯收缩，见 scripts/qa/wmv-vote.mjs）',
  method: 'p̂_i 留一严格多数一致率（平局弃权）→ w_i=ln(p̂/(1-p̂))；n<10 用 p̃=(n·p̂+10·0.8)/(n+10) 收缩；全未校准 w=1',
  items: items.length,
  multiItems: multiItems.length,
  judges: calib,
  replay: {
    items: items.length, flips, same, sampleFlips: details,
    multi: { items: multiItems.length, flips: multiFlips, same: multiSame, weightedTies: multiTie, sampleFlips: multiDetails },
  },
};
fs.writeFileSync(path.join(ROOT, 'tmp/judge-wmv.json'), JSON.stringify(out, null, 1) + '\n');
console.log('可靠度估计（留一严格多数一致率；n<' + MIN_N + ' 收缩权重）:');
for (const c of [...calib].sort((a, b) => b.p - a.p)) console.log('  ', c.judge.padEnd(20), 'p̂=' + c.p, 'n=' + String(c.n).padStart(3), 'w=' + c.weight, c.calibrated ? 'calibrated' : 'shrunk', 'rank1q=' + c.rank1Q);
console.log('二元回放:', items.length, '项｜加权翻转无权多数', flips, '项｜一致', same);
console.log('多类回放:', multiItems.length, '项｜加权翻转', multiFlips, '｜一致', multiSame, '｜加权平局', multiTie);
if (details.length) console.log('二元翻转样例:', JSON.stringify(details));
if (multiDetails.length) console.log('多类翻转样例:', JSON.stringify(multiDetails));
console.log('已写 tmp/judge-wmv.json');
