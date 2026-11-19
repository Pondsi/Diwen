// 覆盖分解实证（验证 SEMANTIC-COVERAGE-PROOF T5，零模型机械基线）。
// 对真实语料句跑 mapText(zh)，统计 Σ_mapped（spans 覆盖字符）vs Σ_verbatim（uncovered 字符）；
// 并把 uncovered surface 分为「可词汇化缺口 Σ_gap」（surface 在候选库有义但机械未命中/或辞书可立项）
// 与「语法化/专名/不可词汇化 Σ_ineffable 代理」（单字虚词/无候选）。机械基线是下界，非模型覆盖。
// 用法：node scripts/qa/coverage-partition.mjs [casesFile=tmp/goal-work/cases_A.json]
import fs from 'node:fs';
import { mapText } from '../../src/mapping/index.js';
import { loadLexicon } from '../../src/lexicon/index.js';
const D = new URL('../../', import.meta.url);
const casesFile = process.argv[2] || 'tmp/goal-work/cases_A.json';
const raw = JSON.parse(fs.readFileSync(new URL(casesFile, D), 'utf8'));
const cases = (Array.isArray(raw) ? raw : raw.cases).map((c) => c.sentence || c.text);
const cand = JSON.parse(fs.readFileSync(new URL('data/zh-sense-candidates.json', D), 'utf8'));
const candSurfaces = new Set(cand.entries.map((e) => e.surface));
const lex = loadLexicon();
let contentChars = 0, mappedChars = 0, verbatimChars = 0;
const uncoveredSurfaces = new Map();
let sentences = 0;
for (const text of cases) {
  if (!text) continue;
  sentences++;
  const r = mapText(text, lex, { lang: 'zh' });
  const cc = [...text].filter((ch) => /\p{L}/u.test(ch)).length;
  const mc = (r.spans || []).reduce((s, sp) => s + (sp.end - sp.start), 0);
  contentChars += cc;
  mappedChars += mc;
  for (const u of r.uncovered || []) {
    verbatimChars += u.end - u.start;
    uncoveredSurfaces.set(u.surface, (uncoveredSurfaces.get(u.surface) || 0) + 1);
  }
}
// Σ_gap 代理：uncovered surface 在候选库（有义可立项）；Σ_ineffable 代理：无候选（虚词/专名/未收录）
let gapTypes = 0, ineffableTypes = 0, gapTokens = 0, ineffableTokens = 0;
for (const [sf, n] of uncoveredSurfaces) {
  if (candSurfaces.has(sf)) { gapTypes++; gapTokens += n; }
  else { ineffableTypes++; ineffableTokens += n; }
}
const out = {
  semanticApproval: false, note: '机械基线（零模型）下界；非模型路径覆盖。Σ_gap/Σ_ineffable 为代理划分（按候选库可词汇化性）。',
  sentences, contentChars, mappedChars, verbatimChars,
  charCoverage: +(mappedChars / (contentChars || 1)).toFixed(4),
  verbatimCharRate: +(verbatimChars / (contentChars || 1)).toFixed(4),
  partition: {
    Sigma_mapped_chars: mappedChars, Sigma_verbatim_chars: verbatimChars,
    Sigma_gap_proxy: { types: gapTypes, tokens: gapTokens, note: 'uncovered 但候选库有义→可立项缺口（T3）' },
    Sigma_ineffable_proxy: { types: ineffableTypes, tokens: ineffableTokens, note: 'uncovered 且无候选→语法化/专名/未收录（含真 ineffable）' },
  },
  topUncovered: [...uncoveredSurfaces.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25),
};
console.log(JSON.stringify(out, null, 1));