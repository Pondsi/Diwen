// queue-dossier.mjs —— 人工队列证据卷宗导出（round271）。
//
//   node scripts/qa/queue-dossier.mjs
//
// 导出 69 悬置 + 18 反向对的完整证据：定义、五裁判/双族票面、F-S 特征与 W、
// 当前 relation/tier。只读。产出 tmp/queue-dossier-271.json + 可读 tmp/queue-dossier-271.md。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const linksDoc = read('data/zh-concept-links.json');
const fsScore = read('tmp/concept-merge-fs-score.json');
const fsByKey = new Map();
for (const r of fsScore.uncertainRanked || []) {
  fsByKey.set((r.surface || '') + '@' + (r.a ?? r.conceptA) + '@' + (r.b ?? r.conceptB), r);
}

const roots = new Map(read('data/roots.json').map((r) => [r.id, r]));
const refsByConcept = new Map();
for (const f of ['data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json']) {
  for (const e of read(f).entries) for (const s of e.senses || []) {
    if (s.concept == null) continue;
    if (!refsByConcept.has(s.concept)) refsByConcept.set(s.concept, []);
    const arr = refsByConcept.get(s.concept);
    const id = e.surface + '#' + s.sense_key;
    if (!arr.some((x) => x.id === id)) arr.push({ id, def: s.definitionZh || '' });
  }
}
function defsOf(cid) {
  const r = roots.get(cid);
  const out = [];
  if (r && r.grounding && r.grounding.chainExcerpt) out.push(r.grounding.chainExcerpt);
  for (const x of (refsByConcept.get(cid) || [])) if (x.def && !out.includes(x.def)) out.push(x.def);
  return out;
}

const CLASSES = ['narrower-a', 'narrower-b', 'overlap', 'distinct'];
const queue = [];
for (const l of linksDoc.links || []) {
  const key = l.surface + '@' + l.a + '@' + l.b;
  const f = fsByKey.get(key);
  const adj = l.adjudicated || {};
  const mergeSide = l.relation === 'overlap' || l.relation === 'narrower-a' || l.relation === 'narrower-b';
  const typed = l.relation !== 'uncertain';
  const discordant = typed && f && typeof f.W === 'number' &&
    ((mergeSide && f.W < -0.5) || (!mergeSide && f.W > 0.5));
  const uncertain = !typed;
  if (!uncertain && !discordant) continue;
  const votes = {};
  for (const [j, v] of Object.entries(l.votes || {})) if (CLASSES.includes(v) || typeof v === 'string') votes[j] = v;
  const counts = {};
  for (const v of Object.values(votes)) counts[v] = (counts[v] || 0) + 1;
  queue.push({
    key, surface: l.surface, a: l.a, b: l.b,
    queueType: uncertain ? 'uncertain' : 'discordant',
    relation: l.relation, tier: adj.tier || (typed ? 'unanimous2' : 'none'),
    W: f ? f.W : null, ft: f ? f.ft : null,
    votes, voteCounts: counts,
    validVotes: Object.values(votes).filter((v) => CLASSES.includes(v)).length,
    defsA: defsOf(l.a), defsB: defsOf(l.b),
    lemmaA: (roots.get(l.a) || {}).lemma_zh || '', lemmaB: (roots.get(l.b) || {}).lemma_zh || '',
    fieldA: (roots.get(l.a) || {}).field || '', fieldB: (roots.get(l.b) || {}).field || '',
    bfoA: (roots.get(l.a) || {}).bfo_type || '', bfoB: (roots.get(l.b) || {}).bfo_type || '',
    notMerged: l.notMerged || '',
  });
}
const unc = queue.filter((q) => q.queueType === 'uncertain');
const dis = queue.filter((q) => q.queueType === 'discordant');
console.log('队列:', queue.length, '（uncertain', unc.length, '+ discordant', dis.length, '）');
fs.writeFileSync(path.join(ROOT, 'tmp', 'queue-dossier-271.json'), JSON.stringify({
  semanticApproval: false,
  role: '人工队列证据卷宗（69 悬置 + 18 反向）；只读导出',
  ts: new Date().toISOString(),
  queue,
}, null, 1) + '\n');

// 可读 md（按 W 降序，反向对在前）
const lines = ['# 人工队列证据卷宗（round271）', ''];
for (const [title, arr] of [['反向对（panel vs F-S）', dis], ['悬置对', unc]]) {
  lines.push('## ' + title + '（' + arr.length + '）', '');
  const sorted = [...arr].sort((x, y) => (y.W ?? -99) - (x.W ?? -99));
  for (const q of sorted) {
    lines.push(`### ${q.surface}（${q.a}/${q.b}）${q.queueType === 'discordant' ? ' [反向: ' + q.relation + ' W=' + q.W + ']' : ' [W=' + (q.W ?? 'n/a') + ']'}`);
    lines.push(`- 票面（valid ${q.validVotes}）：${JSON.stringify(q.votes)} → ${JSON.stringify(q.voteCounts)}`);
    if (q.ft) lines.push(`- F-S 特征：${JSON.stringify(q.ft)}`);
    lines.push(`- A（${q.a} ${q.lemmaA}｜${q.fieldA}｜${q.bfoA}）定义：`);
    for (const d of q.defsA.slice(0, 6)) lines.push(`  - ${d.slice(0, 120)}`);
    lines.push(`- B（${q.b} ${q.lemmaB}｜${q.fieldB}｜${q.bfoB}）定义：`);
    for (const d of q.defsB.slice(0, 6)) lines.push(`  - ${d.slice(0, 120)}`);
    if (q.notMerged) lines.push(`- 未合并原因：${q.notMerged}`);
    lines.push('');
  }
}
fs.writeFileSync(path.join(ROOT, 'tmp', 'queue-dossier-271.md'), lines.join('\n') + '\n');
console.log('已写 tmp/queue-dossier-271.json 与 .md');
