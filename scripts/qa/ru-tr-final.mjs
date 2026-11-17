import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';
for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = loadSurfacePack(lang);
  const parts = loadParticlePack(lang);
  const per = [];
  let c = 0, m = 0, p = 0;
  for (const l of lines) {
    const r = matchSurfaces(l, lang, { pack, particles: parts });
    c += r.contentChars; m += r.matchedChars; p += r.particleChars;
    per.push(Math.round(r.coverage * 100));
  }
  console.log(`${lang}: cov=${(m / c * 100).toFixed(1)}% und=${((m + p) / c * 100).toFixed(1)}% (${m}/${c})`);
  console.log(`  逐句: ${per.join(',')}`);
  console.log(`  100% 句数: ${per.filter((x) => x === 100).length}/${per.length}`);
}
