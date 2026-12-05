// wmv-vote.mjs —— 校准加权多数投票的共用库（round270 固化，供终裁/链接定型等裁定脚本复用）。
//
// 权重语义（相对 round269 的收紧，教训见 HANDOVER-ROUND269 §七）：
//   1) 校准裁判（共票 n≥MIN_N）：w = ln(p̂/(1-p̂))（Neyman-Pearson 对数几率）；
//   2) 未校准裁判（n<MIN_N）：经验贝叶斯收缩 p̃ = (n·p̂ + k·p0)/(n + k)，k=10、p0=0.8
//      ——「未知可靠度 ≠ 零影响」。round269 给 w=0 会把 5 人面板缩成 2 人，是错误先验；
//   3) 全体未校准：退化 w=1（纯无权多数）。
// 二元判定用二元加权多数；多类（关系类型）用类加权得分 argmax，平局返回 'tie'。
// semanticApproval=false；本库只做计票，不做语义批准。
export const MIN_N = 10;
export const SHRINK_K = 10;
export const SHRINK_P0 = 0.8;

/** 留一严格多数一致率（平局弃权；单他票以该票为参照）。返回 Map judge -> {p, n}。 */
export function leaveOneOutEstimate(items) {
  const judges = [...new Set(items.flatMap((it) => Object.keys(it.votes || {})))];
  const out = new Map();
  for (const j of judges) {
    let hit = 0, tot = 0;
    for (const it of items) {
      const votes = it.votes || {};
      if (!(j in votes)) continue;
      const others = Object.entries(votes).filter(([k]) => k !== j);
      if (others.length < 1) continue;
      const sum = others.reduce((s, [, x]) => s + x, 0);
      if (others.length >= 2 && sum * 2 === others.length) continue;
      const maj = sum * 2 > others.length ? 1 : 0;
      hit += votes[j] === maj ? 1 : 0;
      tot += 1;
    }
    out.set(j, { p: tot ? hit / tot : 0.5, n: tot });
  }
  return out;
}

/** 由 {p,n} 估计得投票权重表 Map judge -> w。 */
export function resolveWeights(estimates) {
  const calibrated = [];
  for (const { p, n } of estimates.values()) {
    if (n >= MIN_N) {
      const pc = Math.min(0.999, Math.max(0.001, p));
      calibrated.push(Math.log(pc / (1 - pc)));
    }
  }
  const w = new Map();
  for (const [j, { p, n }] of estimates) {
    if (n >= MIN_N) {
      const pc = Math.min(0.999, Math.max(0.001, p));
      w.set(j, Math.log(pc / (1 - pc)));
    } else {
      const pt = (n * p + SHRINK_K * SHRINK_P0) / (n + SHRINK_K);
      const pc = Math.min(0.999, Math.max(0.001, pt));
      w.set(j, Math.log(pc / (1 - pc)));
    }
  }
  if (!calibrated.length) for (const j of estimates.keys()) w.set(j, 1); // 全体未校准 → 无权多数
  return w;
}

/**
 * 二元加权多数：votes judge->0|1（或 boolean / {covered:boolean}），weights judge->w。
 * 返回 0|1；全零权或无票时回退无权多数；严格平局回退无权再平局返回 0。
 */
export function binaryMajority(votesRaw, weights) {
  const votes = {};
  for (const [j, v] of Object.entries(votesRaw || {})) {
    const val = v && typeof v === 'object' ? v.covered : v;
    if (typeof val === 'boolean') votes[j] = val ? 1 : 0;
    else if (val === 0 || val === 1) votes[j] = val;
  }
  let ws = 0, un = 0, wabs = 0;
  for (const [j, x] of Object.entries(votes)) {
    const w = weights.get ? weights.get(j) : weights[j];
    const ww = typeof w === 'number' && Number.isFinite(w) ? w : 0;
    ws += ww * (x ? 1 : -1);
    wabs += Math.abs(ww);
    un += x ? 1 : -1;
  }
  if (un === 0) return 0;
  if (wabs === 0) return un > 0 ? 1 : 0;
  return ws > 0 ? 1 : 0;
}

/**
 * 多类加权多数：votes judge->className，weights judge->w，classes 合法类集合。
 * 返回得票类或 'tie'；全零权回退无权计票。
 */
export function classMajority(votesRaw, weights, classes) {
  const votes = {};
  for (const [j, v] of Object.entries(votesRaw || {})) {
    if (classes.includes(v)) votes[j] = v;
  }
  const keys = Object.keys(votes);
  if (!keys.length) return 'tie';
  const score = new Map(classes.map((c) => [c, 0]));
  let wabs = 0, unScore = new Map(classes.map((c) => [c, 0]));
  for (const [j, c] of Object.entries(votes)) {
    const w = weights.get ? weights.get(j) : weights[j];
    const ww = typeof w === 'number' && Number.isFinite(w) ? w : 0;
    score.set(c, score.get(c) + ww);
    wabs += Math.abs(ww);
    unScore.set(c, unScore.get(c) + 1);
  }
  const use = wabs === 0 ? unScore : score;
  let best = null, bestV = -Infinity, second = -Infinity;
  for (const [c, v] of use) {
    if (v > bestV) { second = bestV; bestV = v; best = c; }
    else if (v > second) second = v;
  }
  if (best === null || bestV === 0) return 'tie';
  if (bestV === second) return 'tie';
  return best;
}
