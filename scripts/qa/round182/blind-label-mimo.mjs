// mimo-v2.6-flash 盲标 runner（跨家族验证，Xiaomi）。仅 flash（禁 pro/ultraspeed）。key 仅内存。
// 用法：node tmp/goal-work/blind-label-mimo.mjs <casesFile> <outDir> [conc=5] [chunk=10] [timeout=180000]
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
import { buildSenseSelectionPrompt, parseSenseSelectionResponse } from '../../../src/mapping/sense-selection.js';
import { normalizeKey } from './normalize-key.mjs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const CASES_FILE = process.argv[2], OUT_DIR = process.argv[3];
const CONC = parseInt(process.argv[4] || '5', 10);
const CHUNK = parseInt(process.argv[5] || '10', 10);
const TIMEOUT = parseInt(process.argv[6] || '180000', 10);
if (!CASES_FILE || !OUT_DIR) { console.error('usage: blind-label-mimo.mjs <casesFile> <outDir> [conc] [chunk] [timeout]'); process.exit(1); }
const mtxt = fs.readFileSync('C:/Users/p/.openclaw/workspace/大龙虾互动区/mimoapi.txt', 'utf8');
const MKEY = (mtxt.match(/[A-Za-z0-9_-]{20,}/) || [])[0];
const MBASE = ((mtxt.match(/https?:\/\/[^\s]+/) || [])[0] || 'https://api.xiaomimimo.com/v1').replace(/\/$/, '');
if (!MKEY) { console.error('NO_MIMO_KEY'); process.exit(1); }
const MODEL = 'mimo-v2.6-flash';
const cand = readJ('data/zh-sense-candidates.json');
const cbs = new Map(cand.entries.map((e) => [e.surface, e.senses]));
const rawCases = readJ(CASES_FILE);
const cases = (Array.isArray(rawCases) ? rawCases : rawCases.cases).map((c) => ({ id: String(c.id), surface: c.surface, sentence: c.sentence || c.text }));
const outBase = new URL(OUT_DIR.endsWith('/') ? OUT_DIR : OUT_DIR + '/', D);
fs.mkdirSync(outBase, { recursive: true });
const schema = { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, sense_key: { type: ['string', 'null'] } }, required: ['id', 'sense_key'] } } }, required: ['results'] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const partPath = new URL('label-mimo-v2.6-flash.json', outBase);
let labels = fs.existsSync(partPath) ? (JSON.parse(fs.readFileSync(partPath, 'utf8')).labels || {}) : {};
function save() { fs.writeFileSync(partPath, JSON.stringify({ format: 'diwen-goal-blind/1', model: MODEL, keyLabel: 'mimo', family: 'mimo', semanticApproval: false, blind: true, casesFile: CASES_FILE, n: Object.keys(labels).length, labels }, null, 1) + '\n'); }
async function callChunk(chunk) {
  const cfg = resolveProvider({ name: 'mimoblind', baseURL: MBASE, model: MODEL, schemaMode: 'strict', think: false, apiKeyEnv: null });
  cfg.apiKey = MKEY; cfg.hasKey = true;
  const prompt = buildSenseSelectionPrompt(chunk, cand);
  let lastErr = '';
  for (let a = 0; a < 3; a++) {
    try {
      const raw = await withTimeout(openAICompatibleTransport(prompt, schema, cfg), TIMEOUT);
      const parsed = parseSenseSelectionResponse(raw);
      if (parsed.ok) { const out = {}; for (const c of chunk) out[c.id] = normalizeKey(parsed.selections[c.id], cbs.get(c.surface) || []); return out; }
      lastErr = 'parse-not-ok';
    } catch (e) { lastErr = String(e && e.message || e).slice(0, 120); }
    await sleep(2000 * (a + 1));
  }
  console.log('CHUNK_FAIL', MODEL, 'n=' + chunk.length, 'first=' + chunk[0].id, 'err=' + lastErr);
  return null;
}
const todo = cases.filter((c) => !(c.id in labels));
const chunks = []; for (let i = 0; i < todo.length; i += CHUNK) chunks.push(todo.slice(i, i + CHUNK));
let done = 0, skipped = 0; const failed = [];
async function runPool() {
  let idx = 0;
  async function worker() { while (idx < chunks.length) { const ch = chunks[idx++]; const res = await callChunk(ch); if (res) { Object.assign(labels, res); save(); done++; } else { skipped++; failed.push(ch); } if (done % 20 === 0) console.log('progress done', done, 'skipped', skipped, 'n', Object.keys(labels).length, '/', cases.length); } }
  await Promise.all(Array.from({ length: CONC }, worker));
}
console.log('start mimo', CASES_FILE, '->', OUT_DIR, '| conc', CONC, 'chunk', CHUNK, '| cases', cases.length, 'todo', todo.length, 'already', Object.keys(labels).length);
await runPool();
if (failed.length) { console.log('retry failed as small(5)', failed.length); for (const ch of failed.splice(0)) for (let i = 0; i < ch.length; i += 5) { const res = await callChunk(ch.slice(i, i + 5)); if (res) { Object.assign(labels, res); save(); done++; } } }
save();
console.log('DONE mimo n', Object.keys(labels).length, '/', cases.length, 'done', done);