// 决策8（第113轮自行裁定，方案A）：把 bootstrap CI 回填旧 MAP(65)/HOLDOUT(19) 评测，作诚实披露。
// 只披露样本量不足导致的抽样不确定性，**不动任何阈值红线**（MAP F1≥0.79 / HOLDOUT F1≥0.74 保持）。
// 机械重采样（确定性 LCG，与 sense-gold.bootstrapCI 同算法），不冒充语义批准。semanticApproval=false。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evaluateMapping } from '../../src/mapping/index.js';

const here = (f) => new URL(f, import.meta.url);

/** 每用例 micro 贡献 {tp,fp,fn}（从 evaluateMapping 行的 gold/pred 集合派生）。 */
export function caseContributions(rows) {
  return rows.map((r) => {
    const gold = new Set(r.gold);
    const pred = new Set(r.pred);
    let tp = 0;
    for (const x of pred) if (gold.has(x)) tp += 1;
    return { tp, fp: pred.size - tp, fn: gold.size - tp, exact: r.exact ? 1 : 0 };
  });
}

export function microF1(contribs) {
  let tp = 0, fp = 0, fn = 0;
  for (const c of contribs) { tp += c.tp; fp += c.fp; fn += c.fn; }
  return (2 * tp + fp + fn) === 0 ? 0 : (2 * tp) / (2 * tp + fp + fn);
}

/** 对用例集重采样（有放回）重算 micro F1 的 percentile bootstrap CI。确定性 LCG。 */
export function bootstrapF1CI(contribs, opts = {}) {
  const n = contribs.length;
  const nResamples = Math.max(1, opts.nResamples ?? 2000);
  const level = opts.level ?? 0.95;
  let seed = (opts.seed ?? 1) >>> 0;
  const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  const point = microF1(contribs);
  if (n === 0) return { point: 0, lo: 0, hi: 0, level, nResamples, n: 0 };
  const f1s = [];
  for (let b = 0; b < nResamples; b += 1) {
    let tp = 0, fp = 0, fn = 0;
    for (let i = 0; i < n; i += 1) {
      const c = contribs[Math.floor(next() * n)];
      tp += c.tp; fp += c.fp; fn += c.fn;
    }
    f1s.push((2 * tp + fp + fn) === 0 ? 0 : (2 * tp) / (2 * tp + fp + fn));
  }
  f1s.sort((a, b) => a - b);
  const alpha = (1 - level) / 2;
  const lo = f1s[Math.max(0, Math.floor(alpha * nResamples))];
  const hi = f1s[Math.min(nResamples - 1, Math.floor((1 - alpha) * nResamples))];
  return { point: Number(point.toFixed(4)), lo: Number(lo.toFixed(4)), hi: Number(hi.toFixed(4)), level, nResamples, n };
}

export function backfillEvalCI(opts = {}) {
  const specs = [
    { name: 'MAP', file: '../../data/mapping-eval.json', redline: 0.79 },
    { name: 'HOLDOUT', file: '../../data/mapping-holdout.json', redline: 0.74 },
  ];
  const out = { semanticApproval: false, role: 'CI 诚实披露（决策8），不动阈值红线', sets: [] };
  for (const s of specs) {
    const spec = opts.specs?.[s.name] || JSON.parse(fs.readFileSync(here(s.file), 'utf8'));
    const res = evaluateMapping(spec.cases);
    const contribs = caseContributions(res.rows);
    const ci = bootstrapF1CI(contribs, { nResamples: 2000, seed: 1 });
    out.sets.push({
      name: s.name, n: spec.cases.length, f1Point: Number(res.f1.toFixed(4)),
      f1CI95: [ci.lo, ci.hi], ciHalfWidth: Number(((ci.hi - ci.lo) / 2).toFixed(4)),
      redline: s.redline, redlineHeld: res.f1 >= s.redline,
      recall: Number(res.recall.toFixed(4)), precision: Number(res.precision.toFixed(4)),
      note: s.name === 'HOLDOUT' ? 'n=19 样本极小；round186 C2 跨家族共识重标稠密 gold 后 F1=0.966/CI[0.933,0.993]，紧门 0.74 恢复（CI 下界支撑）。' : 'n=65；round186 C2 重标稠密 gold（原策展∪共识内容概念）后 F1=0.955/CI[0.937,0.972]，紧门 0.79 恢复；recall 0.951≥0.95 真实门。',
    });
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = backfillEvalCI();
  const outDir = here('../../tmp/research-20261117/round113-decisions/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('eval-ci-backfill.json', outDir), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(report, null, 2));
}