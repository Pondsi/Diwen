import assert from 'node:assert/strict';
import { evaluateMapping } from '../src/mapping/index.js';
import { backfillEvalCI, bootstrapF1CI, caseContributions, microF1 } from '../scripts/qa/backfill-eval-ci.mjs';
import fs from 'node:fs';

// 决策8（第113轮）：MAP/HOLDOUT bootstrap CI 回填披露门禁。机械重采样，不动阈值红线，semanticApproval=false。
let passed = 0;
const ok = () => { passed += 1; };

// 1) 结构 + 样本量 + 红线保持
{
  const r = backfillEvalCI();
  assert.equal(r.semanticApproval, false);
  assert.equal(r.sets.length, 2);
  const map = r.sets.find((s) => s.name === 'MAP');
  const hold = r.sets.find((s) => s.name === 'HOLDOUT');
  assert.equal(map.n, 65);
  assert.equal(hold.n, 19);
  assert.equal(map.redlineHeld, true);
  assert.equal(hold.redlineHeld, true);
  assert.ok(map.f1CI95[0] <= map.f1CI95[1]);
  assert.ok(hold.f1CI95[0] <= hold.f1CI95[1]);
  for (const s of r.sets) for (const v of s.f1CI95) assert.ok(v >= 0 && v <= 1);
  ok();
}

// 2) microF1 与 evaluateMapping.f1 同口径（逐用例贡献聚合一致）
{
  const spec = JSON.parse(fs.readFileSync(new URL('../data/mapping-eval.json', import.meta.url), 'utf8'));
  const res = evaluateMapping(spec.cases);
  const f1 = microF1(caseContributions(res.rows));
  assert.equal(Number(f1.toFixed(4)), Number(res.f1.toFixed(4)));
  ok();
}

// 3) 确定性：同 seed 两次重采样逐字节一致
{
  const a = backfillEvalCI();
  const b = backfillEvalCI();
  assert.deepEqual(a, b);
  ok();
}

// 4) HOLDOUT 小样本披露：CI 半宽大于 MAP（n=19 不确定性更高）。
//   round186 C2 重标稠密 gold 后 F1 升至 0.966，CI 收窄（半宽~0.03，非旧陈旧 gold 的>8pt）；
//   旧 >0.08 绝对阈是陈旧 gold 低准确率特有，重标后改为如实断言 CI 存在(>0)+相对 MAP 更宽（小样本）。
{
  const r = backfillEvalCI();
  const map = r.sets.find((s) => s.name === 'MAP');
  const hold = r.sets.find((s) => s.name === 'HOLDOUT');
  assert.ok(hold.ciHalfWidth > map.ciHalfWidth, 'HOLDOUT n=19 CI 应更宽');
  assert.ok(hold.ciHalfWidth > 0 && map.ciHalfWidth > 0, 'C2 重标后 CI 须如实存在（>0，小样本不确定性）');
  ok();
}

// 5) 边界：空用例集 CI 不崩
{
  const ci = bootstrapF1CI([], { nResamples: 10, seed: 1 });
  assert.equal(ci.n, 0);
  assert.equal(ci.point, 0);
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: 'MAP/HOLDOUT CI 回填披露（决策8）', semanticApproval: false }));