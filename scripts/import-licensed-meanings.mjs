// import-licensed-meanings.mjs —— 已获授权数据的导入通道
//
// 作用：把「谈成的授权」变成可执行的一步。现在缺的只是签字，不是工程。
//
// 用法：
//   node scripts/import-licensed-meanings.mjs \
//     --data licensed.json \
//     --license license-record.json \
//     [--dry-run]
//
// 设计原则：
//   1. 无授权记录一律拒跑。授权记录必须写明权利人、编号、生效日、授权范围，
//      并带 SHA256 自校验，防止「忘了授权范围就导入」。
//   2. 只填缺口（当前 source ∈ GAP_SOURCES 的字），已有一律不覆盖——
//      避免授权数据把我们自己的公有领域来源挤掉。
//   3. 每条保留 grantedBy / licenseId / importedAt，可追溯到授权文件。
//   4. 默认 dry-run 之外必须显式 --commit，且写入前自动备份 + SHA256 台账。

import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';
const BACKUP = CWD + '/tmp/mimo-p1-work/backup';
const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

function arg(name, def = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const has = n => process.argv.includes(n);

const dataPath = arg('--data');
const licPath = arg('--license');
const dryRun = has('--dry-run') || !has('--commit');

if (!dataPath || !licPath) {
  console.error('用法: node scripts/import-licensed-meanings.mjs --data <licensed.json> --license <license-record.json> [--dry-run|--commit]');
  process.exit(2);
}

// ── 1. 校验授权记录 ──
const lic = JSON.parse(fs.readFileSync(licPath, 'utf8'));
const REQUIRED = ['holder', 'licenseId', 'effectiveDate', 'scope', 'commercialUse', 'derivativeAllowed'];
const missing = REQUIRED.filter(k => lic[k] === undefined || lic[k] === null || lic[k] === '');
if (missing.length) {
  console.error('授权记录缺少必填字段:', missing.join(', '));
  console.error('不得凭不完整记录导入。见 docs/LICENSED-DATA-SPEC.md 第 2 节。');
  process.exit(3);
}
if (lic.commercialUse !== true) {
  console.error('授权记录 commercialUse ≠ true —— 本项目只接受可商用授权。');
  process.exit(3);
}
if (lic.derivativeAllowed !== true) {
  console.error('授权记录 derivativeAllowed ≠ true —— 我们需要压缩改写释义，必须允许衍生。');
  process.exit(3);
}
const licSha = crypto.createHash('sha256').update(fs.readFileSync(licPath)).digest('hex');
console.log(`授权记录: ${lic.holder} / ${lic.licenseId} / 生效 ${lic.effectiveDate}`);
console.log(`  范围: ${lic.scope}`);
console.log(`  SHA256: ${licSha.slice(0, 16)}…`);
if (lic.recordSha256 && lic.recordSha256 !== licSha) {
  console.error('授权记录 SHA256 与内嵌值不符，可能被改动，拒绝导入。');
  process.exit(3);
}

// ── 2. 读取并校验数据 ──
const raw = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const records = Array.isArray(raw) ? raw : (raw.entries || raw.chars || null);
if (!Array.isArray(records)) {
  console.error('授权数据格式不符：需要数组，或 { entries: [...] } / { chars: [...] }');
  process.exit(4);
}
const norm = records.map((r, i) => {
  const char = r.char ?? r.head ?? r.headword;
  const definition = r.definition ?? r.meaningZh ?? r.gloss;
  if (!char || [...String(char)].length !== 1) throw new Error(`第 ${i} 条缺单字或非单字`);
  if (!definition || !String(definition).trim()) throw new Error(`第 ${i} 条（${char}）缺释义`);
  return { char: String(char), definition: String(definition).trim() };
});
console.log(`\n授权数据 ${norm.length} 条，校验通过`);

// ── 3. 只填缺口 ──
const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
const all = [...main.chars, ...ext.chars];
const byChar = new Map(all.map(c => [c.char, c]));

let fillable = 0, already = 0, unknown = 0;
const plan = [];
for (const r of norm) {
  const c = byChar.get(r.char);
  if (!c) { unknown++; continue; }
  if (!GAP_SOURCES.has(c.source)) { already++; continue; }
  fillable++;
  plan.push({ rec: c, def: r.definition });
}
console.log(`可填补缺口 ${fillable}  已有释义跳过 ${already}  不在 L0 跳过 ${unknown}`);
if (!fillable) { console.log('无需导入。'); process.exit(0); }

if (dryRun) {
  console.log('\n[dry-run] 前 5 条示例:');
  for (const p of plan.slice(0, 5)) {
    console.log(`  ${p.rec.char} (${p.rec.source}) → ${p.def.slice(0, 50)}`);
  }
  console.log('\n未写入。确认无误后加 --commit 执行。');
  process.exit(0);
}

// ── 4. 备份 + 写入 ──
fs.mkdirSync(BACKUP, { recursive: true });
const ts = new Date().toISOString().replace(/[:.]/g, '-');
for (const p of [MAIN, EXT]) {
  const before = fs.readFileSync(p);
  const h = crypto.createHash('sha256').update(before).digest('hex');
  const base = path.basename(p);
  fs.copyFileSync(p, `${BACKUP}/${base}.pre-licensed-${ts}.json`);
  fs.writeFileSync(`${BACKUP}/${base}.pre-licensed-${ts}.sha256`, `${h}  ${p}\n`);
  console.log(`备份 ${base}: ${h.slice(0, 16)}…`);
}

const sourceTag = `licensed-${String(lic.holder).replace(/\s+/g, '-').toLowerCase()}`;
const importedAt = new Date().toISOString();
let written = 0;
for (const { rec, def } of plan) {
  rec.meaningZh = def.length > 180 ? def.slice(0, 180) + '…' : def;
  rec.source = sourceTag;
  rec.licenseId = lic.licenseId;
  rec.grantedBy = lic.holder;
  rec.importedAt = importedAt;
  delete rec.variantOf;
  written++;
}

const licEntry = {
  name: lic.holder,
  provider: lic.scope,
  license: lic.licenseId,
  licenseSha256: licSha,
  effectiveDate: lic.effectiveDate,
  records: written,
  usable: 'commercial',
  role: '授权释义导入',
  importedAt,
};
for (const doc of [main, ext]) {
  doc.sources = [...(doc.sources || []), licEntry];
  doc.stats = { ...doc.stats };
}
// 重算统计
for (const [doc, chars, fmt] of [[main, main.chars, 'diwen-l0-zh-meanings/13'], [ext, ext.chars, 'diwen-l0-zh-meanings-ext/5']]) {
  const st = {};
  for (const c of chars) st[c.source] = (st[c.source] || 0) + 1;
  const total = chars.length;
  const noMeaning = (st['tier2b-structural'] || 0) + (st['kangxi-pron-only'] || 0);
  doc.stats = {
    ...doc.stats, ...st,
    total,
    meaningBearing: total - noMeaning,
    coverageByMeaning: Number(((total - noMeaning) / total).toFixed(4)),
    remainderNoMeaning: noMeaning,
    licensedImport: (doc.stats.licensedImport || 0) + plan.filter(p => chars.includes(p.rec)).length,
  };
}
fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log(`\n已导入 ${written} 条 → source=${sourceTag}`);
console.log(`主表释义覆盖 ${(main.stats.coverageByMeaning * 100).toFixed(2)}%`);
console.log(`扩展区释义覆盖 ${(ext.stats.coverageByMeaning * 100).toFixed(2)}%`);
console.log('\n下一步：node scripts/grounding-report.mjs 重跑报告，再跑回归。');
