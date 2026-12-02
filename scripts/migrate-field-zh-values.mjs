// migrate-field-zh-values.mjs — 场名键迁移：field 值改为中文（键名不变，下游零改动）
import fs from 'node:fs';
import crypto from 'node:crypto';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const ROOTS = CWD + '/data/roots.json';
const BACKUP = CWD + '/tmp/mimo-p1-work/backup';

const raw = fs.readFileSync(ROOTS);
const sha = crypto.createHash('sha256').update(raw).digest('hex');
const ts = new Date().toISOString().replace(/[:.]/g, '-');
fs.writeFileSync(`${BACKUP}/roots.pre-field-zh-${ts}.json`, raw);
fs.writeFileSync(`${BACKUP}/roots.pre-field-zh-${ts}.sha256`, sha);
console.log('备份 SHA256:', sha.slice(0, 16) + '...');

const roots = JSON.parse(raw.toString());
let moved = 0, noZh = 0;

for (const r of roots) {
  const zh = r.field_zh || r.alignment?.field_zh_hint;
  if (!zh) { noZh++; continue; }
  // field 值改为中文；英文保留在 alignment.field_en
  r.field = zh;
  delete r.field_zh;
  // deprecated_fields：field 不再是英文镜像
  if (Array.isArray(r.deprecated_fields)) {
    r.deprecated_fields = r.deprecated_fields.filter(f => f !== 'field');
    if (!r.deprecated_fields.length) delete r.deprecated_fields;
  }
  moved++;
}

fs.writeFileSync(ROOTS, JSON.stringify(roots, null, 1), 'utf8');

// 校验
const check = JSON.parse(fs.readFileSync(ROOTS, 'utf8'));
const fields = new Map();
let stillEnglish = 0;
for (const r of check) {
  fields.set(r.field, (fields.get(r.field) || 0) + 1);
  if (/^[a-zA-Z0-9_]+$/.test(r.field)) stillEnglish++;
}
console.log('\n=== 场名迁移结果 ===');
console.log('迁移条数:', moved, '| 缺中文场名:', noZh);
console.log('场总数:', fields.size, '| 仍是英文的:', stillEnglish);
const top = [...fields.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
console.log('前 10 场（中文）:', top.map(x => x[0] + ':' + x[1]).join(' '));

const s = check[12345];
console.log('\n抽样:', JSON.stringify({
  id: s.id, lemma_zh: s.lemma_zh, field: s.field,
  field_en: s.alignment?.field_en, grounding: s.grounding?.status
}, null, 1));
