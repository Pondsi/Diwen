// 槽位分工前置量化（model-driven-architecture.md §5 / task6）：先量化覆盖率，再定 S4/S7/S1 标记词规则。
// 测量 roots 的 place/role/bfo_type 分布（S1/S6 的决定因素），并指出 S4/S5/S7 在机械层的默认现状。
// 这是测量，不是语义批准。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';
import { S4_VALUES, S5_VALUES, S7_VALUES } from '../../src/core/constants.js';

export function measureSlotCoverage(lex = loadLexicon()) {
  const roots = lex.roots;
  const roleCounts = {};
  const bfoCounts = {};
  let withPlace = 0, multiPlace = 0;
  for (const r of roots) {
    bfoCounts[r.bfo_type] = (bfoCounts[r.bfo_type] || 0) + 1;
    if (Array.isArray(r.place) && r.place.length) {
      withPlace++;
      if (r.place.length > 1) multiPlace++;
      for (const p of r.place) roleCounts[p.role] = (roleCounts[p.role] || 0) + 1;
    }
  }
  return {
    totalRoots: roots.length,
    withExplicitPlace: withPlace,
    multiPlaceRoots: multiPlace,
    placeCoverage: +(withPlace / roots.length).toFixed(4),
    roleDistribution: roleCounts,
    bfoDistribution: bfoCounts,
    mechanicalSlotDefaults: { S4: 'INF', S5: 'LG', S7: 'N' },
    s4Domain: S4_VALUES, s5Domain: S5_VALUES, s7Domain: S7_VALUES,
    note: 'S1/S6 由 place.role 决定（已量化）；S4/S5/S7 机械层一律默认 INF/LG/N，语境敏感赋值覆盖率=0，须由模型按标记词规则填写。',
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = measureSlotCoverage();
  const out = new URL('../../tmp/research-20261117/round106-sense-sentences/slot-coverage.json', import.meta.url);
  fs.writeFileSync(out, JSON.stringify(m, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(m, null, 2));
}