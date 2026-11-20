// 方案B（主人裁定）：提取 bulk pending（跨家族分歧）义为第四家族仲裁批 fourth-N.json。
// pending=≥2家族投票但裁定不一致。第四家族（qwen3:8b，family=ollama-qwen8b）补票后按超多数（≥3/4）裁定。
// 用法：node scripts/qa/fullcoverage/bulk-fourth-extract.mjs [batchSize=300]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const BATCH = parseInt(process.argv[2] || '300', 10);
const BR = new URL('tmp/fullcoverage/bulkreview/', D);
const bulk = readJ('data/zh-sense-candidates-bulk.json');
const lex = readJ('data/roots.json');
const lemmaById = new Map(lex.map((r) => [r.id, r.lemma_zh]));
const bfoById = new Map(lex.map((r) => [r.id, r.bfo_type]));
const labelFiles = fs.readdirSync(BR).filter((f) => /^label-.*\.json$/.test(f));
labelFiles.sort((a, b) => fs.statSync(new URL(a, BR)).mtimeMs - fs.statSync(new URL(b, BR)).mtimeMs);
const models = labelFiles.map((f) => { const j = JSON.parse(fs.readFileSync(new URL(f, BR), 'utf8')); return { family: j.family || 'unknown', labels: j.labels || {} }; });
function famVerdicts(id) {
  const fam = {};
  for (const m of models) { const v = m.labels[id]; if (v !== undefined) fam[m.family] = v.verdict; }
  return fam;
}
const pending = [];
for (const e of bulk.entries) for (const s of e.senses || []) {
  if (s.verbatim || s.concept == null) continue;
  const id = e.surface + '#' + s.sense_key;
  const fam = famVerdicts(id);
  const vals = Object.values(fam);
  if (vals.length >= 2 && !vals.every((v) => v === vals[0])) {
    pending.push({ id, surface: e.surface, sense_key: s.sense_key, lemma_zh: lemmaById.get(s.concept) || '', bfo_type: bfoById.get(s.concept) || '', definitionZh: s.definitionZh || '', fam });
  }
}
const outDir = new URL('tmp/fullcoverage/bulkrefine/', D);
fs.mkdirSync(outDir, { recursive: true });
const batches = []; for (let i = 0; i < pending.length; i += BATCH) batches.push(pending.slice(i, i + BATCH));
batches.forEach((b, i) => fs.writeFileSync(new URL('fourth-' + i + '.json', outDir), JSON.stringify({ batch: i, n: b.length, cases: b }, null, 1) + '\n'));
console.log('pending 提取', pending.length, '义 →', batches.length, '批 fourth-0..' + (batches.length - 1), '(每批≤' + BATCH + ')');