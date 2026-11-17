// 决策6（第113轮自行裁定）：标注者间一致性（ITA）门禁——Krippendorff α（名义尺度）。
//
// 选定 gold 投入管线："模型起草 → 双标注/专家裁决 → 报告 α（含 bootstrap CI）→ 阈值裁定"。
//   agentGOLD findings §2.4：α≥0.800 可靠（可发布）、0.667–0.800 试探（待审）、<0.667 弃用/复审粒度。
//   粒度（而非数量）是可靠性主要瓶颈（Brown 2010 / OntoNotes 90%）；α 不足→复审概念粒度或回退 verbatim。
//
// 本模块是**机械统计**：支持多标注者、缺失值、名义类别；不冒充语义批准（semanticApproval=false）。
//   α 只度量标注者一致程度，不证明义项映射正确；发布仍需代批/人工签署（引证纪律）。
import { makeLcg } from './gold-power-sim.mjs';

/**
 * Krippendorff α（名义尺度 δ：同类=0，异类=1）。
 * annotations: 单元数组，每单元 = 各标注者评分数组（null/undefined=缺失，跳过）。
 * 返回 {alpha, nUnits, nPaired, categories, observedDisagreement, expectedDisagreement}。
 * 约定：仅 1 个类别（无期望分歧 Dc=0）→ α=1；无可用配对 → α=null（不可计算）。
 */
export function krippendorffAlphaNominal(annotations) {
  const units = (annotations || []).map((u) => (Array.isArray(u) ? u.filter((x) => x !== null && x !== undefined) : []));
  const catSet = new Set();
  for (const u of units) for (const v of u) catSet.add(v);
  const categories = [...catSet];
  const idx = new Map(categories.map((c, i) => [c, i]));
  const K = categories.length;
  // 重合矩阵 o_ck：每单元 m 个有效值，有序对 (i,j) i≠j 各计 1/(m-1)。
  const o = Array.from({ length: K }, () => new Array(K).fill(0));
  let nUnitsUsed = 0;
  for (const u of units) {
    const m = u.length;
    if (m < 2) continue;
    nUnitsUsed += 1;
    const w = 1 / (m - 1);
    for (let i = 0; i < m; i += 1) {
      for (let j = 0; j < m; j += 1) {
        if (i === j) continue;
        o[idx.get(u[i])][idx.get(u[j])] += w;
      }
    }
  }
  const nc = o.map((row) => row.reduce((a, b) => a + b, 0));
  const n = nc.reduce((a, b) => a + b, 0);
  if (n === 0 || K === 0) return { alpha: null, nUnits: nUnitsUsed, nPaired: 0, categories, observedDisagreement: null, expectedDisagreement: null };
  let offO = 0;
  for (let c = 0; c < K; c += 1) for (let k = 0; k < K; k += 1) if (c !== k) offO += o[c][k];
  const Do = offO / n;
  if (K === 1) return { alpha: 1, nUnits: nUnitsUsed, nPaired: n, categories, observedDisagreement: 0, expectedDisagreement: 0 };
  let offN = 0;
  for (let c = 0; c < K; c += 1) for (let k = 0; k < K; k += 1) if (c !== k) offN += nc[c] * nc[k];
  const Dc = offN / (n * (n - 1));
  const alpha = Dc === 0 ? 1 : 1 - Do / Dc;
  return {
    alpha: Number(alpha.toFixed(4)), nUnits: nUnitsUsed, nPaired: Number(n.toFixed(4)),
    categories, observedDisagreement: Number(Do.toFixed(4)), expectedDisagreement: Number(Dc.toFixed(4)),
  };
}

/** α 的 percentile bootstrap CI（按单元重采样，确定性 LCG）。 */
export function alphaBootstrapCI(annotations, opts = {}) {
  const nResamples = Math.max(1, opts.nResamples ?? 2000);
  const level = opts.level ?? 0.95;
  const next = makeLcg(opts.seed ?? 1);
  const units = annotations || [];
  const n = units.length;
  const point = krippendorffAlphaNominal(units).alpha;
  if (n === 0 || point === null) return { point: null, lo: null, hi: null, level, nResamples, n };
  const alphas = [];
  for (let b = 0; b < nResamples; b += 1) {
    const sample = [];
    for (let i = 0; i < n; i += 1) sample.push(units[Math.floor(next() * n)]);
    const a = krippendorffAlphaNominal(sample).alpha;
    if (a !== null) alphas.push(a);
  }
  if (alphas.length === 0) return { point, lo: null, hi: null, level, nResamples, n };
  alphas.sort((a, b) => a - b);
  const alpha = (1 - level) / 2;
  const lo = alphas[Math.max(0, Math.floor(alpha * alphas.length))];
  const hi = alphas[Math.min(alphas.length - 1, Math.floor((1 - alpha) * alphas.length))];
  return { point, lo: Number(lo.toFixed(4)), hi: Number(hi.toFixed(4)), level, nResamples, n };
}

/**
 * 发布阈值裁定（agentGOLD §2.4 / Krippendorff 2004）：
 *   α≥0.800 → publishable；0.667≤α<0.800 → tentative（待审）；α<0.667 → review（复审粒度/回退 verbatim）。
 *   α=null（不可计算）→ insufficient。semanticApproval 恒 false（一致≠正确，发布仍需签署）。
 */
export function agreementVerdict(alpha) {
  if (alpha === null || alpha === undefined) return { verdict: 'insufficient', publishable: false, semanticApproval: false };
  if (alpha >= 0.8) return { verdict: 'publishable', publishable: true, semanticApproval: false };
  if (alpha >= 0.667) return { verdict: 'tentative', publishable: false, semanticApproval: false };
  return { verdict: 'review', publishable: false, semanticApproval: false };
}