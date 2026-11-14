import { listLanguages, loadSurfacePack, SURFACE_DIR } from '../src/lexicon/surfaces.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const langs = listLanguages();
const rows = [];
for (const l of langs) {
  const p = loadSurfacePack(l);
  rows.push({ lang: l, count: Object.keys(p.concepts).length, script: p.script });
}
rows.sort((a, b) => a.lang.localeCompare(b.lang));
for (const r of rows) console.log(r.lang.padEnd(6), String(r.count).padStart(5), r.script);
console.log('TOTAL langs:', rows.length);
writeFileSync(join(SURFACE_DIR, '..', 'surface-counts.json'), JSON.stringify(rows, null, 1));