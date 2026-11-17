import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const head = await import(pathToFileURL('tmp/_head_surfaces.mjs').href);
const cur = await import('../../src/lexicon/surfaces.js');

for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const before = JSON.parse(fs.readFileSync(`data/_ru-tr-backup-20261115/${lang}.surfaces.json`, 'utf8'));
  const beforeP = JSON.parse(fs.readFileSync(`data/_ru-tr-backup-20261115/${lang}.particles.json`, 'utf8'));
  const pm = new Map(Object.entries(beforeP.particles).map(([w, r]) => [w.toLowerCase(), r]));
  for (const [name, mod] of [['HEAD-m', head], ['CUR-m', cur]]) {
    let c = 0, m = 0, p = 0;
    for (const l of lines) {
      const r = mod.matchSurfaces(l, lang, { pack: before, particles: { map: pm } });
      c += r.contentChars; m += r.matchedChars; p += r.particleChars;
    }
    console.log(`${lang} 改动前数据 × ${name}: cov=${(m / c * 100).toFixed(1)}% und=${((m + p) / c * 100).toFixed(1)}%`);
  }
}
