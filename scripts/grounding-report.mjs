// grounding-report.mjs —— 原生接地报告
import fs from 'node:fs';
import { loadPrimitives, loadNsmAlignment, strictGrounding } from '../src/strict-grounding.mjs';
import { NSM_PRIMITIVES } from '../src/core/constants.js';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const roots = JSON.parse(fs.readFileSync(CWD + '/data/roots.json', 'utf8'));
const l0 = JSON.parse(fs.readFileSync(CWD + '/data/l0-zh-chars.json', 'utf8'));
const prim = JSON.parse(fs.readFileSync(CWD + '/data/zh-primitives.json', 'utf8'));
const fmap = JSON.parse(fs.readFileSync(CWD + '/data/field-zh-map.json', 'utf8'));
const meanings = JSON.parse(fs.readFileSync(CWD + '/data/l0-zh-meanings.json', 'utf8'));
const meaningsExt = JSON.parse(fs.readFileSync(CWD + '/data/l0-zh-meanings-ext.json', 'utf8'));
const ver = JSON.parse(fs.readFileSync(CWD + '/data/zh-sense-candidates-verified.json', 'utf8'));

// 概念 id -> 最长释义，供严判据复核
const defByConcept = new Map();
for (const e of ver.entries) {
  for (const s of e.senses || []) {
    if (s.concept == null) continue;
    const d = String(s.definitionZh || '').trim();
    if (!d) continue;
    const cur = defByConcept.get(s.concept);
    if (!cur || d.length > cur.length) defByConcept.set(s.concept, d);
  }
}
loadPrimitives(prim);
const nsmAlign = loadNsmAlignment(NSM_PRIMITIVES);
const strict = strictGrounding(roots, defByConcept);
strict.nsmAlignmentResult = nsmAlign;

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
  format: 'diwen-grounding-report/2',
  language: 'zh',
  generatedAt: new Date().toISOString(),
  basis: {
    l0Chars: l0.chars.length,
    l0Source: l0.source,
    primitives: prim.primitives.length,
    particles: prim.particles.length,
    primitiveMethod: prim.method,
    fields: fmap.totalFields,
    // 字义覆盖分三层报，不再给「全部 55000」的单一数字：
    // 主表是现代汉语实际用字范围，扩展区是生僻异体字，硬合成一个数会误导。
    charMeanings: {
      main: {
        scope: meanings.scope,
        total: meanings.stats.total,
        meaningBearing: meanings.stats.meaningBearing,
        coverage: meanings.stats.coverageByMeaning,
        remainderNoMeaning: meanings.stats.remainderNoMeaning,
        // 语义锚点：释义 ∪ 部首义类。无释义的字也有义类，故锚点覆盖可到 100%
        semanticAnchor: meanings.stats.semanticClass || null,
      },
      extension: {
        scope: meaningsExt.scope,
        total: meaningsExt.stats.total,
        meaningBearing: meaningsExt.stats.meaningBearing,
        coverage: meaningsExt.stats.coverageByMeaning,
        remainderNoMeaning: meaningsExt.stats.remainderNoMeaning,
        semanticAnchor: meaningsExt.stats.semanticClass || null,
      },
      semanticClassLegend: meanings.semanticClassLegend || null,
      idsLegend: meanings.idsLegend || null,
      reliabilityLegend: meanings.reliabilityLegend || null,
      combined: {
        total: meanings.stats.total + meaningsExt.stats.total,
        meaningBearing: meanings.stats.meaningBearing + meaningsExt.stats.meaningBearing,
        // 合并口径仅供参考，不作为对外指标
        coverageForReference: Number(((meanings.stats.meaningBearing + meaningsExt.stats.meaningBearing)
          / (meanings.stats.total + meaningsExt.stats.total)).toFixed(4)),
      },
      byUnicodeBlock: meanings.stats.tieredCoverage,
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
  strictGrounding: strict,
  topPrimitives: [...primHit.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)
    .map(([ch, n]) => ({ ch, uses: n })),
  fieldGrounding: [...fieldStat.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 25)
    .map(([field, s]) => ({ field, total: s.total, grounded: s.grounded, rate: Number((s.grounded / s.total).toFixed(4)) })),
  honestBoundary: {
    note: 'DECOMPOSED 表示字在 L0 基内但定义链未触及原语；UNKNOWN 表示含 L0 之外字符。'
      + 'strictGrounding 给出去噪后的严判据结果：原判据把虚词原语（或/的/而/之）与出处标注（说文解字的「文」）'
      + '也算作接地证据，导致 effectiveRate 虚高。对外报告应同时给出两个数字。',
    policy: 'UNKNOWN 一律走原文引用回退，不猜测语义',
    closureStatus: 'L1 定义级接地闭合；L0 字义层主表已建（基本区+扩展A 99.57%），扩展区参考档单独统计',
  }
};

const OUT = CWD + '/data/grounding-report.json';
fs.writeFileSync(OUT, JSON.stringify(report, null, 1), 'utf8');
console.log(JSON.stringify({
  grounding: report.grounding,
  strict: report.strictGrounding.strict,
  lenientRate: report.strictGrounding.lenient.rate,
  strictRate: report.strictGrounding.strict.rate,
  particleOnly: report.strictGrounding.strict.particleOnly,
  charMeaningRef: report.strictGrounding.charMeaningReference,
  topParticleOnlyCombos: Object.entries(report.strictGrounding.particleOnlyCombos).slice(0, 6),
}, null, 1));
console.log('\n输出:', OUT);
