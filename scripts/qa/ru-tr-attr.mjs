import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = loadSurfacePack(lang);
  const parts = loadParticlePack(lang);
  const run = (opts) => {
    let c = 0, m = 0, p = 0;
    for (const l of lines) {
      const r = matchSurfaces(l, lang, { pack, particles: parts, ...opts });
      c += r.contentChars; m += r.matchedChars; p += r.particleChars;
    }
    return { cov: +(m / c * 100).toFixed(1), und: +((m + p) / c * 100).toFixed(1), m, c, p };
  };
  const withP = run({});
  const noP = run({ particles: false });
  console.log(lang, 'with particles:', withP, ' | particles off:', noP);
}
