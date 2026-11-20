// C1 复合词级测试重构（round186 task #89）：从 cases_A 单字构件 surface 重构为复合词级 surface。
// 原理（SEMANTIC-COVERAGE-PROOF/ROUND183）：单字构件（如「面」抽自「面条」）inherent 多义→~0.90 上限（T1 必然）；
//   复合词级 surface（「面条」整体）消除构件歧义→达 ~0.97 正确路径。
// 方法：对每句 matchSpans 最长匹配，取覆盖原单字 surface 位置的复合词作新 surface + 显式 occ/span；去重。
// 产出 cases_C.json（复合词 surface+span+原单字对照）。机械重构，semanticApproval=false。
// 用法：node scripts/qa/fullcoverage/build-cases_C.mjs
import fs from 'node:fs';
import { loadLexicon } from '../../../src/lexicon/index.js';
import { matchSpans } from '../../../src/mapping/index.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const lex = loadLexicon();
const casesA = (() => { const j = readJ('tmp/goal-work/cases_A.json'); return Array.isArray(j) ? j : (j.cases || []); })();
const out = []; const seen = new Set();
let compound = 0, single = 0, noSpan = 0;
for (const c of casesA) {
  const text = c.sentence;
  const idx = text.indexOf(c.surface);
  if (idx < 0) { noSpan++; continue; }
  const spans = matchSpans(text, lex);
  // 取覆盖原单字位置的最长匹配 span
  const covering = spans.filter((sp) => sp.start <= idx && sp.end > idx).sort((a, b) => (b.end - b.start) - (a.end - a.start));
  const sp = covering[0];
  if (!sp) { noSpan++; continue; }
  const newSurface = text.slice(sp.start, sp.end);
  const key = c.id + '|' + newSurface + '|' + sp.start;
  if (seen.has(key)) continue; seen.add(key);
  const isCompound = newSurface.length > c.surface.length;
  if (isCompound) compound++; else single++;
  out.push({
    id: 'C' + c.id.slice(1),
    surface: newSurface,
    span: [sp.start, sp.end],
    originalSurface: c.surface,
    conceptId: sp.root.id,
    lemma_zh: sp.root.lemma_zh,
    sentence: text,
    source: c.source,
    domain: c.domain,
    srcLine: c.srcLine,
    compound: isCompound,
  });
}
const outDir = new URL('tmp/goal-work/', D);
fs.writeFileSync(new URL('cases_C.json', outDir), JSON.stringify({ format: 'diwen-realdomain-cases-C/1', semanticApproval: false, note: 'C1 复合词级 surface 重构（消除单字构件歧义）；span 显式；conceptId 为最长匹配机械基线（非 gold，gold 须模型/代批裁定）', total: out.length, compound, single, noSpan, cases: out }, null, 1) + '\n');
console.log('cases_C total', out.length, 'compound', compound, 'single(仍单字)', single, 'noSpan', noSpan);
console.log('sample:', JSON.stringify(out.slice(0, 4).map((x) => ({ id: x.id, surface: x.surface, orig: x.originalSurface, span: x.span, lemma: x.lemma_zh })), null, 1));