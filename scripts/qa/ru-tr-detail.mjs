import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

const lang = process.argv[2];
const samples = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
const pack = loadSurfacePack(lang);
const parts = loadParticlePack(lang);
const rows = [];
for (const line of samples) {
  const m = matchSurfaces(line, lang, { pack, particles: parts });
  const covered = new Map();
  for (const sp of m.spans) for (let k = sp.start; k < sp.end; k++) covered.set(k, 'C' + sp.id);
  for (const sp of m.particleSpans) for (let k = sp.start; k < sp.end; k++) covered.set(k, 'P' + sp.role);
  const re = /[\p{L}\p{M}]+/gu;
  let mm;
  while ((mm = re.exec(line))) {
    const tok = mm[0], s = mm.index;
    const marks = [];
    for (let k = s; k < s + tok.length; k++) marks.push(covered.get(k) ?? '.');
    const full = marks.every((x) => x !== '.');
    const anyC = marks.some((x) => x.startsWith('C'));
    if (!full) rows.push(`${full ? '' : 'PARTIAL'} ${tok}\t[${marks.join('')}]`);
  }
}
const uniq = new Map();
for (const r of rows) uniq.set(r, (uniq.get(r) || 0) + 1);
console.log(uniq.size ? [...uniq.keys()].join('\n') : 'none');
