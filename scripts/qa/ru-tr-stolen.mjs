import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

// 找出「被粒子层抢走」的词形：同时存在于 surfaces 与 particles，且在语料里确实被算成粒子
for (const lang of ['ru', 'tr']) {
  const samples = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = loadSurfacePack(lang);
  const parts = loadParticlePack(lang);
  const stolen = new Map();
  for (const line of samples) {
    const m = matchSurfaces(line, lang, { pack, particles: parts });
    for (const sp of m.particleSpans) {
      const low = sp.surface.toLowerCase();
      const hasConcept = Object.prototype.hasOwnProperty.call(pack.concepts, sp.surface)
        || Object.prototype.hasOwnProperty.call(pack.concepts, low);
      if (hasConcept) stolen.set(`${sp.surface}(${sp.role})`, (stolen.get(`${sp.surface}(${sp.role})`) || 0) + (sp.end - sp.start));
    }
  }
  console.log(`== ${lang}: 同时有概念词条却被判为粒子的词形 ${stolen.size}`);
  for (const [k, v] of [...stolen.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${v}\t${k}`);
}
