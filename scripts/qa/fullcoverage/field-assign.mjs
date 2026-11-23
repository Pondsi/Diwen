// 语义场零模型分配器（修 mapull 策展 field 塌缩：curate-local 提示不含 field → 全部落 abstract1）。
// 训练集 = 非 abstract1 且 lemma 不来自 mapull 草案的老概念（19,683，人工/子代理策展有可信场）。
// 特征 = lemma_zh 字 unigram(×3)+bigram(×2) + 定义汉字 unigram/bigram(×1)，IDF 加权余弦，kNN 加权投票。
// 用法：node field-assign.mjs --validate | --apply [--minSim=0.12] [--minVotes=4]
import { readJsonRetry } from './safe-io.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const MIN_SIM = Number(arg('minSim', '0.12'));
const MIN_VOTES = Number(arg('minVotes', '4'));

function feats({ lemma, def, nsm, bfo }) {
  const out = new Map();
  const add = (t, w) => out.set(t, (out.get(t) || 0) + w);
  for (const p of (Array.isArray(nsm) ? nsm : [])) add('N:' + p, 2);
  if (bfo) add('F:' + bfo, 1);
  const lc = [...(lemma || '')].filter((c) => /[一-鿿]/.test(c));
  for (const c of lc) add('u' + c, 3);
  for (let i = 0; i + 1 < lc.length; i++) add('b' + lc[i] + lc[i + 1], 2);
  const dc = [...(def || '')].filter((c) => /[一-鿿]/.test(c));
  for (const c of dc) add('U' + c, 1);
  for (let i = 0; i + 1 < dc.length; i += 1) add('B' + dc[i] + dc[i + 1], 1);
  return out;
}
// 定义索引：surface → 首义 definitionZh（gold+bulk+verified）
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
export function buildCorpus() {
  const roots = readJsonRetry(D('roots.json'));
  const drafts = readJsonRetry(path.join(ROOT, 'tmp/fullcoverage/drafts-mapull.json'));
  const dw = new Set(Object.keys(drafts.results));
  const defs = defIndex();
  const train = [];
  for (const r of roots) {
    if (r.field === 'abstract1' || !r.lemma_zh) continue;
    if (dw.has(r.lemma_zh)) continue; // 只用未受塌缩影响的可信老概念
    train.push({ id: r.id, field: r.field, lemma: r.lemma_zh, def: defs.get(r.lemma_zh) || '', nsm: r.nsm, bfo: r.bfo_type });
  }
  const collapsed = roots.filter((r) => r.field === 'abstract1' && dw.has(r.lemma_zh));
  return { roots, train, collapsed, dw };
}
export function makeIndex(train) {
  const docs = train.map((t) => feats(t));
  const df = new Map();
  for (const f of docs) for (const k of f.keys()) df.set(k, (df.get(k) || 0) + 1);
  const N = docs.length;
  const idf = (k) => Math.log(1 + N / (1 + (df.get(k) || 0)));
  const norm = docs.map((f) => { let s = 0; for (const [k, w] of f) s += (w * idf(k)) ** 2; return Math.sqrt(s) || 1; });
  const inv = new Map(); // feature → [{d, w}]
  docs.forEach((f, i) => {
    for (const [k, w] of f) {
      const ww = (w * idf(k)) / norm[i];
      if (!inv.has(k)) inv.set(k, []);
      inv.get(k).push({ d: i, w: ww });
    }
  });
  return { docs, inv, idf, norm, df, N, train };
}
export function classify(idx, obj, { k = 7, minSim = MIN_SIM, minVotes = MIN_VOTES } = {}) {
  const q = feats(obj);
  const qn = Math.sqrt([...q].reduce((a, [kk, w]) => a + (w * idx.idf(kk)) ** 2, 0)) || 1;
  const score = new Map();
  for (const [feat, w] of q) {
    const postings = idx.inv.get(feat); if (!postings) continue;
    const qw = (w * idx.idf(feat)) / qn;
    for (const p of postings) score.set(p.d, (score.get(p.d) || 0) + qw * p.w);
  }
  const top = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, k);
  if (!top.length) return { field: null, sim: 0, votes: 0 };
  const votes = new Map();
  for (const [d, s] of top) { const f = idx.train[d].field; votes.set(f, (votes.get(f) || 0) + s); }
  const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
  const sim = top[0][1];
  const supportCount = top.filter(([d]) => idx.train[d].field === best[0]).length;
  if (sim < minSim || supportCount < minVotes) return { field: null, sim, votes: supportCount };
  return { field: best[0], sim, votes: supportCount };
}
if (process.argv[1] && process.argv[1].includes('field-assign')) {
  const { roots, train, collapsed } = buildCorpus();
  const idx = makeIndex(train);
  if (process.argv.includes('--validate')) {
    // 10% 留出验证（按 id 稳定切分，非随机漂移）
    const hold = train.filter((t) => t.id % 10 === 0);
    const fitSet = train.filter((t) => t.id % 10 !== 0);
    const fit = makeIndex(fitSet);
    let ok = 0, cov = 0;
    for (const t of hold) {
      const c = classify(fit, t);
      if (c.field) { cov++; if (c.field === t.field) ok++; }
    }
    console.log('留出集:', hold.length, '覆盖(接受)率:', (cov / hold.length).toFixed(3), '接受内准确率:', cov ? (ok / cov).toFixed(3) : 'n/a', 'minSim=' + MIN_SIM, 'minVotes=' + MIN_VOTES);
    for (const t of hold.slice(0, 8)) console.log(' 例:', t.lemma, '真实', t.field, '→ 预测', JSON.stringify(classify(fit, t).field));
    process.exit(0);
  }
  if (process.argv.includes('--apply')) {
    const defs = defIndex();
    let assigned = 0, kept = 0; const dist = new Map();
    const byId = new Map(roots.map((r) => [r.id, r]));
    for (const c of collapsed) {
      const r = byId.get(c.id);
      const res = classify(idx, { lemma: r.lemma_zh, def: defs.get(r.lemma_zh) || '', nsm: r.nsm, bfo: r.bfo_type });
      if (res.field) { r.field = res.field; assigned++; dist.set(res.field, (dist.get(res.field) || 0) + 1); } else kept++;
    }
    const after = new Map(); for (const r of roots) after.set(r.field, (after.get(r.field) || 0) + 1);
    console.log(JSON.stringify({ collapsed: collapsed.length, assigned, keptInAbstract1: kept, abstract1After: after.get('abstract1'), maxField: [...after].sort((a, b) => b[1] - a[1])[0], fields: after.size }, null, 1));
    console.log('去向 top10:', [...dist].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => k + '=' + v).join(', '));
    if (after.size !== 194) { console.error('字段数变化，中止'); process.exit(1); }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const bak = path.join(ROOT, 'data', '_field-backup-' + stamp);
    fs.mkdirSync(bak, { recursive: true });
    const buf = fs.readFileSync(D('roots.json'));
    fs.writeFileSync(path.join(bak, 'roots.json'), buf);
    fs.writeFileSync(path.join(bak, 'SHA256.json'), JSON.stringify({ 'roots.json': crypto.createHash('sha256').update(buf).digest('hex') }, null, 2));
    fs.writeFileSync(D('roots.json'), JSON.stringify(roots, null, 1) + '\n');
    console.log('已写 roots.json，备份', bak);
    process.exit(0);
  }
  console.log('用法: --validate | --apply');
}
