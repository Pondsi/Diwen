// 方案B（主人裁定 round186-续）：合并增强 unfaithful 面的同概念复录义项。
// 这些面 2 义键映射同一 concept（非真多义，陪审判 unfaithful 无法区分）→ 每 concept 保留首个 sense_key，删复录键。
// 合并后单义面无需 contrastive 增强（已从 wsd-enhance-verified.json 剔除）。gold/holdout 无引用（已核实）冻结基准不动。
// 用法：node scripts/qa/fullcoverage/enhance-merge-senses.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const vPath = 'data/zh-sense-candidates-verified.json';
const v = readJ(vPath);
const entries = v.entries || v;
const dropped = readJ('tmp/enhance-gen/jury-dropped.json').dropped.map((d) => d.surface);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = new URL('tmp/enhance-gen/backup-merge-' + stamp + '/', D);
fs.mkdirSync(backupDir, { recursive: true });
const buf = fs.readFileSync(new URL(vPath, D));
fs.writeFileSync(new URL('zh-sense-candidates-verified.json', backupDir), buf);
fs.writeFileSync(new URL('SHA256.json', backupDir), JSON.stringify({ 'zh-sense-candidates-verified.json': crypto.createHash('sha256').update(buf).digest('hex') }, null, 2));
let mergedSenses = 0; const report = [];
for (const e of entries) {
  if (!dropped.includes(e.surface)) continue;
  const seen = new Map(); const kept = [];
  for (const s of e.senses || []) {
    if (s.concept == null || s.verbatim) { kept.push(s); continue; }
    if (seen.has(s.concept)) { mergedSenses++; continue; } // 同概念复录键删除，保留首键
    seen.set(s.concept, s.sense_key); kept.push(s);
  }
  report.push({ surface: e.surface, before: (e.senses || []).length, after: kept.length, keptKeys: kept.filter((s) => s.concept != null).map((s) => s.sense_key) });
  e.senses = kept;
}
fs.writeFileSync(new URL(vPath, D), JSON.stringify(v, null, 1) + '\n');
fs.writeFileSync(new URL('merge-senses-report.json', backupDir), JSON.stringify({ mergedSenses, report }, null, 2));
console.log('方案B 合并同概念复录: 面', report.length, '| 删除复录义', mergedSenses, '| 备份', backupDir.pathname);
report.forEach((r) => console.log('  ' + r.surface, r.before + '→' + r.after, '保留', r.keptKeys.join(',')));