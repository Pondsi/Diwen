// 通用义项级评分引擎（goal A/B 共用）。只读 data/* + tmp 标注；输出 tmp/goal-work/。不改 src/data/tests。
// 用法：node tmp/goal-work/score.mjs <goldFile> <labelsDir|predsFile> <outFile> [mode=labels|preds]
//   labels 模式：labelsDir 含 label-<model>.json（blind-label 输出，labels{id→sense_key}），按候选 sense_key→concept 转预测，逐模型评分+κ。
//   preds 模式：predsFile = {predictions:{id→{conceptId,verbatim}}}（如 decisionSelect 输出），直接评分。
import fs from 'node:fs';
import { scoreSenseLevel, bootstrapCI } from '../../../src/mapping/sense-gold.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const GOLD_FILE = process.argv[2], SRC = process.argv[3], OUT = process.argv[4], MODE = process.argv[5] || 'labels';
if (!GOLD_FILE || !SRC || !OUT) { console.error('usage: score.mjs <goldFile> <labelsDir|predsFile> <outFile> [mode]'); process.exit(1); }
const gold = readJ(GOLD_FILE);
const cand = readJ('data/zh-sense-candidates.json');
const idx = new Map(); const senseCount = new Map();
for (const e of cand.entries) { const m = new Map(); for (const s of e.senses || []) m.set(s.sense_key, { concept: s.concept, verbatim: !!s.verbatim }); idx.set(e.surface, m); senseCount.set(e.surface, (e.senses || []).length); }
const surfaceById = new Map(gold.entries.map((e) => [String(e.id), e.surface]));
function lcg(seed = 1) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; }; }
function clusterBoot(arrs, nResamples, seed) {
  const rnd = lcg(seed); const K = arrs.length; const means = [];
  for (let b = 0; b < nResamples; b += 1) { let cor = 0, tot = 0; for (let d = 0; d < K; d += 1) { const a = arrs[Math.floor(rnd() * K)]; for (const v of a) { cor += v; tot += 1; } } means.push(tot ? cor / tot : 0); }
  means.sort((a, b) => a - b); const pct = (q) => means[Math.min(means.length - 1, Math.floor(q * means.length))];
  const mean = means.reduce((a, b) => a + b, 0) / means.length; const variance = means.reduce((a, b) => a + (b - mean) ** 2, 0) / means.length;
  return { lo: pct(0.025), hi: pct(0.975), mean, variance };
}
function wilson(k, n) { if (!n) return { lo: 0, hi: 0 }; const z = 1.96, p = k / n, d = 1 + z * z / n; const c = (p + z * z / (2 * n)) / d; const h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return { lo: +(c - h).toFixed(4), hi: +(c + h).toFixed(4) }; }
function clusterCI(rows) {
  const n = rows.length; const p = rows.filter((r) => r.ok).length / n;
  const clusters = new Map(); for (const r of rows) { const k = r.surface + '|' + r.sense_key; if (!clusters.has(k)) clusters.set(k, []); clusters.get(k).push(r.ok ? 1 : 0); }
  const keys = [...clusters.keys()]; const arrs = keys.map((k) => clusters.get(k)); const mAvg = n / keys.length;
  const cb = clusterBoot(arrs, 4000, 1); const naiveVar = p * (1 - p) / n || 1e-9; const deff = cb.variance / naiveVar;
  const grand = p; let ssB = 0, ssW = 0; for (const a of arrs) { const m = a.reduce((x, y) => x + y, 0) / a.length; ssB += a.length * (m - grand) ** 2; for (const v of a) ssW += (v - m) ** 2; }
  const msB = ssB / (keys.length - 1 || 1), msW = ssW / (n - keys.length || 1); const rhoAnova = (msB - msW) / (msB + (mAvg - 1) * msW);
  const senseAcc = arrs.map((a) => a.reduce((x, y) => x + y, 0) / a.length); const macro = senseAcc.reduce((a, b) => a + b, 0) / senseAcc.length;
  return { n, senses: keys.length, mAvg: +mAvg.toFixed(3), microAccuracy: +p.toFixed(4), macroAccuracy: +macro.toFixed(4), clusterCI: { lo: +cb.lo.toFixed(4), hi: +cb.hi.toFixed(4), halfWidth: +((cb.hi - cb.lo) / 2).toFixed(4) }, designEffect: +deff.toFixed(3), rhoAnova: +rhoAnova.toFixed(4), effectiveN_cluster: +(n / deff).toFixed(1) };
}
function decompose(rows) {
  const subsets = { mono: [], poly: [], polyMapped: [], polyVerbatim: [], verbatimGold: [], mappedGold: [] };
  for (const r of rows) { const sc = senseCount.get(r.surface) || 1; const isMono = sc < 2; const isVerb = r.gold === null;
    if (isMono) subsets.mono.push(r); else subsets.poly.push(r);
    if (!isMono && !isVerb) subsets.polyMapped.push(r); if (!isMono && isVerb) subsets.polyVerbatim.push(r);
    if (isVerb) subsets.verbatimGold.push(r); else subsets.mappedGold.push(r); }
  const out = {}; for (const [k, rs] of Object.entries(subsets)) { const n = rs.length, c = rs.filter((r) => r.ok).length; out[k] = { n, correct: c, accuracy: n ? +(c / n).toFixed(4) : 0, wilson95: wilson(c, n) }; }
  return out;
}
function labelsToPreds(labels) {
  const preds = {}; for (const [id, sk] of Object.entries(labels)) { const surface = surfaceById.get(String(id));
    if (sk == null) { preds[id] = { conceptId: null, verbatim: true }; continue; }
    const m = idx.get(surface); const hit = m && m.get(sk); const concept = hit ? hit.concept : null;
    preds[id] = { conceptId: concept == null ? null : concept, verbatim: concept == null }; }
  return preds;
}
function analyze(goldObj, preds, name) {
  const score = scoreSenseLevel(goldObj, preds); const ci = clusterCI(score.rows); const dec = decompose(score.rows);
  return { name, ...ci, verbatim: score.verbatim, overMapVerbatim: score.overMapVerbatim, underMapMissed: score.underMapMissed, missingPredictions: score.missingPredictions, decomposition: dec, semanticApproval: false };
}
function cohenKappa(a, b, ids) {
  const cats = new Set(); const pairs = []; for (const id of ids) { const x = a[id] == null ? '__none__' : a[id]; const y = b[id] == null ? '__none__' : b[id]; if (x === undefined || y === undefined) continue; cats.add(x); cats.add(y); pairs.push([x, y]); }
  const n = pairs.length; if (!n) return { kappa: 0, n: 0 }; const catList = [...cats]; const po = pairs.filter(([x, y]) => x === y).length / n;
  const px = {}, py = {}; for (const c of catList) { px[c] = 0; py[c] = 0; } for (const [x, y] of pairs) { px[x]++; py[y]++; }
  let pe = 0; for (const c of catList) pe += (px[c] / n) * (py[c] / n); return { kappa: +((po - pe) / (1 - pe || 1e-9)).toFixed(4), po: +po.toFixed(4), pe: +pe.toFixed(4), n };
}
const out = { semanticApproval: false, goldFile: GOLD_FILE, goldN: gold.entries.length, date: new Date().toISOString(), models: {} };
if (MODE === 'labels') {
  const dir = new URL(SRC.endsWith('/') ? SRC : SRC + '/', D);
  const files = fs.readdirSync(dir).filter((f) => f.startsWith('label-') && f.endsWith('.json'));
  const labelSets = {};
  for (const f of files) { const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')); const model = j.model || f; labelSets[model] = j.labels || {};
    out.models[model] = analyze(gold, labelsToPreds(j.labels || {}), model); }
  const ms = Object.keys(labelSets);
  if (ms.length >= 2) { const ids = gold.entries.map((e) => String(e.id)); out.kappa = {}; for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) out.kappa[ms[i] + '×' + ms[j]] = cohenKappa(labelSets[ms[i]], labelSets[ms[j]], ids);
    // 多数票一致 gold（pro+flash 一致才算 consensus）
    const consensus = {};
    for (const id of ids) { const votes = ms.map((m) => labelSets[m][id]).filter((v) => v !== undefined); const unanim = votes.length === ms.length && votes.every((v) => v === votes[0]); consensus[id] = unanim ? votes[0] : undefined; }
    out.consensusN = Object.values(consensus).filter((v) => v !== undefined).length;
    fs.writeFileSync(new URL(OUT.replace(/\.json$/, '') + '-consensus.json', D), JSON.stringify({ format: 'diwen-goal-consensus/1', semanticApproval: false, n: out.consensusN, labels: consensus }, null, 1));
  }
} else {
  const j = readJ(SRC); const preds = j.predictions || j; out.models[j.model || 'predictor'] = analyze(gold, preds, j.model || 'predictor');
}
fs.writeFileSync(new URL(OUT, D), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ goldN: out.goldN, models: Object.fromEntries(Object.entries(out.models).map(([m, v]) => [m, { microAccuracy: v.microAccuracy, clusterCI: v.clusterCI, rhoAnova: v.rhoAnova, verbatimRecall: v.verbatim.recall, decomposition: Object.fromEntries(Object.entries(v.decomposition).map(([k, d]) => [k, d.accuracy + '(n' + d.n + ')'])) }])), kappa: out.kappa, consensusN: out.consensusN }, null, 1));