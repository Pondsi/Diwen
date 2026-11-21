// 逼近~10⁵人类词汇义 备料：mapull 词源过滤新词（有释义+含中文+不在roots lemma_zh）→策展片。
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const roots = readJ('data/roots.json');
const have = new Set(roots.map((r) => r.lemma_zh));
const word = readJ('tmp/fullcoverage/mapull-word.json');
const idiom = readJ('tmp/fullcoverage/mapull-idiom.json');
const wArr = Array.isArray(word) ? word : Object.values(word);
const iArr = Array.isArray(idiom) ? idiom : Object.values(idiom);
const hasCJK = (s) => /[一-鿿]/.test(s || '');
const seen = new Set();
const out = [];
function add(arr, isIdiom) {
  for (const e of arr) {
    const w = e.word || e.idiom || e.ci;
    const def = e.explanation || e.definition || '';
    if (!w || !hasCJK(w) || have.has(w) || seen.has(w)) continue;
    if (!def || def.length < 4) continue;
    seen.add(w);
    out.push(w);
  }
}
add(wArr, false); add(iArr, true);
fs.writeFileSync(new URL('tmp/fullcoverage/mapull-new.json', D), JSON.stringify({ source: 'mapull/chinese-dictionary MIT', n: out.length, words: out }, null, 1) + '\n');
console.log('mapull 新词（有释义+含中文+不在roots）:', out.length, '| word源', wArr.length, '| idiom源', iArr.length, '| roots现有', have.size);
console.log('样例:', out.slice(0, 15).join('、'));