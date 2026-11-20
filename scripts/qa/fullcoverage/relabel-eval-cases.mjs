// C2 gold 重标备料（round186 Phase 1）：把 MAP(65)+HOLDOUT(19) 遗留英文 lemma 评测句
// 拆为逐词盲标 cases，配 gold+bulk 合并候选索引，供多模型共识重标稠密义项级中文 gold。
// 机械备料，无语义批准。semanticApproval=false。
// 用法：node scripts/qa/fullcoverage/relabel-eval-cases.mjs
import fs from 'node:fs';
import { loadLexicon } from '../../../src/lexicon/index.js';
import { matchSpans } from '../../../src/mapping/index.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const outDir = new URL('tmp/fullcoverage/relabel/', D);
fs.mkdirSync(outDir, { recursive: true });
const lex = loadLexicon();
const byId = new Map(lex.roots.map((r) => [r.id, r]));
// 合并候选索引：gold 优先（verified），bulk 追加（待验，供候选值域；模型选义+共识裁决）。
const gold = readJ('data/zh-sense-candidates.json');
const bulk = readJ('data/zh-sense-candidates-bulk.json');
const merged = new Map();
for (const e of gold.entries) merged.set(e.surface, { surface: e.surface, senses: [...e.senses] });
for (const e of bulk.entries) {
  if (!merged.has(e.surface)) merged.set(e.surface, { surface: e.surface, senses: [] });
  const m = merged.get(e.surface);
  for (const s of e.senses) if (!m.senses.some((x) => x.sense_key === s.sense_key)) m.senses.push(s);
}
const mergedCand = { format: 'diwen-zh-sense-candidates/1', sourceLanguage: 'zh', independentGold: false, note: 'C2重标合并候选(gold+bulk+匹配root合成)，供盲标值域', entries: [...merged.values()] };
// 核心基础概念（分派/任务/校验/结果 等低 id）在 roots 但不在候选库 → 按匹配 root 合成候选义，
// 保证每个匹配词都有候选值域供模型独立选义（content vs null/verbatim）。definitionZh 缺则用 lemma_zh。
const skOf = (r) => String(r.lemma_en || ('c' + r.id)).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || ('c' + r.id);
function ensureSurface(surface, root) {
  if (!merged.has(surface)) merged.set(surface, { surface, senses: [] });
  const m = merged.get(surface);
  if (!m.senses.some((s) => s.concept === root.id)) {
    m.senses.push({ sense_key: skOf(root), pinyin: Array.isArray(root.pinyin) ? root.pinyin.join(' ') : '', concept: root.id, definitionZh: root.lemma_zh, example: '', source: 'root-synthesized', verbatim: false });
  }
  return m;
}
const cases = []; const sentences = []; let noCand = 0;
for (const f of ['mapping-eval', 'mapping-holdout']) {
  const spec = readJ('data/' + f + '.json');
  for (const c of spec.cases) {
    const spans = matchSpans(c.text, lex);
    // 逐词（去重 surface）：matcher 分段提供候选词集，模型独立选义（非循环：gold≠matcher输出）。
    const seen = new Set(); const words = [];
    for (const sp of spans) {
      const surface = c.text.slice(sp.start, sp.end);
      if (seen.has(surface)) continue; seen.add(surface);
      const entry = ensureSurface(surface, sp.root);
      if (!entry.senses.length) { noCand++; continue; }
      const cid = 'rl-' + c.id + '-' + surface;
      cases.push({ id: cid, surface, sentence: c.text, matchedConcept: sp.root.id });
      words.push({ surface, matchedConcept: sp.root.id, senseCount: entry.senses.length });
    }
    // 原 gold lemma→conceptId（保留已策展 gold，保 recall）。
    const lemmaIdx = new Map(lex.roots.map((r) => [r.lemma_en, r.id]));
    const origGold = (c.gold || []).map((l) => lemmaIdx.get(l)).filter((x) => x != null);
    sentences.push({ caseId: c.id, set: f, text: c.text, domain: c.domain, expectStatus: c.expectStatus || 'STRUCTURED', origGold, words });
  }
}
mergedCand.entries = [...merged.values()];
fs.writeFileSync(new URL('candidates-merged.json', outDir), JSON.stringify(mergedCand, null, 1) + '\n');
fs.writeFileSync(new URL('cases.json', outDir), JSON.stringify({ format: 'diwen-c2-relabel-cases/1', semanticApproval: false, cases }, null, 1) + '\n');
fs.writeFileSync(new URL('sentences.json', outDir), JSON.stringify({ format: 'diwen-c2-relabel-sentences/1', semanticApproval: false, sentences }, null, 1) + '\n');
console.log('relabel prep: sentences', sentences.length, 'word-cases', cases.length, 'noCand-skipped', noCand, 'merged-surfaces', merged.size);
console.log('origGold total', sentences.reduce((a, s) => a + s.origGold.length, 0), 'matched-words total', sentences.reduce((a, s) => a + s.words.length, 0));