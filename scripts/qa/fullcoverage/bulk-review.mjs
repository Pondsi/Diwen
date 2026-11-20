// bulk 代批盲审 runner（round186 Phase 2）：对 bulk 待验 content 义逐义盲审，1-D pro+flash 双模型。
// 盲输入仅 surface+sense_key+definitionZh+lemma_zh+概念lemma（不带 source/curator），判 accurate/needs-fix/reject。
// 增量持久化+断点续跑+超时守卫+失败拆小重试。key 仅内存（1-D，严禁 cc/ultraspeed）。semanticApproval=false。
// 用法：node scripts/qa/fullcoverage/bulk-review.mjs [sliceStart=0] [sliceSize=300] [conc=2] [chunk=4] [timeout=150000]
//   按 content 义序号切片（跨会话续跑）；输出 tmp/fullcoverage/bulkreview/label-<model>.json。
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const START = parseInt(process.argv[2] || '0', 10);
const SIZE = parseInt(process.argv[3] || '300', 10);
const CONC = parseInt(process.argv[4] || '2', 10);
const CHUNK = parseInt(process.argv[5] || '4', 10);
const TIMEOUT = parseInt(process.argv[6] || '150000', 10);
const KEY_PATH = process.env.DIWEN_KEYS_FILE || 'C:/Users/p/.openclaw/workspace/大龙虾互动区/12-D.txt';
function loadKeys() {
  const txt = fs.readFileSync(KEY_PATH, 'utf8'); const keys = {}; let cur = null, base = null;
  for (const l of txt.split('\n')) { const t = l.trim(); if (!t) continue;
    if (/^[^:：]+[:：]\s*$/.test(t)) cur = t.replace(/[:：]\s*$/, '');
    else if (t.startsWith('sk-')) keys[cur] = t; else if (t.startsWith('http')) base = t; }
  return { keys, base: process.env.DIWEN_CLOUD_BASE || base || 'https://8888ok.cc/v1' };
}
const { keys, base } = loadKeys();
if (!keys['1-D']) { console.error('NO_1-D_KEY'); process.exit(1); }
const lex = readJ('data/roots.json');
const lemmaById = new Map(lex.map((r) => [r.id, r.lemma_zh]));
const bulk = readJ('data/zh-sense-candidates-bulk.json');
// 全部 content 义（verbatim=false），稳定序号（surface 排序 + sense_key）。
const all = [];
for (const e of bulk.entries) for (const s of e.senses || []) {
  if (s.verbatim || s.concept == null) continue;
  all.push({ id: e.surface + '#' + s.sense_key, surface: e.surface, sense_key: s.sense_key, definitionZh: s.definitionZh || '', lemma_zh: lemmaById.get(s.concept) || '', concept: s.concept });
}
all.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const cases = all.slice(START, START + SIZE);
const outBase = new URL('tmp/fullcoverage/bulkreview/', D);
fs.mkdirSync(outBase, { recursive: true });
fs.writeFileSync(new URL('cases-' + START + '.json', outBase), JSON.stringify({ format: 'diwen-bulk-review-cases/1', semanticApproval: false, start: START, size: SIZE, totalContent: all.length, cases }, null, 1) + '\n');
const schema = { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, verdict: { type: 'string', enum: ['accurate', 'needs-fix', 'reject'] }, fix: { type: 'string' } }, required: ['id', 'verdict'] } } }, required: ['results'] };
const MODELS = ['deepseek-v4-pro', 'deepseek-v4-flash'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const partPath = (m) => new URL('label-' + m.replace(/[:/]/g, '_') + '.json', outBase);
const labels = {};
for (const m of MODELS) { const p = partPath(m); labels[m] = fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, 'utf8')).labels || {}) : {}; }
function save(m) { fs.writeFileSync(partPath(m), JSON.stringify({ format: 'diwen-bulk-review-blind/1', model: m, keyLabel: '1-D', family: 'deepseek', semanticApproval: false, blind: true, n: Object.keys(labels[m]).length, labels: labels[m] }, null, 1) + '\n'); }
function buildPrompt(chunk) {
  const L = ['你是迪文义项质量盲审器。对每个中文义项判断其策展质量（独立判断，不看来源）：',
    'accurate=定义忠实准确反映该词该义（辞书风格纯中文）、lemma_zh 与定义一致、概念归属合理；',
    'needs-fix=方向对但定义/措辞需修正（fix 给纯中文修正定义）；reject=定义错误/英文泄漏/非真实词义/概念错挂。',
    '严格输出 JSON：{"results":[{"id":"...","verdict":"accurate|needs-fix|reject","fix":"..."}]}。', ''];
  for (const c of chunk) {
    L.push('[' + c.id + '] 词：' + c.surface + ' ｜ 义键：' + c.sense_key + ' ｜ 概念lemma：' + c.lemma_zh);
    L.push('  定义：' + c.definitionZh);
  }
  return L.join('\n');
}
function parseReview(text, chunk) {
  const t = String(text || ''); let p = null;
  try { p = JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) try { p = JSON.parse(t.slice(a, b + 1)); } catch {} }
  if (!p || !Array.isArray(p.results)) return null;
  const out = {};
  for (const r of p.results) if (r && typeof r.id === 'string' && ['accurate', 'needs-fix', 'reject'].includes(r.verdict)) out[r.id] = { verdict: r.verdict, fix: typeof r.fix === 'string' ? r.fix.replace(/[A-Za-z]/g, '') : '' };
  return out;
}
async function callChunk(chunk, model) {
  const cfg = resolveProvider({ name: 'bulkreview', baseURL: base, model, schemaMode: 'strict', think: false, apiKeyEnv: null });
  cfg.apiKey = keys['1-D']; cfg.hasKey = true;
  const prompt = buildPrompt(chunk); let lastErr = '';
  for (let a = 0; a < 3; a++) {
    try {
      const raw = await withTimeout(openAICompatibleTransport(prompt, schema, cfg), TIMEOUT);
      const out = parseReview(raw, chunk);
      if (out && Object.keys(out).length) return out;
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
      const t = tasks[idx++]; const res = await callChunk(t.chunk, t.model);
      if (res) { Object.assign(labels[t.model], res); save(t.model); done++; } else { skipped++; failed.push(t); }
      if (done % 10 === 0) console.log('progress done', done, 'skipped', skipped, '| pro', Object.keys(labels[MODELS[0]]).length, 'flash', Object.keys(labels[MODELS[1]]).length, '/', cases.length);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
}
console.log('start bulk-review slice', START, 'size', SIZE, '| totalContent', all.length, 'cases', cases.length, '| conc', CONC, 'chunk', CHUNK);
let tasks = buildTasks();
console.log('tasks', tasks.length, 'chunks');
await runPool(tasks);
if (failed.length) { console.log('retry failed as small(2)', failed.length); const retry = failed.splice(0); for (const t of retry) for (let i = 0; i < t.chunk.length; i += 2) { const res = await callChunk(t.chunk.slice(i, i + 2), t.model); if (res) { Object.assign(labels[t.model], res); save(t.model); done++; } } }
for (const m of MODELS) save(m);
console.log('DONE bulk-review pro', Object.keys(labels[MODELS[0]]).length, 'flash', Object.keys(labels[MODELS[1]]).length, '/', cases.length);