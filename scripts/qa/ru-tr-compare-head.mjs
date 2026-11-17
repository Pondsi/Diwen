import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { matchSurfaces } from '../../src/lexicon/surfaces.js';

// 用当前 matchSurfaces 分别测：HEAD 版 / 我改动前 / 现在，确认「峰值」口径来源
function loadFrom(text, lang) {
  const p = JSON.parse(text);
  return { format: p.format, lang, script: p.script, size: Object.keys(p.concepts).length, concepts: p.concepts };
}
for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const parts = JSON.parse(fs.readFileSync(`data/particles/${lang}.json`, 'utf8'));
  const pmap = new Map(Object.entries(parts.particles).map(([w, r]) => [w.toLowerCase(), r]));
  const variants = {
    HEAD: loadFrom(execSync(`git show HEAD:data/surfaces/${lang}.json`, { encoding: 'utf8', maxBuffer: 1e8 }), lang),
    BEFORE: loadFrom(fs.readFileSync(`data/_ru-tr-backup-20261115/${lang}.surfaces.json`, 'utf8'), lang),
    NOW: loadFrom(fs.readFileSync(`data/surfaces/${lang}.json`, 'utf8'), lang),
  };
  for (const [name, pack] of Object.entries(variants)) {
    let c = 0, m = 0, p = 0;
    for (const l of lines) {
      const r = matchSurfaces(l, lang, { pack, particles: { map: pmap } });
      c += r.contentChars; m += r.matchedChars; p += r.particleChars;
    }
    console.log(`${lang} ${name.padEnd(7)} size=${pack.size} cov=${(m / c * 100).toFixed(1)}% und=${((m + p) / c * 100).toFixed(1)}%`);
  }
}
