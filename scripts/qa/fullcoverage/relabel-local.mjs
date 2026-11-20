// C2 重标本地盲标（round186 Phase 1，跨家族第二来源）：本地 ollama 单线程对 relabel/cases.json 选义。
// 主人令：本地不可并发始终单线程。须在 T6 本地批完成后链式运行（不与 curate-local 并发）。
// 候选值域 relabel/candidates-merged.json。family=ollama-local（与 qwen4 云子代理跨家族共识）。
// 用法：node scripts/qa/fullcoverage/relabel-local.mjs [model=qwen3.8-27b:iq3-128K] [batch=6]
import fs from 'node:fs';
import { buildSenseSelectionPrompt, parseSenseSelectionResponse } from '../../../src/mapping/sense-selection.js';
import { normalizeKey } from '../round182/normalize-key.mjs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const MODEL = process.argv[2] || 'qwen3.8-27b:iq3-128K';
const BATCH = parseInt(process.argv[3] || '6', 10);
const cand = readJ('tmp/fullcoverage/relabel/candidates-merged.json');
const cbs = new Map(cand.entries.map((e) => [e.surface, e.senses]));
const cases = readJ('tmp/fullcoverage/relabel/cases.json').cases;
const outPath = new URL('tmp/fullcoverage/relabel/label-local.json', D);
const labels = fs.existsSync(outPath) ? (JSON.parse(fs.readFileSync(outPath, 'utf8')).labels || {}) : {};
function save() { fs.writeFileSync(outPath, JSON.stringify({ format: 'diwen-c2-relabel-blind/1', model: MODEL, keyLabel: 'ollama', family: 'ollama-local', semanticApproval: false, blind: true, n: Object.keys(labels).length, labels }, null, 1) + '\n'); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callBatch(batch) {
  const prompt = buildSenseSelectionPrompt(batch, cand);
  for (let a = 0; a < 2; a++) {
    try {
      const r = await fetch('http://localhost:11434/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 1800 }, messages: [{ role: 'user', content: prompt }] }), signal: AbortSignal.timeout(180000) });
      const j = await r.json(); const txt = (j.message && j.message.content) || '';
      const parsed = parseSenseSelectionResponse(txt);
      if (parsed.ok) { const out = {}; for (const c of batch) out[c.id] = normalizeKey(parsed.selections[c.id], cbs.get(c.surface) || []); return out; }
    } catch (e) { /* retry */ }
    await sleep(1500);
  }
  return null;
}
const todo = cases.filter((c) => !(c.id in labels));
const batches = []; for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
console.log('start C2 relabel-local', MODEL, '| cases', cases.length, 'done', Object.keys(labels).length, 'todo', todo.length, 'batches', batches.length, '(单线程)');
let done = 0, failed = 0;
for (const b of batches) {
  const res = await callBatch(b);
  if (res) { Object.assign(labels, res); save(); done++; }
  else { failed++; for (const c of b) labels[c.id] = null; save(); }
  if (done % 10 === 0) console.log('relabel-local progress done', done, 'failed', failed, 'labels', Object.keys(labels).length, '/', cases.length);
}
save();
console.log('DONE C2 relabel-local labels', Object.keys(labels).length, '/', cases.length, 'failed', failed);