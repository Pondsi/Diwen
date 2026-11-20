// bulk 代批剩余覆盖备料（round186 Phase 2 修复索引漂移）：收集当前 bulk 中尚无标签的 content 义，
// 按稳定 id 排序分批（rem-0.json/rem-1.json...每批300），不随 bulk 收缩漂移（修复顺序切片索引漂移导致的覆盖缺口）。
// 用法：node scripts/qa/fullcoverage/bulk-review-remaining.mjs [batchSize=300]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const BATCH = parseInt(process.argv[2] || '300', 10);
const BR = new URL('tmp/fullcoverage/bulkreview/', D);
const bulk = readJ('data/zh-sense-candidates-bulk.json');
const lex = readJ('data/roots.json');
const lemmaById = new Map(lex.map((r) => [r.id, r.lemma_zh]));
const bfoById = new Map(lex.map((r) => [r.id, r.bfo_type]));
// 已有标签 id（任何模型）
const labeled = new Set();
for (const f of fs.readdirSync(BR).filter((x) => /^label-.*\.json$/.test(x))) {
  const j = JSON.parse(fs.readFileSync(new URL(f, BR), 'utf8'));
  for (const k of Object.keys(j.labels || {})) labeled.add(k);
}
// 当前 bulk content 义中无标签者
const remaining = [];
for (const e of bulk.entries) for (const s of e.senses || []) {
  if (s.verbatim || s.concept == null) continue;
  const id = e.surface + '#' + s.sense_key;
  if (labeled.has(id)) continue;
  remaining.push({ id, surface: e.surface, sense_key: s.sense_key, definitionZh: s.definitionZh || '', lemma_zh: lemmaById.get(s.concept) || '', concept: s.concept, bfo_type: bfoById.get(s.concept) || '' });
}
remaining.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
let n = 0;
for (let i = 0; i < remaining.length; i += BATCH) {
  const batch = remaining.slice(i, i + BATCH);
  fs.writeFileSync(new URL('rem-' + n + '.json', BR), JSON.stringify({ format: 'diwen-bulk-review-cases/1', semanticApproval: false, batch: n, totalRemaining: remaining.length, cases: batch }, null, 1) + '\n');
  n++;
}
console.log('remaining unlabeled content senses', remaining.length, '→', n, 'batches (rem-0..rem-' + (n - 1) + '), batchSize', BATCH);