import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

const LANGS = process.argv.slice(2).length ? process.argv.slice(2) : ['ru', 'tr'];
const out = [];
for (const lang of LANGS) {
  const samples = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = loadSurfacePack(lang);
  const parts = loadParticlePack(lang);
  let content = 0, matched = 0, pchars = 0;
  const missing = new Map();
  for (const line of samples) {
    const m = matchSurfaces(line, lang, { pack, particles: parts });
    content += m.contentChars; matched += m.matchedChars; pchars += m.particleChars;
    const covered = new Set();
    for (const sp of m.spans) for (let k = sp.start; k < sp.end; k++) covered.add(k);
    for (const sp of m.particleSpans) for (let k = sp.start; k < sp.end; k++) covered.add(k);
    const re = /[\p{L}\p{M}]+/gu;
    let mm;
    while ((mm = re.exec(line))) {
      const tok = mm[0];
      const s = mm.index, e = s + tok.length;
      let all = true;
      for (let k = s; k < e; k++) if (!covered.has(k)) { all = false; break; }
      if (!all) missing.set(tok.toLowerCase(), (missing.get(tok.toLowerCase()) || 0) + 1);
    }
  }
  out.push(`== ${lang} cov=${(matched / content * 100).toFixed(1)}% understood=${((matched + pchars) / content * 100).toFixed(1)}% content=${content} missing types=${missing.size}`);
  const arr = [...missing.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [t, c] of arr) out.push(`   ${t}\t${c}`);
}
fs.writeFileSync('tmp/_ru-tr-audit.txt', out.join('\n') + '\n', 'utf8');
console.log(out.join('\n'));
