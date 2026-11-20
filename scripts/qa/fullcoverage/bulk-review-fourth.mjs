// 方案B（主人裁定 round186-续）：bulk pending 第四家族仲裁。family=ollama-qwen8b（qwen3:8b，独立于 qwen4/ollama-local-27b/mimo）。
// 单线程（主人令本地不可并发）。读 bulkrefine/fourth-N.json，/api/chat format:json。补票后 bulk-consensus --majority 超多数（≥3/4）裁定。
// 用法：node scripts/qa/fullcoverage/bulk-review-fourth.mjs <fourth-N> [model=qwen3:8b] [family=ollama-qwen8b] [batch=6]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const ARG = process.argv[2] || 'fourth-0';
const MODEL = process.argv[3] || 'qwen3:8b';
const FAMILY = process.argv[4] || 'ollama-qwen8b';
const BATCH = parseInt(process.argv[5] || '6', 10);
const casesFile = 'tmp/fullcoverage/bulkrefine/' + (ARG.startsWith('fourth-') ? ARG : 'fourth-' + ARG) + '.json';
const cases = readJ(casesFile).cases;
const outPath = new URL('tmp/fullcoverage/bulkreview/label-' + MODEL.replace(/[:/]/g, '_') + '-' + ARG + '.json', D);
const labels = fs.existsSync(outPath) ? (JSON.parse(fs.readFileSync(outPath, 'utf8')).labels || {}) : {};
function save() { fs.writeFileSync(outPath, JSON.stringify({ format: 'diwen-bulk-review-blind/1', model: MODEL, family: FAMILY, semanticApproval: false, blind: true, start: ARG, n: Object.keys(labels).length, labels }, null, 1) + '\n'); }
function buildPrompt(batch) {
  const L = ['你是迪文义项质量盲审器（第四家族独立仲裁）。对每个中文义项独立判断（不看来源/他族裁定）：',
    'accurate=定义忠实准确纯中文辞书风格、lemma_zh与定义一致、概念归属合理；',
    'needs-fix=方向对但定义需修正(fix给纯中文修正定义)；reject=定义错误/英文泄漏/非真实词义/概念错挂。',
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
async function callBatch(batch) {
  for (let a = 0; a < 2; a++) {
    try {
      const r = await fetch('http://localhost:11434/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 2000 }, messages: [{ role: 'user', content: buildPrompt(batch) }] }), signal: AbortSignal.timeout(180000) });
      const j = await r.json(); const out = parseReview((j.message && j.message.content) || '');
      if (out && Object.keys(out).length) return out;
    } catch (e) { /* retry */ }
    await sleep(1500);
  }
  return null;
}
const todo = cases.filter((c) => !(c.id in labels));
const batches = []; for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
console.log('start fourth-family', ARG, MODEL, FAMILY, '| cases', cases.length, 'todo', todo.length, '(单线程)');
let done = 0, failed = 0;
for (const b of batches) {
  const res = await callBatch(b);
  if (res) { Object.assign(labels, res); save(); done++; }
  else { failed++; for (const c of b) labels[c.id] = { verdict: 'needs-fix', fix: '' }; save(); }
  if (done % 10 === 0) console.log('fourth progress done', done, 'failed', failed, 'labels', Object.keys(labels).length, '/', cases.length);
}
save();
console.log('DONE fourth-family', ARG, 'labels', Object.keys(labels).length, '/', cases.length, 'failed', failed);