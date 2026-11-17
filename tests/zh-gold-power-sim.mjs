import assert from 'node:assert/strict';
import {
  makeLcg, cochranN0, fpc, waldHalfwidth, simProportionHalfwidth, goldPowerSim,
} from '../scripts/qa/gold-power-sim.mjs';

// 决策6（第113轮）gold 功率定标门禁：把"600⇒±3pp"的内部不一致变成机械可证校正。
// 验证 Cochran/FPC 解析参照 + 项目 LCG bootstrap 功率模拟 + 聚类设计效应。
// 机械统计，不冒充语义批准；semanticApproval=false。
let passed = 0;
const ok = () => { passed += 1; };
const SIM = { nSim: 30, nResamples: 300, seed: 1 };

// 1) Cochran n0 与 agentGOLD 本地计算一致（±3pp）
{
  assert.equal(cochranN0(0.5, 0.03), 1068);
  assert.equal(cochranN0(0.55, 0.03), 1057);
  assert.equal(cochranN0(0.5566, 0.03), 1054);
  // ±4pp 目标量显著更小
  assert.ok(cochranN0(0.5, 0.04) < cochranN0(0.5, 0.03));
  assert.equal(cochranN0(0.5, 0.04), 601);
  ok();
}

// 2) FPC：小总体省力，大总体趋近 n0；反解 N≈1388 使 n=600 达 ±3pp
{
  const n0 = cochranN0(0.55, 0.03);
  assert.equal(fpc(n0, 100000), 1046); // 大总体几乎不省（agentGOLD FPC 表 N=100000→1046）
  assert.ok(fpc(n0, 100000) <= n0 && fpc(n0, 100000) >= n0 * 0.98);
  assert.ok(fpc(n0, 1000) < n0);
  assert.ok(fpc(n0, 1500) > 600 && fpc(n0, 1500) < 700);
  const N = (n0 - 1) / (n0 / 600 - 1);
  assert.ok(Math.abs(N - 1388) <= 2, 'N≈1388, 实际 ' + N);
  ok();
}

// 3) Wald 半宽：n=600≈±4pp，随 n 单调下降；n=0 不崩
{
  assert.ok(Math.abs(waldHalfwidth(600, 0.5) - 0.04) < 0.001);
  assert.ok(waldHalfwidth(318, 0.5) > waldHalfwidth(600, 0.5));
  assert.ok(waldHalfwidth(600, 0.5) > waldHalfwidth(1068, 0.5));
  assert.equal(waldHalfwidth(0, 0.5), 0);
  ok();
}

// 4) LCG 确定性：同种子同序列（与项目 bootstrap 同算法）
{
  const a = makeLcg(1), b = makeLcg(1);
  for (let i = 0; i < 5; i += 1) assert.equal(a(), b());
  const c = makeLcg(2);
  assert.notEqual(makeLcg(1)(), c());
  ok();
}

// 5) 功率模拟确定性 + 头条校正：n=600 实得 ≈±4pp（非 ±3pp）
{
  const r1 = simProportionHalfwidth(600, 0.5, SIM);
  const r2 = simProportionHalfwidth(600, 0.5, SIM);
  assert.deepEqual(r1, r2);
  assert.ok(r1.medianHalfwidth >= 0.033 && r1.medianHalfwidth <= 0.047,
    'n=600 半宽应 ≈±4pp，实际 ' + r1.medianHalfwidth);
  assert.ok(r1.medianHalfwidth > 0.03, 'n=600 不得达 ±3pp');
  ok();
}

// 6) ±3pp 需 n≈1068（p=0.5 最坏情形）；半宽随 n 单调下降
{
  const r = simProportionHalfwidth(1068, 0.5, SIM);
  assert.ok(r.medianHalfwidth >= 0.024 && r.medianHalfwidth <= 0.036,
    'n=1068 半宽应 ≈±3pp，实际 ' + r.medianHalfwidth);
  const h318 = simProportionHalfwidth(318, 0.5, SIM).medianHalfwidth;
  const h600 = simProportionHalfwidth(600, 0.5, SIM).medianHalfwidth;
  const h1068 = r.medianHalfwidth;
  assert.ok(h318 > h600 && h600 > h1068, `${h318} > ${h600} > ${h1068}`);
  ok();
}

// 7) 聚类设计效应：簇内相关（icc>0）放宽有效 CI（同表层/概念多条 gold 相关）
{
  const indep = simProportionHalfwidth(600, 0.5, { ...SIM, clusterSize: 1 });
  const clustered = simProportionHalfwidth(600, 0.5, { ...SIM, clusterSize: 6, icc: 0.3 });
  assert.ok(clustered.medianHalfwidth > indep.medianHalfwidth,
    `设计效应应放宽：簇 ${clustered.medianHalfwidth} vs 独立 ${indep.medianHalfwidth}`);
  assert.equal(clustered.clusterSize, 6);
  assert.equal(clustered.icc, 0.3);
  ok();
}

// 8) goldPowerSim 结构：网格规模、semanticApproval=false、头条校正留痕
{
  const report = goldPowerSim({ ns: [318, 600], ps: [0.5, 0.55], nSim: 10, nResamples: 100, seed: 1 });
  assert.equal(report.semanticApproval, false);
  assert.equal(report.grid.length, 4);
  assert.ok(report.headline.includes('±4pp') || report.headline.includes('600'));
  assert.equal(report.cochran.E003.length, 2);
  assert.ok(report.cochran.fpcForN600atE003.requiredPopulationN > 1300);
  assert.ok(report.cochran.fpcTable.length > 0);
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: '决策6 gold 功率定标+样本量诚实校正门禁', semanticApproval: false }));