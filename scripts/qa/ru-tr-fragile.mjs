import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

for (const lang of ['ru', 'tr']) {
  const samples = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = loadSurfacePack(lang);
  const parts = loadParticlePack(lang);
  const fragile = new Map();
  for (const line of samples) {
    const m = matchSurfaces(line, lang, { pack, particles: parts });
    for (const sp of m.spans) {
      if (sp.viaStem || sp.viaAlias) {
        const k = `${sp.surface} -> ${sp.id} (${sp.viaStem ? 'stem' : 'alias'})`;
        fragile.set(k, (fragile.get(k) || 0) + 1);
      }
    }
  }
  console.log(`== ${lang} fragile=${fragile.size}`);
  for (const [k, v] of [...fragile.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${v}\t${k}`);
}
