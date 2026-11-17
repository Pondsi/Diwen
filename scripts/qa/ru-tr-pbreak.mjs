import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

// 统计：被当作「语法粒子」解释、但可能其实是实义词的词形（按字符数贡献排序）
const lang = process.argv[2];
const samples = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
const pack = loadSurfacePack(lang);
const parts = loadParticlePack(lang);
const pcount = new Map();
let pchars = 0, content = 0;
for (const line of samples) {
  const m = matchSurfaces(line, lang, { pack, particles: parts });
  content += m.contentChars; pchars += m.particleChars;
  for (const sp of m.particleSpans) {
    const k = `${sp.surface}(${sp.role})`;
    pcount.set(k, (pcount.get(k) || 0) + (sp.end - sp.start));
  }
}
const arr = [...pcount.entries()].sort((a, b) => b[1] - a[1]);
console.log(`${lang}: content=${content} particleChars=${pchars} (${(pchars / content * 100).toFixed(1)}%)`);
console.log(arr.map(([k, v]) => `${v}\t${k}`).join('\n'));
