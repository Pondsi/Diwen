import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const head = await import(pathToFileURL('tmp/_head_surfaces.mjs').href);
const cur = await import('../../src/lexicon/surfaces.js');

for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = JSON.parse(fs.readFileSync(`data/surfaces/${lang}.json`, 'utf8'));
  const parts = JSON.parse(fs.readFileSync(`data/particles/${lang}.json`, 'utf8'));
  const pm = new Map(Object.entries(parts.particles).map(([w, r]) => [w.toLowerCase(), r]));
  const lost = new Map();
  for (const line of lines) {
    const a = head.matchSurfaces(line, lang, { pack, particles: { map: pm } });
    const b = cur.matchSurfaces(line, lang, { pack, particles: { map: pm } });
    const cov = (r) => { const s = new Set(); for (const x of r.spans) for (let k = x.start; k < x.end; k++) s.add(k); return s; };
    const A = cov(a), B = cov(b);
    const re = /[\p{L}\p{M}]+/gu; let mm;
    while ((mm = re.exec(line))) {
      const tok = mm[0], st = mm.index, en = st + tok.length;
      let aAll = true, bAll = true;
      for (let k = st; k < en; k++) { if (!A.has(k)) aAll = false; if (!B.has(k)) bAll = false; }
      if (aAll && !bAll) lost.set(tok, (lost.get(tok) || 0) + 1);
    }
  }
  console.log(`${lang}: 旧匹配器命中、新匹配器丢失的词形 ${lost.size} 型`);
  console.log([...lost.entries()].sort((x, y) => y[1] - x[1]).map(([k, v]) => `${v}\t${k}`).join('\n'));
}
