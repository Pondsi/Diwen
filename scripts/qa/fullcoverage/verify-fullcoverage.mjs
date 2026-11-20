// 全覆盖验收：content-words 28569 是否全部已策展（content→概念 / proper·function→verbatim）。
// 用法：node verify-fullcoverage.mjs
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const dir = new URL('tmp/fullcoverage/', D);
const cw = JSON.parse(fs.readFileSync(new URL('content-words.json', dir), 'utf8')).words.map((w) => w.word);
const done = new Map();
for (const f of fs.readdirSync(dir)) {
  if (/^(main-drafts-\d+|drafts-shard-\d+|mech-proper|sub-drafts-[A-Z]|drafts-local)\.json$/.test(f)) {
    try { const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')); for (const [k, v] of Object.entries(j.results || {})) { const prev = done.get(k); const bad = (t) => t === 'error' || t === 'unknown' || t === undefined; if (bad(prev) && !bad(v.type)) done.set(k, v.type); else if (!done.has(k)) done.set(k, v.type); } } catch (e) {}
  }
}
const missing = cw.filter((w) => !done.has(w));
const byType = {};
for (const w of cw) { const t = done.get(w) || 'MISSING'; byType[t] = (byType[t] || 0) + 1; }
const roots = JSON.parse(fs.readFileSync(new URL('data/roots.json', D), 'utf8'));
const cand = JSON.parse(fs.readFileSync(new URL('data/zh-sense-candidates.json', D), 'utf8'));
console.log('content-words total:', cw.length);
console.log('drafted:', done.size, '| coverage:', ((cw.length - missing.length) / cw.length * 100).toFixed(2) + '%');
console.log('byType:', JSON.stringify(byType));
console.log('MISSING:', missing.length, missing.slice(0, 30).join(','));
console.log('roots:', roots.length, '| candidate surfaces:', cand.entries.length, '| senses:', cand.entries.reduce((n, e) => n + e.senses.length, 0));
const emptyPy = roots.filter((r) => !r.pinyin || !r.pinyin.length).length;
console.log('empty-pinyin:', emptyPy);