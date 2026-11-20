// bulk 代批盲审备料（round186 Phase 2，cases-only，零模型）：提取 bulk content 义切片为盲审 cases。
// 1-D 端点死亡（probe-1d 取证），盲审改用 qwen4 子代理 + 本地 ollama 跨家族（bulk-review-local.mjs）。
// 用法：node scripts/qa/fullcoverage/bulk-review-cases.mjs [start=0] [size=300]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const START = parseInt(process.argv[2] || '0', 10);
const SIZE = parseInt(process.argv[3] || '300', 10);
const lex = readJ('data/roots.json');
const lemmaById = new Map(lex.map((r) => [r.id, r.lemma_zh]));
const bulk = readJ('data/zh-sense-candidates-bulk.json');
const all = [];
for (const e of bulk.entries) for (const s of e.senses || []) {
  if (s.verbatim || s.concept == null) continue;
  all.push({ id: e.surface + '#' + s.sense_key, surface: e.surface, sense_key: s.sense_key, definitionZh: s.definitionZh || '', lemma_zh: lemmaById.get(s.concept) || '', concept: s.concept, bfo_type: (lex.find((r) => r.id === s.concept) || {}).bfo_type || '' });
}
all.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const cases = all.slice(START, START + SIZE);
const outBase = new URL('tmp/fullcoverage/bulkreview/', D);
fs.mkdirSync(outBase, { recursive: true });
fs.writeFileSync(new URL('cases-' + START + '.json', outBase), JSON.stringify({ format: 'diwen-bulk-review-cases/1', semanticApproval: false, start: START, size: SIZE, totalContent: all.length, cases }, null, 1) + '\n');
console.log('bulk-review cases slice', START, 'size', SIZE, 'generated', cases.length, '/ totalContent', all.length, '→ cases-' + START + '.json');