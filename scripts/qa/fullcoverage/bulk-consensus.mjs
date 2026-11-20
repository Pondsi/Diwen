// bulk 代批共识升级（round186 Phase 2，D-2 第三层）：读 bulkreview/label-*.json（deepseek pro+flash + qwen4 + ollama-local），
// 跨家族 unanimous accurate 义 → verified-bulk 第三层（保 gold 162/1024 冻结基准纯净）。
// needs-fix 共识 → 修正定义后复审；reject/分歧 → 留 bulk pending（诚实）。机械共识聚合，semanticApproval=false（代批签署另入 ledger）。
// 用法：node scripts/qa/fullcoverage/bulk-consensus.mjs [--apply]
import fs from 'node:fs';
import crypto from 'node:crypto';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const apply = process.argv.includes('--apply');
const majority = process.argv.includes('--majority'); // 方案B（主人裁定）：第四家族补票后超多数（≥3/4）解 pending（Condorcet 陪审）
const BR = new URL('tmp/fullcoverage/bulkreview/', D);
const bulk = readJ('data/zh-sense-candidates-bulk.json');
const lex = readJ('data/roots.json');
const lemmaById = new Map(lex.map((r) => [r.id, r.lemma_zh]));
// content 义索引（id=surface#sense_key）
const senseById = new Map();
for (const e of bulk.entries) for (const s of e.senses || []) { if (!s.verbatim && s.concept != null) senseById.set(e.surface + '#' + s.sense_key, { entry: e, sense: s }); }
// 读标签
const labelFiles = fs.existsSync(BR) ? fs.readdirSync(BR).filter((f) => /^label-.*\.json$/.test(f)) : [];
labelFiles.sort((a, b) => fs.statSync(new URL(a, BR)).mtimeMs - fs.statSync(new URL(b, BR)).mtimeMs); // 旧→新：复审(rr)覆盖原判(rem)，最新裁定优先
const models = [];
for (const f of labelFiles) { const j = JSON.parse(fs.readFileSync(new URL(f, BR), 'utf8')); models.push({ name: j.model || f, family: j.family || 'unknown', labels: j.labels || {} }); }
const families = [...new Set(models.map((m) => m.family))];
console.log('bulk-review models:', models.map((m) => m.name + '(' + m.family + ',n=' + Object.keys(m.labels).length + ')').join(', ') || 'none');
function consensus(id) {
  const votes = models.map((m) => ({ family: m.family, v: m.labels[id] })).filter((x) => x.v !== undefined);
  if (!votes.length) return { status: 'no-label' };
  const famKey = {};
  for (const { family, v } of votes) famKey[family] = v.verdict; // 最新优先（models 按 mtime 升序，后覆盖前）
  const vals = Object.values(famKey);
  if (vals.every((v) => v === vals[0])) return { status: Object.keys(famKey).length >= 2 ? 'confirmed' : 'tentative', verdict: vals[0], famKey };
  if (majority && vals.length >= 3) {
    const tally = {}; for (const v of vals) tally[v] = (tally[v] || 0) + 1;
    const best = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
    if (tally[best] >= Math.max(3, Math.ceil(vals.length * 0.75))) return { status: 'confirmed', verdict: best, famKey, majority: true };
  }
  return { status: 'pending', famKey };
}
let accurate = 0, needsFix = 0, reject = 0, pending = 0, noLabel = 0, tentative = 0;
const verifiedEntries = new Map(); const fixList = []; const rejectList = [];
for (const [id, { entry, sense }] of senseById) {
  const c = consensus(id);
  if (c.status === 'no-label') { noLabel++; continue; }
  if (c.status === 'pending') { pending++; continue; }
  if (c.status === 'tentative') { tentative++; continue; } // 单家族暂挂，待跨家族确认后才升级（诚实）
  if (c.verdict === 'accurate') {
    accurate++;
    if (!verifiedEntries.has(entry.surface)) verifiedEntries.set(entry.surface, { surface: entry.surface, senses: [] });
    verifiedEntries.get(entry.surface).senses.push({ ...sense, source: 'consensus:' + families.join('+') + '@round186', verified: true, verifiedBy: c.famKey, ...(c.majority ? { majority: true } : {}) });
  } else if (c.verdict === 'needs-fix') { needsFix++; fixList.push({ id, surface: entry.surface, sense_key: sense.sense_key }); }
  else { reject++; rejectList.push({ id, surface: entry.surface, sense_key: sense.sense_key }); }
}
// 累积 verified-bulk（读现有第三层合并新 confirmed，不覆盖既往批次；surface 合并 sense_key 去重）。
const vPath = new URL('data/zh-sense-candidates-verified.json', D);
const existingVerified = fs.existsSync(vPath) ? JSON.parse(fs.readFileSync(vPath, 'utf8')) : { entries: [] };
const accMap = new Map();
for (const e of existingVerified.entries || []) accMap.set(e.surface, { surface: e.surface, senses: [...(e.senses || [])] });
let newlyAdded = 0;
for (const [surface, ve] of verifiedEntries) {
  if (!accMap.has(surface)) accMap.set(surface, { surface, senses: [] });
  const acc = accMap.get(surface);
  for (const s of ve.senses) if (!acc.senses.some((x) => x.sense_key === s.sense_key)) { acc.senses.push(s); newlyAdded++; }
}
const verifiedLib = { format: 'diwen-zh-sense-candidates-verified/1', sourceLanguage: 'zh', semanticApproval: false, note: 'bulk 代批跨家族共识升级 verified 第三层（D-2，累积多批次）；gold 冻结基准不动；候选≠语义唯一批准（公理②）', provenance: { method: 'unanimous-consensus', families, models: models.map((m) => m.name) }, entries: [...accMap.values()] };
const accSenses = [...accMap.values()].reduce((a, e) => a + e.senses.length, 0);
const report = { semanticApproval: false, role: 'bulk 代批共识升级（机械聚合，非语义批准）', families, contentSenses: senseById.size, consensus: { accurate, needsFix, reject, pending, tentative, noLabel }, newlyAdded, verifiedSurfacesTotal: accMap.size, verifiedSensesTotal: accSenses, fixSample: fixList.slice(0, 15), rejectSample: rejectList.slice(0, 15) };
fs.mkdirSync(BR, { recursive: true });
fs.writeFileSync(new URL('consensus-report.json', BR), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report.consensus), 'newlyAdded', newlyAdded, 'verifiedTotal', accMap.size, 'surfaces', accSenses, 'senses');
if (!apply) { console.log('DRY. --apply to write verified-bulk library + remove verified senses from bulk (backup first).'); process.exit(0); }
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = new URL('tmp/fullcoverage/bulkreview/backup-' + stamp + '/', D);
fs.mkdirSync(backupDir, { recursive: true });
const buf = fs.readFileSync(new URL('data/zh-sense-candidates-bulk.json', D));
fs.writeFileSync(new URL('zh-sense-candidates-bulk.json', backupDir), buf);
const sha = { 'zh-sense-candidates-bulk.json': crypto.createHash('sha256').update(buf).digest('hex') };
if (fs.existsSync(vPath)) { const vbuf = fs.readFileSync(vPath); fs.writeFileSync(new URL('zh-sense-candidates-verified.json', backupDir), vbuf); sha['zh-sense-candidates-verified.json'] = crypto.createHash('sha256').update(vbuf).digest('hex'); }
fs.writeFileSync(new URL('SHA256.json', backupDir), JSON.stringify(sha, null, 2));
// 写 verified 第三层
fs.writeFileSync(new URL('data/zh-sense-candidates-verified.json', D), JSON.stringify(verifiedLib, null, 1) + '\n');
// 从 bulk 迁出 verified 义（保留 needs-fix/reject/pending/no-label）
const verifiedIds = new Set();
for (const [id, { entry, sense }] of senseById) { const c = consensus(id); if (c.status === 'confirmed' && c.verdict === 'accurate') verifiedIds.add(id); }
const newBulkEntries = [];
for (const e of bulk.entries) {
  const keep = (e.senses || []).filter((s) => s.verbatim || s.concept == null || !verifiedIds.has(e.surface + '#' + s.sense_key));
  if (keep.length) newBulkEntries.push({ ...e, senses: keep });
}
fs.writeFileSync(new URL('data/zh-sense-candidates-bulk.json', D), JSON.stringify({ ...bulk, entries: newBulkEntries }, null, 1) + '\n');
console.log('APPLIED verified-bulk third layer; bulk remaining surfaces', newBulkEntries.length, 'backup', backupDir.pathname);