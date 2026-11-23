// 模型语义场回填（修 abstract1 塌缩的后端 pass）：给塌缩概念打粗粒度语义场标签。
// 用法：node field-pass-model.mjs --calib=300 | --run [batch=40] | --apply
// 产出 tmp/fullcoverage/field-map.json（word→粗标签，可断点续跑）；--apply 才写 data/roots.json（备份+validate+重导出）。
import { readJsonRetry } from './safe-io.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadLexicon, validateLexicon } from '../../../src/lexicon/index.js';
import { toYaml, toOwl } from '../../../src/lexicon/export.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const T = (p) => path.join(ROOT, 'tmp/fullcoverage', p);
const MODEL = process.env.CURATE_MODEL || 'chuangyeyu/Qwen3.6-35B-A3B-IQ3_M:latest';
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const FIELDS = ['food','transport','emotion','tech','body','nature','social','health','education','commerce','city','media','speech','perception','time','space','quantity','evaluation','governance','office','everyday','family','animal','plant','abstract'];
// 与 merge-fullcoverage FIELD_MAP 一致（粗标签→现有场）
const FIELD_MAP = { tech: 'technology', technology: 'technology', food: 'food2', emotion: 'emotion2', social: 'social', body: 'health2', health: 'health2', nature: 'space', abstract: 'abstract1', education: 'education', commerce: 'commerce', transport: 'city', city: 'city', media: 'media2', speech: 'speech', perception: 'perception', time: 'time', space: 'space', quantity: 'quantity', evaluation: 'evaluation', governance: 'governance', office: 'office', everyday: 'everyday2a', family: 'social', animal: 'animal3', plant: 'plant1' };
const family = (f) => String(f || '').replace(/[0-9].*$/, '');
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
function collapsedSet() {
  const roots = readJsonRetry(D('roots.json'));
  const dw = new Set(Object.keys(readJsonRetry(T('drafts-mapull.json')).results));
  return { roots, list: roots.filter((r) => r.field === 'abstract1' && dw.has(r.lemma_zh)) };
}
async function ask(pairs) {
  const prompt = '你是中文语义场标注器。为每个词从固定标签中选择一个语义场（只输出标签本身，拿不准选 abstract）。\n可选标签：' + FIELDS.join('/') + '\n严格输出 JSON：{"results":[{"word":"...","field":"标签"}]}\n词表（词｜释义）：\n'
    + pairs.map(([w, d]) => `- ${w}｜${(d || '').slice(0, 40)}`).join('\n');
  for (let a = 0; a < 2; a++) {
    try {
      const r = await fetch('http://localhost:11434/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 2000, num_ctx: 6000 }, messages: [{ role: 'user', content: prompt }] }), signal: AbortSignal.timeout(240000) });
      const j = await r.json(); const txt = (j.message && j.message.content) || '';
      const p = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
      if (Array.isArray(p.results)) { const out = {}; for (const x of p.results) if (x && typeof x.word === 'string' && FIELDS.includes(x.field)) out[x.word] = x.field; return out; }
    } catch (e) { /* retry */ }
    await new Promise((r2) => setTimeout(r2, 1500));
  }
  return null;
}
const CALIB_N = arg('calib', null);
const mode = CALIB_N ? 'calib' : process.argv.includes('--apply') ? 'apply' : 'run';
const defs = defIndex();
if (mode === 'calib') {
  const N = Number(arg('calib', '300'));
  const roots = readJsonRetry(D('roots.json'));
  const dw = new Set(Object.keys(readJsonRetry(T('drafts-mapull.json')).results));
  // 可比性：只取"同样由粗标签管线标注"的概念（field ∈ FIELD_MAP 值域），否则是与细粒度 legacy 场比，数字不可解释
  const COARSE = new Set(Object.values(FIELD_MAP));
  const labeled = roots.filter((r) => COARSE.has(r.field) && !dw.has(r.lemma_zh) && defs.get(r.lemma_zh));
  const legacy = roots.filter((r) => r.field !== 'abstract1' && !COARSE.has(r.field) && !dw.has(r.lemma_zh) && defs.get(r.lemma_zh));
  console.log('可比样本(粗标签管线):', labeled.length, '| 细粒度 legacy(仅参考):', legacy.length);
  const sample = labeled.filter((_, i) => i % Math.max(1, Math.floor(labeled.length / N)) === 0).slice(0, N);
  const map = {}; for (const s of sample) map[s.lemma_zh] = s.field;
  const bs = Number(arg('batch', '40')); let same = 0, fam = 0, got = 0;
  for (let i = 0; i < sample.length; i += bs) {
    const chunk = sample.slice(i, i + bs).map((r) => [r.lemma_zh, defs.get(r.lemma_zh)]);
    const res = await ask(chunk); if (!res) continue;
    for (const [w] of chunk) {
      const pred = res[w]; if (!pred) continue; got++;
      if (FIELD_MAP[pred] === map[w]) same++;
      if (family(FIELD_MAP[pred]) === family(map[w]) || FIELD_MAP[pred] === map[w]) fam++;
    }
    process.stdout.write('\rcalib ' + got + '/' + sample.length + ' 精确=' + (got ? (same / got).toFixed(3) : '-') + ' 同族=' + (got ? (fam / got).toFixed(3) : '-'));
  }
  console.log('\n校准样本', sample.length, '已标注', got, '映射后精确一致', (got ? same / got : 0).toFixed(3), '同族一致', (got ? fam / got : 0).toFixed(3));
  process.exit(0);
}
if (mode === 'apply') {
  const fm = JSON.parse(fs.readFileSync(T('field-map.json'), 'utf8'));
  const { roots, list } = collapsedSet();
  const byId = new Map(roots.map((r) => [r.id, r]));
  let upd = 0, miss = 0; const dist = new Map();
  for (const c of list) {
    const f = fm[c.lemma_zh];
    if (!f || !FIELDS.includes(f)) { miss++; continue; }
    const target = FIELD_MAP[f] || 'abstract1';
    if (target === 'abstract1') { miss++; continue; }
    byId.get(c.id).field = target; upd++; dist.set(target, (dist.get(target) || 0) + 1);
  }
  const after = new Map(); for (const r of roots) after.set(r.field, (after.get(r.field) || 0) + 1);
  console.log(JSON.stringify({ collapsed: list.length, updated: upd, leftAbstract1: miss, abstract1After: after.get('abstract1'), fields: after.size, max: [...after].sort((a, b) => b[1] - a[1])[0] }, null, 1));
  if (after.size !== 194) { console.error('字段数变化，中止'); process.exit(1); }
  const { valid, errors } = validateLexicon(roots);
  if (!valid) { console.error('validate 失败', errors.slice(0, 5)); process.exit(1); }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const bak = path.join(ROOT, 'data', '_field-backup-' + stamp); fs.mkdirSync(bak, { recursive: true });
  const buf = fs.readFileSync(D('roots.json'));
  fs.writeFileSync(path.join(bak, 'roots.json'), buf);
  fs.writeFileSync(path.join(bak, 'SHA256.json'), JSON.stringify({ 'roots.json': crypto.createHash('sha256').update(buf).digest('hex') }, null, 2));
  fs.writeFileSync(D('roots.json'), JSON.stringify(roots, null, 1) + '\n');
  fs.writeFileSync(D('roots.yaml'), toYaml(roots));
  fs.writeFileSync(D('diwen-ontology.owl'), toOwl(roots));
  console.log('已写 roots.json/yaml/owl，备份', bak);
  process.exit(0);
}
// run：回填全部塌缩概念（可续跑）
const { list } = collapsedSet();
const mapPath = T('field-map.json');
const done = fs.existsSync(mapPath) ? JSON.parse(fs.readFileSync(mapPath, 'utf8')) : {};
const todo = list.map((r) => r.lemma_zh).filter((w) => !(w in done));
const uniq = [...new Set(todo)];
const bs = Number(arg('batch', '40'));
console.log('塌缩概念', list.length, '待标注', uniq.length, 'batch', bs, 'model', MODEL);
let n = 0;
for (let i = 0; i < uniq.length; i += bs) {
  const chunk = uniq.slice(i, i + bs).map((w) => [w, defs.get(w) || '']);
  const res = await ask(chunk);
  for (const [w] of chunk) done[w] = (res && res[w]) || 'abstract';
  n++;
  if (n % 20 === 0) { fs.writeFileSync(mapPath, JSON.stringify(done)); console.log('progress', Object.keys(done).length, '/', uniq.length); }
}
fs.writeFileSync(mapPath, JSON.stringify(done));
console.log('DONE field-map 条目', Object.keys(done).length);
