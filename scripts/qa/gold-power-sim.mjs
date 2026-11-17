// 决策6（第113轮自行裁定）：满量 gold 投入的功率定标 + 样本量诚实校正。
//
// 背景（agentGOLD findings §2.1，本地计算已验证）：原目标"n≥600 达 bootstrap 95% CI 半宽 ±3pp"
//   内部不一致——p≈0.55 下 n=600 实得 ≈±4pp；±3pp 需 n≈1057（p=0.55）/1068（p=0.5 最坏情形）。
//   FPC 只有在候选总体 N≈1388 时才把 n 压到 600；大句池下 FPC 几乎不省力。
//
// 本脚本用**项目实际 LCG bootstrap 流程**（与 sense-gold.bootstrapCI / backfill-eval-ci 同算法）
//   做功率模拟：给定 (n, p)，模拟 gold 集→重采样 percentile CI→半宽分布，定标真实所需 n，
//   而非仅信 Wald 解析公式。附 Cochran/FPC 解析参照与聚类（设计效应）稳健重采样选项。
//
// 机械统计，不冒充语义批准；semanticApproval=false。不产出 gold 数据，只产出定标证据。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const here = (f) => new URL(f, import.meta.url);
const Z95 = 1.959964;

/** 确定性 LCG（与 backfill-eval-ci.bootstrapF1CI / sense-gold.bootstrapCI 同算法）。 */
export function makeLcg(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; };
}

/** Cochran 无限总体比例样本量 n0 = z²·p(1−p)/E²（向上取整）。 */
export function cochranN0(p, E, z = Z95) {
  return Math.ceil((z * z * p * (1 - p)) / (E * E));
}

/** 有限总体校正 n = n0 / [1 + (n0−1)/N]（向上取整）。 */
export function fpc(n0, N) {
  return Math.ceil(n0 / (1 + (n0 - 1) / N));
}

/** Wald 解析半宽 E = z·sqrt(p(1−p)/n)（参照，非项目 bootstrap 口径）。 */
export function waldHalfwidth(n, p, z = Z95) {
  return n === 0 ? 0 : z * Math.sqrt((p * (1 - p)) / n);
}

/**
 * 功率模拟：给定名义 n 与真实比例 p，模拟 nSim 个 gold 集，每个做 nResamples 次 percentile
 * bootstrap，记录半宽分布。clusterSize>1 时按簇（表层/概念聚类）整块重采样；icc>0 时引入
 * 簇内相关（簇级概率扰动），反映设计效应——同表层/概念的多条 gold 相关会放宽有效 CI。
 * 返回 {n, p, nSim, nResamples, clusterSize, icc, medianHalfwidth, meanHalfwidth, p10, p90, wald}。
 */
export function simProportionHalfwidth(n, p, opts = {}) {
  const nSim = Math.max(1, opts.nSim ?? 50);
  const nResamples = Math.max(1, opts.nResamples ?? 400);
  const level = opts.level ?? 0.95;
  const clusterSize = Math.max(1, opts.clusterSize ?? 1);
  const icc = Math.min(0.95, Math.max(0, opts.icc ?? 0));
  const next = makeLcg(opts.seed ?? 1);
  const alpha = (1 - level) / 2;
  const halfwidths = [];
  const nClusters = Math.ceil(n / clusterSize);
  const spread = Math.sqrt(icc * p * (1 - p)); // 簇级概率扰动幅度（诱导簇内相关）
  for (let s = 0; s < nSim; s += 1) {
    // 模拟一个 gold 集：n 条 Bernoulli，按簇记录成功数；icc>0 时簇内共享扰动概率。
    const clusterSucc = [];
    let total = 0;
    for (let c = 0; c < nClusters; c += 1) {
      const size = Math.min(clusterSize, n - c * clusterSize);
      const pc = spread === 0 ? p : Math.min(1, Math.max(0, p + (next() - 0.5) * 2 * spread));
      let k = 0;
      for (let i = 0; i < size; i += 1) if (next() < pc) k += 1;
      clusterSucc.push({ size, k });
      total += k;
    }
    const phat = total / n;
    // bootstrap：按簇有放回重采样 nClusters 个簇，重算比例。
    const props = [];
    for (let b = 0; b < nResamples; b += 1) {
      let succ = 0, cnt = 0;
      for (let c = 0; c < nClusters; c += 1) {
        const cl = clusterSucc[Math.floor(next() * nClusters)];
        succ += cl.k; cnt += cl.size;
      }
      props.push(cnt === 0 ? 0 : succ / cnt);
    }
    props.sort((a, b) => a - b);
    const lo = props[Math.max(0, Math.floor(alpha * nResamples))];
    const hi = props[Math.min(nResamples - 1, Math.floor((1 - alpha) * nResamples))];
    halfwidths.push((hi - lo) / 2);
  }
  halfwidths.sort((a, b) => a - b);
  const mean = halfwidths.reduce((a, b) => a + b, 0) / halfwidths.length;
  const q = (f) => halfwidths[Math.min(halfwidths.length - 1, Math.floor(f * halfwidths.length))];
  return {
    n, p, nSim, nResamples, clusterSize, icc,
    medianHalfwidth: Number(q(0.5).toFixed(4)),
    meanHalfwidth: Number(mean.toFixed(4)),
    p10: Number(q(0.1).toFixed(4)),
    p90: Number(q(0.9).toFixed(4)),
    wald: Number(waldHalfwidth(n, p).toFixed(4)),
    pointPhat: Number(phatOf(n, p, opts.seed ?? 1).toFixed(4)),
  };
}

// 代表性 gold 集的实现比例（供报告参照；与模拟同种子首集一致口径）。
function phatOf(n, p, seed) {
  const next = makeLcg(seed);
  let k = 0;
  for (let i = 0; i < n; i += 1) if (next() < p) k += 1;
  return n === 0 ? 0 : k / n;
}

/** 全网格功率定标 + Cochran/FPC 解析参照。 */
export function goldPowerSim(opts = {}) {
  const ns = opts.ns ?? [318, 600, 800, 1057, 1068];
  // D1（第113轮）：基线义项级 accuracy 0.5566→0.5472，默认场景比例同步当前基线。
  // （zh-gold-power-sim 的 cochranN0(0.5566,…)===1054 是 agentGOLD 交叉验证的公式定值向量，保留不动。）
  const ps = opts.ps ?? [0.5, 0.55, 0.5472];
  const grid = [];
  for (const n of ns) for (const p of ps) grid.push(simProportionHalfwidth(n, p, opts));
  const cochran = {
    E003: ps.map((p) => ({ p, n0: cochranN0(p, 0.03) })),
    E004: ps.map((p) => ({ p, n0: cochranN0(p, 0.04) })),
    fpcForN600atE003: (() => {
      const n0 = cochranN0(0.55, 0.03);
      // 反解使 FPC 后 n=600 的总体 N：n0/(1+(n0-1)/N)=600 → N=(n0-1)/(n0/600-1)
      const N = (n0 - 1) / (n0 / 600 - 1);
      return { n0, targetN: 600, requiredPopulationN: Math.ceil(N) };
    })(),
    fpcTable: [1000, 1500, 2000, 3000, 5000, 10000, 100000].map((N) => ({ N, n: fpc(cochranN0(0.55, 0.03), N) })),
  };
  return {
    semanticApproval: false,
    role: '决策6 gold 功率定标（项目 LCG bootstrap 口径）+ 样本量诚实校正',
    z95: Z95,
    method: 'percentile bootstrap，按簇重采样（clusterSize=1 为独立同分布；>1 反映设计效应）',
    grid, cochran,
    headline: 'n=600 实得 ≈±4pp（非 ±3pp）；±3pp 需 n≈1057(p=0.55)/1068(p=0.5)；FPC 仅当候选总体 N≈1388 时把 n 压到 600。',
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = goldPowerSim({ nSim: 50, nResamples: 400, seed: 1 });
  const outDir = here('../../tmp/research-20261117/round113-decisions/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('gold-power-sim.json', outDir), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('功率定标网格（median 半宽）：');
  for (const g of report.grid) console.log(`  n=${g.n} p=${g.p} → ±${(g.medianHalfwidth * 100).toFixed(2)}pp (Wald ±${(g.wald * 100).toFixed(2)}pp)`);
  console.log('Cochran ±3pp n0:', JSON.stringify(report.cochran.E003));
  console.log('FPC 使 n=600 达 ±3pp 所需总体 N≈', report.cochran.fpcForN600atE003.requiredPopulationN);
}