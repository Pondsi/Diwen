// verified-bulk 增强跨家族陪审验证（task #102，定理4 Condorcet）。
// 生成家族=qwen4 子代理；陪审家族=mimo flash（独立）判每个 contrastive 定义是否忠实原义+兄弟义可区分。
// key 仅 env（CLOUD_KEY）绝不写盘。读 data/wsd-enhance-verified.json + verified-bulk 原义；输出 jury 裁定+通过率。
// 用法：CLOUD_BASE=... CLOUD_KEY=... CLOUD_MODEL=mimo-v2.6-flash node scripts/qa/fullcoverage/enhance-jury.mjs [conc=3] [chunk=8]
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const BASE = process.env.CLOUD_BASE, KEY = process.env.CLOUD_KEY, MODEL = process.env.CLOUD_MODEL || 'mimo-v2.6-flash';
const CONC = parseInt(process.argv[2] || '3', 10), CHUNK = parseInt(process.argv[3] || '8', 10);
if (!BASE || !KEY) { console.error('need CLOUD_BASE/KEY'); process.exit(1); }
const enh = readJ('data/wsd-enhance-verified.json');
const entries = enh.entries || enh;
const verified = readJ('data/zh-sense-candidates-verified.json');
const origBySurface = new Map((verified.entries || verified).map((e) => [e.surface, e.senses || []]));
const outPath = new URL('tmp/enhance-gen/jury-mimo.json', D);
const jury = fs.existsSync(outPath) ? (JSON.parse(fs.readFileSync(outPath, 'utf8')).verdicts || {}) : {};
function save() { const pass = Object.values(jury).filter((v) => v.verdict === 'faithful').length; fs.writeFileSync(outPath, JSON.stringify({ format: 'diwen-enhance-jury/1', family: 'mimo', model: MODEL, semanticApproval: false, n: Object.keys(jury).length, pass, verdicts: jury }, null, 1) + '\n'); }
function buildPrompt(batch) {
  const L = ['你是迪文义项增强质量陪审器（独立于生成家族）。对每个多义面的对比式定义判断：',
    'faithful=每个对比定义忠实保留对应原义内涵、纯中文、且与兄弟义有可区分区别特征；',
    'unfaithful=某定义偏离原义/臆造/英文泄漏/与兄弟义无法区分。',
    '严格输出JSON：{"results":[{"surface":"...","verdict":"faithful|unfaithful","issue":"..."}]}。', ''];
  for (const sf of batch) {
    const orig = origBySurface.get(sf) || [];
    const con = entries[sf].contrastive || {};
    L.push('【' + sf + '】原义：');
    for (const s of orig) if (con[s.sense_key]) L.push('  ' + s.sense_key + '：' + (s.definitionZh || ''));
    L.push('  对比定义：');
    for (const [k, v] of Object.entries(con)) L.push('  ' + k + '：' + v);
  }
  return L.join('\n');
}
function parse(text) {
  const t = String(text || ''); let p = null;
  try { p = JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) try { p = JSON.parse(t.slice(a, b + 1)); } catch {} }
  if (!p || !Array.isArray(p.results)) return null;
  const out = {};
  for (const r of p.results) if (r && typeof r.surface === 'string' && ['faithful', 'unfaithful'].includes(r.verdict)) out[r.surface] = { verdict: r.verdict, issue: typeof r.issue === 'string' ? r.issue.slice(0, 120) : '' };
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callChunk(chunk) {
  const cfg = resolveProvider({ name: 'enhjury', baseURL: BASE, model: MODEL, schemaMode: 'json_object', think: false, apiKeyEnv: null });
  cfg.apiKey = KEY; cfg.hasKey = true;
  for (let a = 0; a < 3; a++) {
    try {
      const raw = await Promise.race([openAICompatibleTransport(buildPrompt(chunk), { type: 'object' }, cfg), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 120000))]);
      const out = parse(raw); if (out && Object.keys(out).length) return out;
    } catch (e) { /* retry */ }
    await sleep(1500 * (a + 1));
  }
  return null;
}
const surfaces = Object.keys(entries).filter((sf) => !(sf in jury));
const chunks = []; for (let i = 0; i < surfaces.length; i += CHUNK) chunks.push(surfaces.slice(i, i + CHUNK));
let done = 0, idx = 0;
async function worker() { while (idx < chunks.length) { const ch = chunks[idx++]; const res = await callChunk(ch); if (res) { Object.assign(jury, res); save(); } done++; if (done % 5 === 0) console.log('progress', done + '/' + chunks.length, 'judged', Object.keys(jury).length); } }
console.log('enhance-jury', MODEL, 'surfaces', Object.keys(entries).length, 'todo', surfaces.length, 'chunks', chunks.length);
await Promise.all(Array.from({ length: CONC }, worker));
save();
const pass = Object.values(jury).filter((v) => v.verdict === 'faithful').length;
console.log('DONE enhance-jury faithful', pass, '/', Object.keys(jury).length, 'rate', (pass / Math.max(1, Object.keys(jury).length)).toFixed(3));