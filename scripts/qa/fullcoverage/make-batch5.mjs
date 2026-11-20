// T6 batch5 词源备料（round186 Phase 3）：收集尚未立概念且尚未本地策展的新词（成语/术语），供本地 batch4 完成后链式续跑。
// 排除 roots.lemma_zh + 已有本地草案键（drafts-local*.json），保 batch5 全新鲜不重复。零模型。
// 用法：node scripts/qa/fullcoverage/make-batch5.mjs [max=2000]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const MAX = parseInt(process.argv[2] || '2000', 10);
const roots = readJ('data/roots.json');
const have = new Set(roots.map((r) => r.lemma_zh));
const drafted = new Set();
for (const f of fs.readdirSync(new URL('tmp/fullcoverage/', D)).filter((x) => /^drafts-local.*\.json$/.test(x))) {
  try { const j = readJ('tmp/fullcoverage/' + f); for (const k of Object.keys(j.results || {})) drafted.add(k); } catch (e) {}
}
const sources = ['chengyu3.json', 'chengyu2.json', 'chengyu.json', 'terms.json'];
const fresh = []; const seen = new Set();
for (const s of sources) {
  let w; try { const j = readJ('tmp/fullcoverage/' + s); w = Array.isArray(j) ? j : (j.words || []); } catch (e) { continue; }
  for (const x of w) {
    if (!/^[\u4e00-\u9fff]+$/.test(x)) continue; // 纯中文过滤
    if (have.has(x) || drafted.has(x) || seen.has(x)) continue;
    seen.add(x); fresh.push(x);
  }
}
const batch = fresh.slice(0, MAX);
fs.writeFileSync(new URL('tmp/fullcoverage/batch5.json', D), JSON.stringify({ label: 'T6-batch5-fresh', n: batch.length, words: batch }, null, 1) + '\n');
console.log('batch5 fresh', batch.length, '/ available', fresh.length, '(excl roots', have.size, '+ drafted', drafted.size, ')');
console.log('sample', batch.slice(0, 10).join(','));