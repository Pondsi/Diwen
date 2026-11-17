import fs from 'node:fs';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

// 关掉粒子层后多出来的概念命中，究竟是「精确词条」还是「词干猜测」
for (const lang of ['ru', 'tr']) {
  const lines = JSON.parse(fs.readFileSync(`tmp/m8-samples/${lang}.json`, 'utf8'));
  const pack = loadSurfacePack(lang);
  const parts = loadParticlePack(lang);
  const gained = new Map();
  for (const line of lines) {
    const a = matchSurfaces(line, lang, { pack, particles: parts });
    const b = matchSurfaces(line, lang, { pack, particles: false });
    const aIds = new Set(a.spans.map((s) => `${s.start}:${s.id}`));
    for (const sp of b.spans) {
      if (aIds.has(`${sp.start}:${sp.id}`)) continue;
      const key = `${sp.surface}->${sp.id}:${sp.viaStem ? 'stem' : sp.viaAlias ? 'alias' : 'exact'}`;
      gained.set(key, (gained.get(key) || 0) + 1);
    }
  }
  const kinds = { exact: 0, stem: 0, alias: 0 };
  for (const [k, v] of gained) kinds[k.split(':')[1]] += v;
  console.log(`${lang}: 关闭粒子后新增命中 ${gained.size} 型`, kinds);
  console.log([...gained.keys()].sort().join('\n'));
}
