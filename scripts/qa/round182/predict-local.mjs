// 本地生产 WSD 预测器（goal A 用）：decisionSelect d3:4b + perDomain（零网）。
// 用法：node tmp/goal-work/predict-local.mjs <casesFile> <outFile> [model=d3:4b] [perDomain=true]
import fs from 'node:fs';
import { decisionSelect } from '../../../src/mapping/decision-provider.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const CASES = process.argv[2], OUT = process.argv[3], MODEL = process.argv[4] || 'd3:4b', PD = (process.argv[5] || 'true') === 'true';
if (!CASES || !OUT) { console.error('usage: predict-local.mjs <casesFile> <outFile> [model] [perDomain]'); process.exit(1); }
const cand = readJ('data/zh-sense-candidates.json');
const raw = readJ(CASES);
const cases = (Array.isArray(raw) ? raw : raw.cases).map((c) => ({ id: String(c.id), surface: c.surface, sentence: c.sentence || c.text }));
console.log('predict-local', CASES, 'n=', cases.length, 'model=', MODEL, 'perDomain=', PD);
const t0 = Date.now();
const res = decisionSelect(cases, cand, { model: MODEL, perDomain: PD, cache: true });
const dt = ((Date.now() - t0) / 1000).toFixed(1);
fs.writeFileSync(new URL(OUT, D), JSON.stringify({ format: 'diwen-goal-preds/1', model: MODEL, perDomain: PD, provider: 'decision-local', semanticApproval: false, n: Object.keys(res.predictions).length, seconds: +dt, predictions: res.predictions, audit: { required: res.audit.required, capacity: res.audit.capacity } }, null, 1));
const errs = res.audit.attempts.filter((a) => !a.ok).length;
console.log('DONE n=', Object.keys(res.predictions).length, 'seconds=', dt, 'modelErrors=', errs);