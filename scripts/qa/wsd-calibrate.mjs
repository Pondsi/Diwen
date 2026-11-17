// 按域阈值自动校准（round145，主人已接受）：对 curated(holdout) 与 real-domain 样本跑增强 decision(raw conf)，
// 交叉验证（半校准半评估）防过拟合，产出 data/wsd-thresholds.json。用法：node scripts/qa/wsd-calibrate.mjs [model]
import fs from 'node:fs';
import { decisionSelect } from '../../src/mapping/decision-provider.js';
import { loadCandidates } from '../../src/mapping/pipeline.js';
import { calibrateThreshold } from '../../src/mapping/wsd-enhance.js';
const D = new URL('../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const model = process.argv[2] || 'd3:4b';
const cand = loadCandidates();
const cs = new Map(cand.entries.map((e) => [e.surface, e.senses]));
function rowsFor(cases, goldById) {
  const r = decisionSelect(cases, cand, { model, threshold: 0 });
  const rows = [];
  for (const c of cases) {
    const p = r.predictions[c.id]; const gk = goldById.get(c.id);
    const gV = gk === null ? true : (cs.get(c.surface).find((s) => s.sense_key === gk)?.verbatim ?? false);
    rows.push({ gold: gk, pred: p.sense_key, conf: p.conf ?? 0, goldVerbatim: gV, predVerbatim: p.verbatim });
  }
  return rows;
}
function crossVal(rows) {
  const half = Math.floor(rows.length / 2);
  const a = rows.slice(0, half), b = rows.slice(half);
  const tA = calibrateThreshold(a).threshold, tB = calibrateThreshold(b).threshold;
  const accAt = (set, t) => { let ok = 0; for (const r of set) { const key = (r.conf < t && r.pred != null && r.pred !== '__none__') ? '__none__' : r.pred; const pv = key === '__none__' || r.predVerbatim; if (r.goldVerbatim ? pv : key === r.gold) ok++; } return +(ok / set.length).toFixed(3); };
  return { full: calibrateThreshold(rows), cvA: { t: tA, accOnB: accAt(b, tA) }, cvB: { t: tB, accOnA: accAt(a, tB) } };
}
// curated = holdout 多义
const ho = readJ('data/zh-sense-gold-holdout.json');
const hoCases = ho.entries.filter((e) => (cs.get(e.surface) || []).length >= 2).map((e) => ({ id: e.id, surface: e.surface, sentence: e.text }));
const hoGold = new Map(ho.entries.map((e) => [e.id, e.sense_key]));
// real-domain = 12+24
const rd1 = readJ('tmp/research-20261117/round143-realdomain/realdomain-cases.json');
const rd2 = readJ('tmp/research-20261117/round143-realdomain/realdomain-expand-cases.json');
const g1 = readJ('tmp/research-20261117/round143-realdomain/realdomain-gold.json').labels;
const g2 = readJ('tmp/research-20261117/round143-realdomain/realdomain-expand-gold.json').labels;
const rdCases = [...rd1, ...rd2];
const rdGold = new Map([...g1, ...g2].map((l) => [l.id, l.sense_key]));
const curated = crossVal(rowsFor(hoCases, hoGold));
const real = crossVal(rowsFor(rdCases, rdGold));
const config = { model, curated: { threshold: curated.full.threshold, n: hoCases.length, cv: curated }, real: { threshold: real.full.threshold, n: rdCases.length, cv: real }, note: '按域阈值；交叉验证防过拟合；real 样本偏小CI宽', semanticApproval: false };
fs.writeFileSync(new URL('data/wsd-thresholds.json', D), JSON.stringify(config, null, 2) + '\n');
console.log(JSON.stringify({ curated: { t: curated.full.threshold, acc: curated.full.acc, cv: curated.cvA }, real: { t: real.full.threshold, acc: real.full.acc, cv: real.cvA } }, null, 1));