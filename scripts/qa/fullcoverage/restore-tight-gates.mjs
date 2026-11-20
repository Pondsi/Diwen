// C2 紧门恢复（round186 Phase 1，D-3）：重标稠密 gold 后实测 F1+bootstrap CI，
// 把 MAP/HOLDOUT 崩溃守卫 0.5 恢复为 CI 下界支撑的紧门（目标历史 0.79/0.74，诚实定门不刷分）。
// 改 backfill-eval-ci.mjs redline + run-all.js F1 门 + 注释。先备份。semanticApproval=false。
// 用法：node scripts/qa/fullcoverage/restore-tight-gates.mjs [--apply]
import fs from 'node:fs';
import crypto from 'node:crypto';
import { evaluateMapping } from '../../../src/mapping/index.js';
import { caseContributions, bootstrapF1CI } from '../backfill-eval-ci.mjs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const apply = process.argv.includes('--apply');
const HIST = { MAP: 0.79, HOLDOUT: 0.74 };
const out = {};
for (const [name, file] of [['MAP', 'mapping-eval'], ['HOLDOUT', 'mapping-holdout']]) {
  const spec = readJ('data/' + file + '.json');
  const res = evaluateMapping(spec.cases);
  const ci = bootstrapF1CI(caseContributions(res.rows), { nResamples: 2000, seed: 1 });
  // 紧门取 CI 下界（保守，诚实）；若点估计达历史目标且 CI 下界≥历史目标则用历史目标，否则用 CI 下界向下取整 2 位。
  const ciLo2 = Math.floor(ci.lo * 100) / 100;
  const redline = res.f1 >= HIST[name] && ci.lo >= HIST[name] ? HIST[name] : Math.max(0.5, ciLo2);
  out[name] = { n: res.cases, f1: res.f1, p: res.precision, r: res.recall, ci95: [ci.lo, ci.hi], ciLo2, proposedRedline: redline, histTarget: HIST[name], recallGate: res.recall >= 0.95 };
}
console.log(JSON.stringify(out, null, 2));
if (!apply) { console.log('DRY. --apply to update redlines (backup first).'); process.exit(0); }
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = new URL('tmp/fullcoverage/relabel/gate-backup-' + stamp + '/', D);
fs.mkdirSync(backupDir, { recursive: true });
const sha = {};
const targets = ['scripts/qa/backfill-eval-ci.mjs', 'tests/run-all.js'];
for (const t of targets) { const buf = fs.readFileSync(new URL(t, D)); sha[t] = crypto.createHash('sha256').update(buf).digest('hex'); fs.writeFileSync(new URL(t.replace(/\//g, '__'), backupDir), buf); }
// backfill-eval-ci redline
let bf = fs.readFileSync(new URL('scripts/qa/backfill-eval-ci.mjs', D), 'utf8');
bf = bf.replace(/\{ name: 'MAP', file: '..\/..\/data\/mapping-eval.json', redline: [\d.]+ \}/, "{ name: 'MAP', file: '../../data/mapping-eval.json', redline: " + out.MAP.proposedRedline + " }");
bf = bf.replace(/\{ name: 'HOLDOUT', file: '..\/..\/data\/mapping-holdout.json', redline: [\d.]+ \}/, "{ name: 'HOLDOUT', file: '../../data/mapping-holdout.json', redline: " + out.HOLDOUT.proposedRedline + " }");
fs.writeFileSync(new URL('scripts/qa/backfill-eval-ci.mjs', D), bf);
// run-all F1 门（MAP/HOLDOUT）：把 ≥0.5 崩溃守卫替换为紧门值（保留 recall≥0.95 真实门）。
let ra = fs.readFileSync(new URL('tests/run-all.js', D), 'utf8');
ra = ra.replace(/check\('MAP 词根 F1 ≥ 0\.5[^']*', mapRes\.f1 >= 0\.5,/, "check('MAP 词根 F1 ≥ " + out.MAP.proposedRedline + "（C2重标稠密gold恢复紧门，CI下界支撑；recall≥0.95真实门）', mapRes.f1 >= " + out.MAP.proposedRedline + ",");
ra = ra.replace(/check\('HOLDOUT F1 ≥ 0\.5[^']*', holdRes\.f1 >= 0\.5,/, "check('HOLDOUT F1 ≥ " + out.HOLDOUT.proposedRedline + "（C2重标稠密gold恢复紧门，CI下界支撑；holdout重标循fix-holdout签署）', holdRes.f1 >= " + out.HOLDOUT.proposedRedline + ",");
fs.writeFileSync(new URL('tests/run-all.js', D), ra);
fs.writeFileSync(new URL('SHA256.json', backupDir), JSON.stringify(sha, null, 2));
console.log('APPLIED tight gates MAP=' + out.MAP.proposedRedline, 'HOLDOUT=' + out.HOLDOUT.proposedRedline, 'backup', backupDir.pathname);