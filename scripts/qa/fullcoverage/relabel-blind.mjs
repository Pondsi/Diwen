// C2 重标盲标 runner（round186 Phase 1）：对 relabel/cases.json 逐词盲标，1-D pro+flash 双模型。
// 候选值域用 relabel/candidates-merged.json（gold+bulk+root合成）。增量持久化+断点续跑+超时守卫+失败拆小重试。
// key 仅内存（12-D.txt 的 1-D，严禁 cc/ultraspeed）。semanticApproval=false，blind=true。
// 用法：node scripts/qa/fullcoverage/relabel-blind.mjs [conc=3] [chunk=15] [timeout=180000]
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
import { buildSenseSelectionPrompt, parseSenseSelectionResponse } from '../../../src/mapping/sense-selection.js';
import { normalizeKey } from '../round182/normalize-key.mjs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const CONC = parseInt(process.argv[2] || '3', 10);
const CHUNK = parseInt(process.argv[3] || '15', 10);
const TIMEOUT = parseInt(process.argv[4] || '180000', 10);
const KEY_PATH = process.env.DIWEN_KEYS_FILE || 'C:/Users/p/.openclaw/workspace/大龙虾互动区/12-D.txt';
function loadKeys() {
  const txt = fs.readFileSync(KEY_PATH, 'utf8');
  const keys = {}; let cur = null, base = null;
  for (const l of txt.split('\n')) { const t = l.trim(); if (!t) continue;
    if (/^[^:：]+[:：]\s*$/.test(t)) cur = t.replace(/[:：]\s*$/, '');
    else if (t.startsWith('sk-')) keys[cur] = t;
    else if (t.startsWith('http')) base = t; }
  return { keys, base: process.env.DIWEN_CLOUD_BASE || base || 'https://8888ok.cc/v1' };
}
const { keys, base } = loadKeys();
if (!keys['1-D']) { console.error('NO_1-D_KEY'); process.exit(1); }
const cand = readJ('tmp/fullcoverage/relabel/candidates-merged.json');
const cbs = new Map(cand.entries.map((e) => [e.surface, e.senses]));
const cases = readJ('tmp/fullcoverage/relabel/cases.json').cases.map((c) => ({ id: String(c.id), surface: c.surface, sentence: c.sentence }));
const outBase = new URL('tmp/fullcoverage/relabel/', D);
const schema = { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, sense_key: { type: ['string', 'null'] } }, required: ['id', 'sense_key'] } } }, required: ['results'] };
const MODELS = ['deepseek-v4-pro', 'deepseek-v4-flash'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const partPath = (m) => new URL('label-' + m.replace(/[:/]/g, '_') + '.json', outBase);
const labels = {};
for (const m of MODELS) { const p = partPath(m); labels[m] = fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, 'utf8')).labels || {}) : {}; }
function save(m) { fs.writeFileSync(partPath(m), JSON.stringify({ format: 'diwen-c2-relabel-blind/1', model: m, keyLabel: '1-D', family: 'deepseek', semanticApproval: false, blind: true, n: Object.keys(labels[m]).length, labels: labels[m] }, null, 1) + '\n'); }
async function callChunk(chunk, model) {
  const cfg = resolveProvider({ name: 'c2relabel', baseURL: base, model, schemaMode: 'strict', think: false, apiKeyEnv: null });
  cfg.apiKey = keys['1-D']; cfg.hasKey = true;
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
  console.log('CHUNK_FAIL', model, 'n=' + chunk.length, 'first=' + chunk[0].id, 'err=' + lastErr);
  return null;
}
function buildTasks() {
  const perModel = {};
  for (const m of MODELS) { const todo = cases.filter((c) => !(c.id in labels[m])); const chunks = []; for (let i = 0; i < todo.length; i += CHUNK) chunks.push(todo.slice(i, i + CHUNK)); perModel[m] = chunks; }
  const tasks = []; let mi = 0;
  while (perModel[MODELS[0]].length || perModel[MODELS[1]].length) { const m = MODELS[mi % 2]; mi++; if (perModel[m].length) tasks.push({ model: m, chunk: perModel[m].shift() }); }
  return tasks;
}
let done = 0, skipped = 0; const failed = [];
async function runPool(tasks) {
  let idx = 0;
  async function worker() {
    while (idx < tasks.length) {
      const t = tasks[idx++];
      const res = await callChunk(t.chunk, t.model);
      if (res) { Object.assign(labels[t.model], res); save(t.model); done++; }
      else { skipped++; failed.push(t); }
      if (done % 10 === 0) console.log('progress done', done, 'skipped', skipped, '| pro', Object.keys(labels[MODELS[0]]).length, 'flash', Object.keys(labels[MODELS[1]]).length, '/', cases.length);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
}
console.log('start C2 relabel-blind | conc', CONC, 'chunk', CHUNK, '| cases', cases.length, '| pro', Object.keys(labels[MODELS[0]]).length, 'flash', Object.keys(labels[MODELS[1]]).length);
let tasks = buildTasks();
console.log('tasks', tasks.length, 'chunks');
await runPool(tasks);
if (failed.length) {
  console.log('retrying failed chunks as small(5)', failed.length);
  const retry = failed.splice(0);
  for (const t of retry) for (let i = 0; i < t.chunk.length; i += 5) { const res = await callChunk(t.chunk.slice(i, i + 5), t.model); if (res) { Object.assign(labels[t.model], res); save(t.model); done++; } }
}
for (const m of MODELS) save(m);
console.log('DONE C2 relabel-blind pro', Object.keys(labels[MODELS[0]]).length, 'flash', Object.keys(labels[MODELS[1]]).length, '/', cases.length, 'done', done);