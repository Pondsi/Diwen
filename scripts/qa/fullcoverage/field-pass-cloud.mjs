// 云端第二家族（mimo flash）语义场标注：与本地 35B 交叉，仅一致者写场（方案 C）。
// 密钥从 gitignored 的 tmp/.mimokey 读入内存，绝不打印；结束后可删除该文件。
// 用法：node field-pass-cloud.mjs --calib=300 | --run [batch=100 conc=6] [--base= --model= --keyfile=tmp/.dskey --out=field-map-ds.json --words=disagree.json]
import { readJsonRetry } from './safe-io.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const T = (p) => path.join(ROOT, 'tmp/fullcoverage', p);
const argOf = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const BASE = argOf('base', process.env.CLOUD_BASE || 'https://api.xiaomimimo.com/v1');
const MODEL = argOf('model', process.env.CLOUD_MODEL || 'mimo-v2.6-flash');
const KEY = fs.readFileSync(path.join(ROOT, argOf('keyfile', 'tmp/.mimokey')), 'utf8').trim();
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const FIELDS = ['food','transport','emotion','tech','body','nature','social','health','education','commerce','city','media','speech','perception','time','space','quantity','evaluation','governance','office','everyday','family','animal','plant','abstract'];
const FIELD_MAP = { tech: 'technology', technology: 'technology', food: 'food2', emotion: 'emotion2', social: 'social', body: 'health2', health: 'health2', nature: 'space', abstract: 'abstract1', education: 'education', commerce: 'commerce', transport: 'city', city: 'city', media: 'media2', speech: 'speech', perception: 'perception', time: 'time', space: 'space', quantity: 'quantity', evaluation: 'evaluation', governance: 'governance', office: 'office', everyday: 'everyday2a', family: 'social', animal: 'animal3', plant: 'plant1' };
function defIndex() {
  const m = new Map();
  for (const f of ['zh-sense-candidates.json', 'zh-sense-candidates-bulk.json', 'zh-sense-candidates-verified.json']) {
    let j; try { j = JSON.parse(fs.readFileSync(D(f), 'utf8')); } catch (e) { continue; }
    for (const e of j.entries || []) {
      if (m.has(e.surface)) continue;
      const s = (e.senses || []).find((x) => x.definitionZh && !x.verbatim);
      if (s) m.set(e.surface, s.definitionZh);
    }
  }
  return m;
}
function prompt(pairs) {
  return '你是中文语义场标注器。为每个词从固定标签中选择一个语义场（只输出标签本身，拿不准选 abstract）。\n可选标签：' + FIELDS.join('/') + '\n严格输出 JSON：{"results":[{"word":"...","field":"标签"}]}\n词表（词｜释义）：\n'
    + pairs.map(([w, d]) => `- ${w}｜${(d || '').slice(0, 40)}`).join('\n');
}
async function ask(pairs, attempt = 0) {
  try {
    const r = await fetch(BASE.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY },
      body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: prompt(pairs) }], temperature: 0.1, max_tokens: Math.min(9000, pairs.length * 60 + 300), response_format: { type: 'json_object' } }),
      signal: AbortSignal.timeout(120000),
    });
    if (r.status === 429 || r.status >= 500) { if (attempt < 3) { await new Promise((x) => setTimeout(x, 3000 * (attempt + 1))); return ask(pairs, attempt + 1); } }
    if (!r.ok) { const t = await r.text(); if (attempt < 2 && r.status === 401) { await new Promise((x) => setTimeout(x, 2000)); return ask(pairs, attempt + 1); } console.log('HTTP', r.status, t.slice(0, 80).replace(/[A-Za-z0-9_-]{16,}/g, '<red>')); return null; }
    const j = await r.json();
    const txt = j.choices?.[0]?.message?.content || '';
    let p = null;
    try { p = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1)); }
    catch (e) { if (attempt < 2) { await new Promise((x) => setTimeout(x, 1500)); return ask(pairs, attempt + 1); } console.log('FAIL-BODY 解析失败 words=' + pairs.length + ' 长度=' + txt.length + ' 收尾=' + JSON.stringify(txt.slice(-40))); return null; }
    if (!Array.isArray(p.results)) { if (attempt < 2) { await new Promise((x) => setTimeout(x, 1500)); return ask(pairs, attempt + 1); } console.log('FAIL-BODY 无 results words=' + pairs.length + ' 键=' + JSON.stringify(Object.keys(p || {})).slice(0, 60)); return null; }
    const out = {};
    for (const x of p.results) if (x && typeof x.word === 'string' && FIELDS.includes(x.field)) out[x.word] = x.field;
    if (Object.keys(out).length < pairs.length * 0.5) console.log('LOW-YIELD 命中 ' + Object.keys(out).length + '/' + pairs.length + '（非法标签或漏词，未命中者留待续跑）');
    return out;
  } catch (e) { if (attempt < 2) { await new Promise((x) => setTimeout(x, 2500)); return ask(pairs, attempt + 1); } console.log('FAIL-REQ ' + (e && (e.name || e.message) || 'unknown') + ' words=' + pairs.length); return null; }
}
const defs = defIndex();
const roots = readJsonRetry(D('roots.json'));
const dw = new Set(Object.keys(readJsonRetry(T('drafts-mapull.json')).results));
const collapsed = roots.filter((r) => r.field === 'abstract1' && dw.has(r.lemma_zh));
const outPath = T(argOf('out', 'field-map-mimo.json'));
if (arg('calib', null)) {
  const local = JSON.parse(fs.readFileSync(T('field-map.json'), 'utf8'));
  const N = Number(arg('calib', '300'));
  const pool = collapsed.filter((c) => local[c.lemma_zh]);
  const sample = pool.filter((_, i) => i % Math.max(1, Math.floor(pool.length / N)) === 0).slice(0, N);
  const bs = 40; let agree = 0, got = 0;
  for (let i = 0; i < sample.length; i += bs) {
    const chunk = sample.slice(i, i + bs).map((c) => [c.lemma_zh, defs.get(c.lemma_zh) || '']);
    const res = await ask(chunk); if (!res) continue;
    for (const [w] of chunk) { const ml = res[w]; if (!ml) continue; got++; if ((FIELD_MAP[ml] || 'abstract1') === (FIELD_MAP[local[w]] || 'abstract1')) agree++; }
    process.stdout.write('\rcloud-vs-local 可比 ' + got + ' 一致=' + (got ? (agree / got).toFixed(3) : '-'));
  }
  console.log('\n结果：可比', got, '跨家族一致率', got ? (agree / got).toFixed(3) : 'n/a', '（模型 vs 模型，独立家族）');
  process.exit(0);
}
const done = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')) : {};
// --words=<file.json> 直接指定词表（如 disagree.json / uncrossed.json）；否则从塌缩集推导
let cand;
if (arg('words', null)) {
  cand = JSON.parse(fs.readFileSync(T(arg('words')), 'utf8'));
} else {
  cand = [...new Set(collapsed.map((c) => c.lemma_zh))];
  // --onlyLocalNonAbs=1：只标"本地家族判为非 abstract"的词——共识只需要这部分，省一半以上云端时间
  if (arg('onlyLocalNonAbs', '0') === '1') {
    const local = JSON.parse(fs.readFileSync(T('field-map.json'), 'utf8'));
    cand = cand.filter((w) => local[w] && local[w] !== 'abstract');
  }
}
cand = cand.filter((w) => !(w in done));
const todo = cand;
const bs = Number(arg('batch', '100'));
const conc = Number(arg('conc', '6'));
console.log('云端标注 family=mimo model=' + MODEL, '待标注', todo.length, 'batch', bs, 'conc', conc);
let n = 0, failed = 0;
for (let i = 0; i < todo.length; i += bs * conc) {
  const group = [];
  for (let c = 0; c < conc; c++) { const sl = todo.slice(i + c * bs, i + (c + 1) * bs); if (sl.length) group.push(sl.map((w) => [w, defs.get(w) || ''])); }
  const res = await Promise.all(group.map((p) => ask(p)));
  // 失败组不写 abstract（API 失败不得污染语义统计），留待续跑重试
  res.forEach((r, k) => { if (!r) { failed += group[k].length; return; } for (const [w] of group[k]) if (r[w]) done[w] = r[w]; });
  n += group.length;
  if (n % 6 === 0) { fs.writeFileSync(outPath, JSON.stringify(done)); console.log('progress', Object.keys(done).length, '/', todo.length, '失败待重试', failed); }
}
fs.writeFileSync(outPath, JSON.stringify(done));
console.log('DONE mimo field-map 条目', Object.keys(done).length);
