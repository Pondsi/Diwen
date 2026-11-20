// bulk 非confirmed义精化备料（round186 task #99）：分类提取 needs-fix/reject/pending/tentative，
// needs-fix 附 qwen4/local 修正建议；pending/tentative 生成复审 cases 批（供 qwen4 子代理+local 重判）。
// 用法：node scripts/qa/fullcoverage/bulk-refine-extract.mjs [batchSize=300]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const BATCH = parseInt(process.argv[2] || '300', 10);
const BR = new URL('tmp/fullcoverage/bulkreview/', D);
const bulk = readJ('data/zh-sense-candidates-bulk.json');
const lex = readJ('data/roots.json');
const lemmaById = new Map(lex.map((r) => [r.id, r.lemma_zh]));
const bfoById = new Map(lex.map((r) => [r.id, r.bfo_type]));
const models = [];
const labelFiles = fs.readdirSync(BR).filter((x) => /^label-.*\.json$/.test(x));
labelFiles.sort((a, b) => fs.statSync(new URL(a, BR)).mtimeMs - fs.statSync(new URL(b, BR)).mtimeMs); // 旧→新，最新裁定优先
for (const f of labelFiles) {
  const j = JSON.parse(fs.readFileSync(new URL(f, BR), 'utf8'));
  models.push({ name: j.model || f, family: j.family || 'unknown', labels: j.labels || {} });
}
function statusOf(id) {
  const votes = models.map((m) => ({ family: m.family, v: m.labels[id] })).filter((x) => x.v !== undefined);
  if (!votes.length) return { status: 'no-label' };
  const famKey = {};
  for (const { family, v } of votes) famKey[family] = v.verdict; // 最新优先（后覆盖前）
  const vals = Object.values(famKey);
  const unanimous = vals.every((v) => v === vals[0]);
  return { status: unanimous ? (Object.keys(famKey).length >= 2 ? 'confirmed' : 'tentative') : 'pending', verdict: unanimous ? vals[0] : null, famKey, votes };
}
const cats = { needsFix: [], reject: [], pending: [], tentative: [] };
for (const e of bulk.entries) for (const s of e.senses || []) {
  if (s.verbatim || s.concept == null) continue;
  const id = e.surface + '#' + s.sense_key;
  const st = statusOf(id);
  const base = { id, surface: e.surface, sense_key: s.sense_key, definitionZh: s.definitionZh || '', lemma_zh: lemmaById.get(s.concept) || '', concept: s.concept, bfo_type: bfoById.get(s.concept) || '' };
  if (st.status === 'confirmed' && st.verdict === 'accurate') continue; // 已升级（应已迁出）
  if (st.status === 'pending') cats.pending.push({ ...base, famKey: st.famKey });
  else if (st.status === 'tentative') cats.tentative.push({ ...base, famKey: st.famKey });
  else if (st.verdict === 'needs-fix') {
    const fixes = st.votes.filter((v) => v.v.verdict === 'needs-fix' && v.v.fix).map((v) => v.v.fix);
    cats.needsFix.push({ ...base, fixes });
  } else if (st.verdict === 'reject') cats.reject.push({ ...base, famKey: st.famKey });
}
const outDir = new URL('tmp/fullcoverage/bulkrefine/', D);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(new URL('needs-fix.json', outDir), JSON.stringify({ n: cats.needsFix.length, items: cats.needsFix }, null, 1) + '\n');
fs.writeFileSync(new URL('reject.json', outDir), JSON.stringify({ n: cats.reject.length, items: cats.reject }, null, 1) + '\n');
// pending+tentative 合并复审批（重判争取 consensus）
const reReview = [...cats.pending, ...cats.tentative];
let nb = 0;
for (let i = 0; i < reReview.length; i += BATCH) {
  fs.writeFileSync(new URL('rereview-' + nb + '.json', outDir), JSON.stringify({ format: 'diwen-bulk-review-cases/1', batch: nb, cases: reReview.slice(i, i + BATCH) }, null, 1) + '\n');
  nb++;
}
console.log('needs-fix', cats.needsFix.length, '(with fixes', cats.needsFix.filter((x) => x.fixes.length).length + ')');
console.log('reject', cats.reject.length, 'pending', cats.pending.length, 'tentative', cats.tentative.length);
console.log('re-review batches', nb, '(pending+tentative', reReview.length, ') → tmp/fullcoverage/bulkrefine/rereview-*.json');
console.log('needs-fix sample:', JSON.stringify(cats.needsFix.slice(0, 3).map((x) => ({ id: x.id, fixes: x.fixes.slice(0, 1) }))));