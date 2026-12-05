// judge-wmv.mjs —— 裁判校准加权多数（round269 方案 S1）。
//
//   node scripts/qa/judge-wmv.mjs
//
// 从已存档票面（合并审计 / 五裁判终裁）无标注估计各裁判可靠度，回放对比
// 「无权多数 vs 加权多数」。数学依据 docs/QUALITY-AUDIT-ROUND269.md 三节 S1：
//   二元判据下 P(agree_ij) = p_i p_j + (1-p_i)(1-p_j)
//   => B_ij := 2*A_ij - 1 = q_i q_j（q_i = 2p_i-1），B 为秩 1 矩阵
//   幂迭代取主特征向量得 q̂_i，p̂_i = (1+q̂_i)/2，权重 w_i = ln(p̂_i/(1-p̂_i))
//   （Neyman-Pearson 对数几率，条件独立下最优加权）。
// semanticApproval=false；只读票面，不改任何判定。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

// 2) 一致矩阵 -> 秩 1 分解（幂迭代，零依赖）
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
    // 键序对称查找（a<b 时存过 k=a|b；b>a 的反向也认）——曾因只查单序把矩阵填成上三角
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
// 主估计（稳健）：留一多数一致率——裁判 i 与「其余裁判严格多数」的逐项一致率。
// 修正两处统计缺陷（round269 复核）：
//   ① 平局不计入：其余裁判 2:2 平局时「多数」无定义，旧 tie-break 会系统性惩罚与平局侧
//     相反的裁判（gemma3 p̂ 曾被压到 0.25 的伪信号）；
//   ② 小样本不估权：共票 n<10 的裁判给 w=0（无权），可靠度只报点估计与样本量。
const pEst = new Map(), nEst = new Map();
for (const j of judges) {
  let hit = 0, tot = 0;
  for (const it of items) {
    if (!(j in it.votes)) continue;
    const others = Object.entries(it.votes).filter(([k]) => k !== j);
    if (others.length < 1) continue; // 至少一个他票（单他票时其票即参照，无平局问题）
    const sum = others.reduce((s, [, x]) => s + x, 0);
    if (others.length >= 2 && sum * 2 === others.length) continue; // 多他票平局弃权
    const maj = sum * 2 > others.length ? 1 : 0;
    hit += it.votes[j] === maj ? 1 : 0;
    tot += 1;
  }
  pEst.set(j, tot ? hit / tot : 0.5);
  nEst.set(j, tot);
}
const MIN_N = 10;
const calib = judges.map((j) => {
  const p = pEst.get(j) ?? 0.5;
  const n = nEst.get(j) || 0;
  return {
    judge: j,
    n,
    p: Math.round(p * 1000) / 1000,
    weight: n >= MIN_N ? Math.round(Math.log(Math.max(1e-6, p) / Math.max(1e-6, 1 - p)) * 1000) / 1000 : 0,
    rank1Q: (rank1.find((r) => r.judge === j) || {}).q,
  };
});

// 3) 回放：无权多数 vs 加权多数
let flips = 0, same = 0;
const details = [];
for (const it of items) {
  let ws = 0, un = 0, wabs = 0;
  for (const [j, x] of Object.entries(it.votes)) {
    const c = calib.find((cc) => cc.judge === j);
    const w = c ? c.weight : 0;
    ws += w * (x ? 1 : -1);
    wabs += Math.abs(w);
    un += x ? 1 : -1;
  }
  const wv = wabs === 0 ? (un > 0 ? 1 : 0) : (ws > 0 ? 1 : 0); // 全零权重（校准未就绪）回退无权
  const uv = un > 0 ? 1 : 0;
  if (wv !== uv) { flips += 1; if (details.length < 8) details.push({ id: it.id, unweighted: uv, weighted: wv }); }
  else same += 1;
}
const out = {
  semanticApproval: false,
  role: '裁判校准加权多数（秩1分解无标注估计；数学见 docs/QUALITY-AUDIT-ROUND269.md 三节 S1）',
  method: 'B_ij=2A_ij-1=q_i q_j 幂迭代 -> p̂_i=(1+q̂_i)/2 -> w_i=ln(p̂_i/(1-p̂_i))',
  items: items.length,
  judges: calib,
  replay: { items: items.length, flips, same, sampleFlips: details },
};
fs.writeFileSync(path.join(ROOT, 'tmp/judge-wmv.json'), JSON.stringify(out, null, 1) + '\n');
console.log('可靠度估计（留一严格多数一致率，n<10 不估权）:');
for (const c of [...calib].sort((a, b) => b.p - a.p)) console.log('  ', c.judge.padEnd(20), 'p̂=' + c.p, 'n=' + String(c.n).padStart(3), 'w=' + c.weight, 'rank1q=' + c.rank1Q);
console.log('回放:', items.length, '项｜加权翻转无权多数', flips, '项｜一致', same);
if (details.length) console.log('翻转样例:', JSON.stringify(details));
console.log('已写 tmp/judge-wmv.json');

