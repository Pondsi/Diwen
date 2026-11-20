// bulk 剩余精化云审 runner（round186-续 task #100）：用授权云模型（Xiaomi flash 等）对 pending/tentative 义盲审，
// 作第三家族仲裁。key 仅 env（CLOUD_KEY）绝不写盘。读 bulkrefine/rereview-N.json（rr-N）或 tent-N.json。
// 用法：CLOUD_BASE=... CLOUD_KEY=... CLOUD_MODEL=... node scripts/qa/fullcoverage/bulk-review-cloud.mjs <batchArg> [conc=3] [chunk=10]
//   batchArg: rr-N（rereview-N.json）或 tent-N（tent-N.json）；输出 bulkreview/label-<model>-<batchArg>.json
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const BASE = process.env.CLOUD_BASE, KEY = process.env.CLOUD_KEY, MODEL = process.env.CLOUD_MODEL;
const ARG = process.argv[2], CONC = parseInt(process.argv[3] || '3', 10), CHUNK = parseInt(process.argv[4] || '10', 10);
if (!BASE || !KEY || !MODEL || !ARG) { console.error('need CLOUD_BASE/KEY/MODEL + batchArg'); process.exit(1); }
const casesFile = ARG.startsWith('rr-') ? 'tmp/fullcoverage/bulkrefine/rereview-' + ARG.slice(3) + '.json' : ARG.startsWith('tent-') ? 'tmp/fullcoverage/bulkrefine/tent-' + ARG.slice(5) + '.json' : 'tmp/fullcoverage/bulkreview/cases-' + ARG + '.json';
const cases = readJ(casesFile).cases;
const outPath = new URL('tmp/fullcoverage/bulkreview/label-' + MODEL.replace(/[:/]/g, '_') + '-' + ARG + '.json', D);
const labels = fs.existsSync(outPath) ? (JSON.parse(fs.readFileSync(outPath, 'utf8')).labels || {}) : {};
function save() { fs.writeFileSync(outPath, JSON.stringify({ format: 'diwen-bulk-review-blind/1', model: MODEL, family: 'mimo', semanticApproval: false, blind: true, start: ARG, n: Object.keys(labels).length, labels }, null, 1) + '\n'); }
function buildPrompt(batch) {
  const L = ['你是迪文义项质量盲审器。对每个中文义项独立判断（不看来源）：',
    'accurate=定义忠实准确纯中文辞书风格、lemma_zh与定义一致、概念归属合理；',
    'needs-fix=方向对但定义需修正(fix给纯中文修正定义)；reject=定义错误/英文泄漏/非真实词义/lemma_zh是不同于surface的他词。',
    '严格输出JSON：{"results":[{"id":"...","verdict":"accurate|needs-fix|reject","fix":"..."}]}。', ''];
  for (const c of batch) { L.push('[' + c.id + '] 词：' + c.surface + ' ｜ 义键：' + c.sense_key + ' ｜ 概念lemma：' + c.lemma_zh + ' ｜ BFO：' + (c.bfo_type || '')); L.push('  定义：' + c.definitionZh); }
  return L.join('\n');
}
function parseReview(text) {
  const t = String(text || ''); let p = null;
  try { p = JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) try { p = JSON.parse(t.slice(a, b + 1)); } catch {} }
  if (!p || !Array.isArray(p.results)) return null;
  const out = {};
  for (const r of p.results) if (r && typeof r.id === 'string' && ['accurate', 'needs-fix', 'reject'].includes(r.verdict)) out[r.id] = { verdict: r.verdict, fix: typeof r.fix === 'string' ? r.fix.replace(/[A-Za-z]/g, '') : '' };
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callChunk(chunk) {
  const cfg = resolveProvider({ name: 'bulkcloud', baseURL: BASE, model: MODEL, schemaMode: 'json_object', think: false, apiKeyEnv: null });
  cfg.apiKey = KEY; cfg.hasKey = true;
  for (let a = 0; a < 3; a++) {
    try {
      const raw = await Promise.race([openAICompatibleTransport(buildPrompt(chunk), { type: 'object' }, cfg), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 120000))]);
      const out = parseReview(raw);
      if (out && Object.keys(out).length) return out;
    } catch (e) { /* retry */ }
    await sleep(1500 * (a + 1));
  }
  return null;
}
const todo = cases.filter((c) => !(c.id in labels));
const chunks = []; for (let i = 0; i < todo.length; i += CHUNK) chunks.push(todo.slice(i, i + CHUNK));
let done = 0, idx = 0;
async function worker() { while (idx < chunks.length) { const ch = chunks[idx++]; const res = await callChunk(ch); if (res) { Object.assign(labels, res); save(); } done++; if (done % 5 === 0) console.log('progress', done + '/' + chunks.length, 'labels', Object.keys(labels).length); } }
console.log('bulk-cloud', MODEL, ARG, 'cases', cases.length, 'todo', todo.length, 'chunks', chunks.length);
await Promise.all(Array.from({ length: CONC }, worker));
save();
console.log('DONE bulk-cloud', MODEL, ARG, 'labels', Object.keys(labels).length, '/', cases.length);