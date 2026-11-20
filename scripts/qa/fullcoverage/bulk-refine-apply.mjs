// bulk 非confirmed义精化应用（round186 task #99）：
// ① needs-fix：应用 qwen4/local 修正建议到 definitionZh（取最长纯中文 fix），标 refined 待复审。
// ② reject：诚实降级 verbatim（concept=null，公理④无正确概念→如实保留原文），verbatimNote 留痕待重立。
// 备份 bulk + SHA256。机械应用，semanticApproval=false（代批签署另入 ledger）。
// 用法：node scripts/qa/fullcoverage/bulk-refine-apply.mjs [--dry]
import fs from 'node:fs';
import crypto from 'node:crypto';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const dry = process.argv.includes('--dry');
const RF = new URL('tmp/fullcoverage/bulkrefine/', D);
const needsFix = readJ('tmp/fullcoverage/bulkrefine/needs-fix.json').items;
const rejects = readJ('tmp/fullcoverage/bulkrefine/reject.json').items;
const bulk = readJ('data/zh-sense-candidates-bulk.json');
const idx = new Map();
for (const e of bulk.entries) for (const s of e.senses || []) idx.set(e.surface + '#' + s.sense_key, { e, s });
const hasZh = (t) => /[\u4e00-\u9fff]/.test(t || '');
const pureZh = (t) => hasZh(t) && !/[A-Za-z]/.test(t);
let fixed = 0, downgraded = 0, fixNoZh = 0;
const fixedIds = [];
for (const it of needsFix) {
  const hit = idx.get(it.id); if (!hit) continue;
  const cand = (it.fixes || []).filter(pureZh).sort((a, b) => b.length - a.length);
  if (!cand.length) { fixNoZh++; continue; }
  if (!dry) { hit.s.definitionZh = cand[0]; hit.s.refined = 'round186-fix'; hit.s.example = cand[0]; }
  fixed++; fixedIds.push(it.id);
}
for (const it of rejects) {
  const hit = idx.get(it.id); if (!hit) continue;
  if (!dry) {
    hit.s.concept = null; hit.s.verbatim = true;
    hit.s.verbatimNote = '代批 reject（round186）：定义/概念错挂或反义/英文泄漏，降级 verbatim 如实保留原文（公理④），待重立正确概念。原 lemma_zh=' + (it.lemma_zh || '?');
    hit.s.definitionZh = hit.s.verbatimNote;
    hit.s.refined = 'round186-reject-verbatim';
  }
  downgraded++;
}
console.log('needs-fix applied', fixed, '(no pure-Chinese fix', fixNoZh + ')', 'reject downgraded', downgraded);
if (dry) { console.log('DRY no write'); process.exit(0); }
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = new URL('tmp/fullcoverage/bulkrefine/backup-' + stamp + '/', D);
fs.mkdirSync(backupDir, { recursive: true });
const buf = fs.readFileSync(new URL('data/zh-sense-candidates-bulk.json', D));
fs.writeFileSync(new URL('zh-sense-candidates-bulk.json', backupDir), buf);
fs.writeFileSync(new URL('SHA256.json', backupDir), JSON.stringify({ 'zh-sense-candidates-bulk.json': crypto.createHash('sha256').update(buf).digest('hex') }, null, 2));
fs.writeFileSync(new URL('data/zh-sense-candidates-bulk.json', D), JSON.stringify(bulk, null, 1) + '\n');
fs.writeFileSync(new URL('fixed-ids.json', RF), JSON.stringify({ n: fixedIds.length, ids: fixedIds }, null, 1) + '\n');
console.log('APPLIED bulk refine; backup', backupDir.pathname);