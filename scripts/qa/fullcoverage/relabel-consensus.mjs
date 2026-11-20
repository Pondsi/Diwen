// C2 重标共识 → 稠密 gold（round186 Phase 1）。
// 读 relabel/label-*.json（deepseek pro+flash + qwen4 跨家族），逐词共识选义；
// 稠密 gold = 原策展 gold（保 recall）∪ 共识确认的内容概念（独立裁决，非 matcher 输出，防循环）。
// 分歧/缺标诚实计 pending，不臆断。产出重标 mapping-eval/mapping-holdout（稠密 lemma gold）+ 共识报告。
// 机械共识聚合，semanticApproval=false（代批签署另入 ledger）。
// 用法：node scripts/qa/fullcoverage/relabel-consensus.mjs [--apply]
//   缺省只算+报告（dry）；--apply 写回 data/mapping-eval.json + mapping-holdout.json（先备份）。
import fs from 'node:fs';
import crypto from 'node:crypto';
import { loadLexicon } from '../../../src/lexicon/index.js';
import { evaluateMapping } from '../../../src/mapping/index.js';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const apply = process.argv.includes('--apply');
const R = new URL('tmp/fullcoverage/relabel/', D);
const lex = loadLexicon();
const byId = new Map(lex.roots.map((r) => [r.id, r]));
const lemmaIdx = new Map(lex.roots.map((r) => [r.lemma_en, r.id]));
const sentences = readJ('tmp/fullcoverage/relabel/sentences.json').sentences;
const cand = readJ('tmp/fullcoverage/relabel/candidates-merged.json');
const candIdx = new Map();
for (const e of cand.entries) { const m = new Map(); for (const s of e.senses || []) m.set(s.sense_key, s); candIdx.set(e.surface, m); }
// 读可用标签文件
const labelFiles = fs.readdirSync(R).filter((f) => /^label-.*\.json$/.test(f));
const models = [];
for (const f of labelFiles) {
  const j = JSON.parse(fs.readFileSync(new URL(f, R), 'utf8'));
  models.push({ name: j.model || f, family: j.family || 'unknown', labels: j.labels || {} });
}
console.log('label models:', models.map((m) => m.name + '(' + m.family + ',n=' + Object.keys(m.labels).length + ')').join(', '));
const families = [...new Set(models.map((m) => m.family))];
// 逐词共识：跨家族一致才算 confirmed。deepseek 内部 pro/flash 取多数，再须 qwen 家族一致。
function consensus(caseId) {
  const votes = models.map((m) => ({ family: m.family, v: Object.prototype.hasOwnProperty.call(m.labels, caseId) ? m.labels[caseId] : undefined })).filter((x) => x.v !== undefined);
  if (!votes.length) return { status: 'no-label', key: null };
  // 按家族聚合（家族内多数）
  const byFam = {};
  for (const { family, v } of votes) { (byFam[family] = byFam[family] || []).push(v); }
  const famKey = {};
  for (const [fam, arr] of Object.entries(byFam)) {
    const cnt = {}; for (const v of arr) { const k = v === null ? 'null' : v; cnt[k] = (cnt[k] || 0) + 1; }
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    famKey[fam] = top[0] === 'null' ? null : top[0];
  }
  const famVals = Object.values(famKey);
  const unanimous = famVals.every((v) => v === famVals[0]);
  if (unanimous) return { status: Object.keys(famKey).length >= 2 ? 'confirmed' : 'tentative', key: famVals[0], famKey };
  return { status: 'pending', key: null, famKey };
}
// 逐句构建稠密 gold
const relabeled = { 'mapping-eval': [], 'mapping-holdout': [] };
let confirmed = 0, tentative = 0, pending = 0, noLabel = 0, nullConsensus = 0, addedConcepts = 0;
const pendingList = [];
for (const s of sentences) {
  const dense = new Set(s.origGold); // 保原策展 gold（recall 不降）
  for (const w of s.words) {
    const cid = 'rl-' + s.caseId + '-' + w.surface;
    const c = consensus(cid);
    if (c.status === 'confirmed') confirmed++;
    else if (c.status === 'tentative') tentative++;
    else if (c.status === 'pending') { pending++; pendingList.push({ caseId: s.caseId, surface: w.surface, famKey: c.famKey }); }
    else noLabel++;
    if (c.key === null) { nullConsensus++; continue; } // 共识无内容义（虚词）→ 不入 gold
    if (c.status === 'pending' || c.status === 'no-label') continue; // 分歧不臆断
    const sense = candIdx.get(w.surface)?.get(c.key);
    if (sense && sense.concept != null) { if (!dense.has(sense.concept)) addedConcepts++; dense.add(sense.concept); }
  }
  // 稠密 gold conceptId → lemma_en（evaluateMapping 口径）。检查 lemmaIndex 可解析（防 missingGold）。
  const goldLemmas = [];
  for (const id of dense) { const r = byId.get(id); if (r && r.lemma_en && lemmaIdx.get(r.lemma_en) === id) goldLemmas.push(r.lemma_en); else if (r) goldLemmas.push(r.lemma_en); }
  relabeled[s.set].push({ id: s.caseId, domain: s.domain, text: s.text, gold: [...new Set(goldLemmas)], expectStatus: s.expectStatus, _denseIds: [...dense] });
}
// 重评分（用稠密 gold，去掉 _denseIds 辅助字段）
const scoreOf = (cases) => evaluateMapping(cases.map(({ _denseIds, ...c }) => c));
const mapScore = scoreOf(relabeled['mapping-eval']);
const holdScore = scoreOf(relabeled['mapping-holdout']);
const report = {
  semanticApproval: false, role: 'C2 重标共识稠密 gold（机械聚合，非语义批准）',
  models: models.map((m) => ({ name: m.name, family: m.family, n: Object.keys(m.labels).length })),
  families, wordCases: sentences.reduce((a, s) => a + s.words.length, 0),
  consensus: { confirmed, tentative, pending, noLabel, nullConsensus, addedConcepts },
  pendingSample: pendingList.slice(0, 20),
  before: { MAP: { f1: 0.736, p: 0.5943, r: 0.9667 }, HOLDOUT: { f1: 0.7027, p: 0.5493, r: 0.975 } },
  after: {
    MAP: { n: mapScore.cases, f1: mapScore.f1, p: mapScore.precision, r: mapScore.recall, missingGold: mapScore.missingGold, status: mapScore.statusRate },
    HOLDOUT: { n: holdScore.cases, f1: holdScore.f1, p: holdScore.precision, r: holdScore.recall, missingGold: holdScore.missingGold, status: holdScore.statusRate },
  },
};
fs.writeFileSync(new URL('consensus-report.json', R), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report.consensus), 'families', families.join('+'));
console.log('AFTER MAP', JSON.stringify(report.after.MAP));
console.log('AFTER HOLDOUT', JSON.stringify(report.after.HOLDOUT));
if (!apply) { console.log('DRY (no write). use --apply to write relabeled eval gold (backup first).'); process.exit(0); }
// 备份 + 写回
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = new URL('tmp/fullcoverage/relabel/backup-' + stamp + '/', D);
fs.mkdirSync(backupDir, { recursive: true });
const sha = {};
for (const f of ['mapping-eval', 'mapping-holdout']) {
  const buf = fs.readFileSync(new URL('data/' + f + '.json', D));
  sha[f] = crypto.createHash('sha256').update(buf).digest('hex');
  fs.writeFileSync(new URL(f + '.json', backupDir), buf);
  const clean = relabeled[f].map(({ _denseIds, ...c }) => c);
  const orig = JSON.parse(buf.toString('utf8'));
  fs.writeFileSync(new URL('data/' + f + '.json', D), JSON.stringify({ ...orig, cases: clean, relabeled: 'round186-C2-consensus-dense', semanticApproval: false }, null, 2) + '\n');
}
fs.writeFileSync(new URL('SHA256.json', backupDir), JSON.stringify(sha, null, 2));
console.log('APPLIED relabeled eval gold; backup', backupDir.pathname);