import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';
const roots = new Map(JSON.parse(fs.readFileSync('data/roots.json', 'utf8')).map((r) => [r.id, r]));

for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = loadSurfacePack(lang);
  const parts = loadParticlePack(lang);
  const seen = new Map();
  for (const line of lines) {
    const m = matchSurfaces(line, lang, { pack, particles: parts });
    for (const sp of m.spans) if (sp.viaStem) seen.set(sp.surface, sp.id);
  }
  console.log(`===== ${lang} =====`);
  for (const [w, id] of seen) {
    const r = roots.get(id);
    console.log(`${w}\t${id}\t${r ? r.lemma_en + '/' + r.lemma_zh : '??'}`);
  }
}
