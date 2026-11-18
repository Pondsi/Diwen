// 证明文档 §2 分解复算（确定性基线，零模型，可复现）：mono/poly/mapped/verbatim 子集 n+acc+Wilson CI。
// 用法：node scripts/qa/proof-decomposition.mjs  → 打印并写 tmp/proof-decomposition.json。
// 口径与 scripts/qa/build-sense-gold.mjs baselinePredictions + src/mapping/sense-gold.js scoreSenseLevel 一致。
import fs from 'node:fs';
import { loadLexicon } from '../../src/lexicon/index.js';
import { baselinePredictions } from './build-sense-gold.mjs';
import { scoreSenseLevel } from '../../src/mapping/sense-gold.js';
const D = new URL('../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const lex = loadLexicon();
const cand = readJ('data/zh-sense-candidates.json');
const senseCount = new Map();
for (const e of cand.entries) senseCount.set(e.surface, (e.senses || []).length);
const draft = readJ('data/zh-sense-gold-draft.json');
const score = scoreSenseLevel(draft, baselinePredictions(draft, lex));
const rows = score.rows;
function wilson(k, n) {
  if (!n) return { p: 0, lo: 0, hi: 0 };
  const z = 1.96, p = k / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d;
  const h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return { p: +p.toFixed(4), lo: +(c - h).toFixed(4), hi: +(c + h).toFixed(4) };
}
function subset(name, filter) {
  const rs = rows.filter(filter);
  const k = rs.filter((r) => r.ok).length;
  return { name, n: rs.length, correct: k, ...wilson(k, rs.length) };
}
const isPoly = (r) => (senseCount.get(r.surface) || 1) >= 2;
const isMapped = (r) => r.gold !== null;
const out = {
  semanticApproval: false,
  total: rows.length,
  totalCorrect: rows.filter((r) => r.ok).length,
  totalAcc: score.accuracy,
  mono: subset('mono', (r) => !isPoly(r)),
  poly: subset('poly', isPoly),
  polyMapped: subset('polyMapped', (r) => isPoly(r) && isMapped(r)),
  mappedGold: subset('mappedGold', isMapped),
  verbatimGold: subset('verbatimGold', (r) => !isMapped(r)),
  coverageGold: +(rows.filter(isMapped).length / rows.length).toFixed(4),
  overMap: score.overMapVerbatim, underMap: score.underMapMissed,
};
fs.writeFileSync(new URL('tmp/proof-decomposition.json', D), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));