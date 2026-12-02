// grounding-report.mjs — 原生接地报告
import fs from 'node:fs';
const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const roots = JSON.parse(fs.readFileSync(CWD + '/data/roots.json', 'utf8'));
const l0 = JSON.parse(fs.readFileSync(CWD + '/data/l0-zh-chars.json', 'utf8'));
const prim = JSON.parse(fs.readFileSync(CWD + '/data/zh-primitives.json', 'utf8'));
const fmap = JSON.parse(fs.readFileSync(CWD + '/data/field-zh-map.json', 'utf8'));
const meanings = JSON.parse(fs.readFileSync(CWD + '/data/l0-zh-meanings.json', 'utf8'));

const stat = {};
const fieldStat = new Map();
let puritySum = 0;
const primHit = new Map();
for (const r of roots) {
  const s = r.grounding?.status || 'NONE';
  stat[s] = (stat[s] || 0) + 1;
  puritySum += r.grounding?.purity || 0;
  const f = r.field || '(未映射)';
  if (!fieldStat.has(f)) fieldStat.set(f, { total: 0, grounded: 0 });
  const e = fieldStat.get(f);
  e.total++;
  if (s === 'GROUNDED' || s === 'CHAIN_GROUNDED') e.grounded++;
  for (const p of (r.grounding?.primitives || [])) primHit.set(p, (primHit.get(p) || 0) + 1);
  for (const p of (r.grounding?.chainPrimitives || [])) primHit.set(p, (primHit.get(p) || 0) + 1);
}

const total = roots.length;
const grounded = (stat.GROUNDED || 0) + (stat.CHAIN_GROUNDED || 0);

const report = {
  format: 'diwen-grounding-report/1',
  language: 'zh',
  generatedAt: new Date().toISOString(),
  basis: {
    l0Chars: l0.chars.length,
    l0Source: l0.source,
    primitives: prim.primitives.length,
    particles: prim.particles.length,
    primitiveMethod: prim.method,
    fields: fmap.totalFields,
    charMeanings: meanings.stats.total,
    charMeaningCoverage: meanings.stats.coverageByMeaning,
    charMeaningTiers: {
      distributional: meanings.stats['tier1-distributional'],
      alignment: meanings.stats['tier2a-alignment'],
      variant: meanings.stats['tier3-variant'],
      structural: meanings.stats['tier2b-structural']
    }
  },
  grounding: {
    total,
    GROUNDED: stat.GROUNDED || 0,
    CHAIN_GROUNDED: stat.CHAIN_GROUNDED || 0,
    DECOMPOSED: stat.DECOMPOSED || 0,
    UNKNOWN: stat.UNKNOWN || 0,
    effectiveRate: Number((grounded / total).toFixed(4)),
    meanPurity: Number((puritySum / total).toFixed(4))
  },
  topPrimitives: [...primHit.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)
    .map(([ch, n]) => ({ ch, uses: n })),
  fieldGrounding: [...fieldStat.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 25)
    .map(([field, s]) => ({ field, total: s.total, grounded: s.grounded, rate: Number((s.grounded / s.total).toFixed(4)) })),
  honestBoundary: {
    note: 'DECOMPOSED 表示字在 L0 基内但定义链未触及原语；UNKNOWN 表示含 L0 之外字符',
    policy: 'UNKNOWN 一律走原文引用回退，不猜测语义',
    closureStatus: 'L1 定义级接地闭合；L0 字义本义层待补（55000 字 × 本义）'
  }
};

const OUT = CWD + '/data/grounding-report.json';
fs.writeFileSync(OUT, JSON.stringify(report, null, 1), 'utf8');
console.log(JSON.stringify(report, null, 2).slice(0, 2600));
console.log('\n输出:', OUT);
