// #86 云端复测 runner（round186-续）：用授权云模型对真实域 cases 选义，对独立 gold 评分，迭代至云端水平。
// key 仅 env 传入（CLOUD_KEY），绝不写盘/打印。合并候选 gold+bulk+verified。
// 用法：CLOUD_BASE=... CLOUD_KEY=... CLOUD_MODEL=... node scripts/qa/fullcoverage/retest-cloud.mjs <casesFile> <goldFile> [conc=4] [chunk=15] [outTag]
//   casesFile/goldFile 相对项目根；gold {entries:[{id,conceptId,verbatim}]}。
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
import { buildSenseSelectionPrompt, parseSenseSelectionResponse } from '../../../src/mapping/sense-selection.js';
import { normalizeKey } from '../../../tmp/realdomain-47/lib.mjs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const BASE = process.env.CLOUD_BASE, KEY = process.env.CLOUD_KEY, MODEL = process.env.CLOUD_MODEL;
const CASES_FILE = process.argv[2], GOLD_FILE = process.argv[3];
const CONC = parseInt(process.argv[4] || '4', 10), CHUNK = parseInt(process.argv[5] || '15', 10);
const TAG = process.argv[6] || MODEL.replace(/[:/]/g, '_');
if (!BASE || !KEY || !MODEL || !CASES_FILE || !GOLD_FILE) { console.error('need CLOUD_BASE/KEY/MODEL env + casesFile goldFile'); process.exit(1); }
// 合并候选 gold+bulk+verified
const cand = readJ('data/zh-sense-candidates.json');
const cmap = new Map(cand.entries.map((e) => [e.surface, { surface: e.surface, senses: [...e.senses] }]));
for (const lib of ['data/zh-sense-candidates-bulk.json', 'data/zh-sense-candidates-verified.json']) {
  try { for (const e of readJ(lib).entries) { if (!cmap.has(e.surface)) cmap.set(e.surface, { surface: e.surface, senses: [] }); const m = cmap.get(e.surface); for (const s of e.senses || []) if (!m.senses.some((x) => x.sense_key === s.sense_key)) m.senses.push(s); } } catch (e) {}
}
const merged = { entries: [...cmap.values()] };
const cbs = new Map(merged.entries.map((e) => [e.surface, e.senses]));
const rawCases = readJ(CASES_FILE);
const cases = (Array.isArray(rawCases) ? rawCases : rawCases.cases).map((c) => ({ id: String(c.id), surface: c.surface, sentence: c.sentence || c.text }));
const gold = readJ(GOLD_FILE);
const goldById = new Map((gold.entries || gold).map((e) => [String(e.id), e]));
const schema = { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, sense_key: { type: ['string', 'null'] } }, required: ['id', 'sense_key'] } } }, required: ['results'] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const labels = {};
async function callChunk(chunk) {
  const cfg = resolveProvider({ name: 'retest', baseURL: BASE, model: MODEL, schemaMode: 'json_object', think: false, apiKeyEnv: null });
  cfg.apiKey = KEY; cfg.hasKey = true;
  const prompt = buildSenseSelectionPrompt(chunk, merged);
  let lastErr = '';
  for (let a = 0; a < 3; a++) {
    try {
      const raw = await withTimeout(openAICompatibleTransport(prompt, schema, cfg), 120000);
      const parsed = parseSenseSelectionResponse(raw);
      if (parsed.ok) { const out = {}; for (const c of chunk) out[c.id] = normalizeKey(parsed.selections[c.id], cbs.get(c.surface) || []); return out; }
      lastErr = 'parse-not-ok';
    } catch (e) { lastErr = String(e && e.message || e).slice(0, 100); }
    await sleep(1500 * (a + 1));
  }
  console.log('CHUNK_FAIL n=' + chunk.length, 'first=' + chunk[0].id, lastErr);
  return null;
}
const chunks = []; for (let i = 0; i < cases.length; i += CHUNK) chunks.push(cases.slice(i, i + CHUNK));
let done = 0, idx = 0;
async function worker() { while (idx < chunks.length) { const ch = chunks[idx++]; const res = await callChunk(ch); if (res) Object.assign(labels, res); done++; if (done % 5 === 0) console.log('progress', done + '/' + chunks.length, 'labeled', Object.keys(labels).length); } }
console.log('retest', MODEL, 'cases', cases.length, 'chunks', chunks.length, 'conc', CONC);
await Promise.all(Array.from({ length: CONC }, worker));
// score vs gold
let correct = 0, total = 0, vbCorrect = 0, vbTotal = 0, mapped = 0;
const rows = [];
for (const c of cases) {
  const g = goldById.get(c.id); if (!g) continue;
  total++;
  const sk = labels[c.id];
  let predConcept = null;
  if (sk != null) { const sense = cbs.get(c.surface)?.find((s) => s.sense_key === sk); predConcept = sense ? sense.concept : null; if (predConcept != null) mapped++; }
  const goldConcept = g.verbatim ? null : g.conceptId;
  const ok = predConcept === goldConcept;
  if (ok) correct++;
  if (g.verbatim) { vbTotal++; if (ok) vbCorrect++; }
  rows.push({ id: c.id, surface: c.surface, gold: goldConcept, pred: predConcept, ok });
}
const acc = total ? correct / total : 0;
const report = { model: MODEL, base: BASE, casesFile: CASES_FILE, goldFile: GOLD_FILE, total, correct, accuracy: Number(acc.toFixed(4)), mapped, verbatim: { total: vbTotal, correct: vbCorrect, recall: vbTotal ? Number((vbCorrect / vbTotal).toFixed(4)) : 0 }, semanticApproval: false };
const outDir = new URL('tmp/retest-86/', D); fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(new URL(TAG + '-report.json', outDir), JSON.stringify({ ...report, rows }, null, 1) + '\n');
console.log('RESULT', JSON.stringify(report));