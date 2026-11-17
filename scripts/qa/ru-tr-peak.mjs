import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const head = await import(pathToFileURL('tmp/_head_surfaces.mjs').href);
const cur = await import('../../src/lexicon/surfaces.js');

// 复现历史「峰值」：HEAD 数据 × HEAD 匹配器；以及 HEAD 数据 × 现匹配器
const load = (txt) => JSON.parse(txt);
for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const headPack = load(execSync(`git show HEAD:data/surfaces/${lang}.json`, { encoding: 'utf8', maxBuffer: 1e8 }));
  const headParts = load(execSync(`git show HEAD:data/particles/${lang}.json`, { encoding: 'utf8', maxBuffer: 1e8 }));
  const pmap = new Map(Object.entries(headParts.particles).map(([w, r]) => [w.toLowerCase(), r]));
  for (const [name, mod] of [['HEAD-m', head], ['CUR-m ', cur]]) {
    let c = 0, m = 0, p = 0;
    for (const l of lines) {
      const r = mod.matchSurfaces(l, lang, { pack: headPack, particles: { map: pmap } });
      c += r.contentChars; m += r.matchedChars; p += r.particleChars;
    }
    console.log(`${lang} HEAD数据 × ${name} cov=${(m / c * 100).toFixed(1)}% und=${((m + p) / c * 100).toFixed(1)}%`);
  }
}
