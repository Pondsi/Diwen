// migrate-native-grounding.mjs — 架构迁移：中文原生接地 + 英文降级为对齐层
import fs from 'node:fs';
import crypto from 'node:crypto';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const ROOTS = CWD + '/data/roots.json';
const L0 = CWD + '/data/l0-zh-chars.json';
const PRIM = CWD + '/data/zh-primitives.json';
const FMAP = CWD + '/data/field-zh-map.json';
const BACKUP_DIR = CWD + '/tmp/mimo-p1-work/backup';

// ── 备份 ──────────────────────────────────────────────────────
if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
const raw = fs.readFileSync(ROOTS);
const sha = crypto.createHash('sha256').update(raw).digest('hex');
const ts = new Date().toISOString().replace(/[:.]/g, '-');
fs.writeFileSync(`${BACKUP_DIR}/roots.pre-native-grounding-${ts}.json`, raw);
fs.writeFileSync(`${BACKUP_DIR}/roots.pre-native-grounding-${ts}.sha256`, sha);
console.log('备份完成 SHA256:', sha.slice(0, 16) + '...');

// ── 载入基 ────────────────────────────────────────────────────
const l0 = JSON.parse(fs.readFileSync(L0, 'utf8'));
const prim = JSON.parse(fs.readFileSync(PRIM, 'utf8'));
const fmap = JSON.parse(fs.readFileSync(FMAP, 'utf8'));
const charMap = new Map(l0.chars.map(c => [c.char, c]));
const primSet = new Set([...prim.primitives.map(p => p.ch), ...prim.particles.map(p => p.ch)]);
const fieldZh = fmap.map;

const HAN = (ch) => {
  const cp = ch.codePointAt(0);
  return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af);
};

// ── 判定函数 ──────────────────────────────────────────────────
function classify(word) {
  const chars = [];
  for (const ch of String(word || '')) if (HAN(ch)) chars.push(ch);
  if (!chars.length) return { status: 'UNKNOWN', purity: 0, chars: [], primitives: [], missing: [] };
  const missing = [];
  const prims = [];
  let inBase = 0;
  for (const ch of chars) {
    if (charMap.has(ch)) inBase++; else missing.push(ch);
    if (primSet.has(ch)) prims.push(ch);
  }
  const purity = Number((inBase / chars.length).toFixed(4));
  let status;
  if (missing.length === 0) status = prims.length > 0 ? 'GROUNDED' : 'DECOMPOSED';
  else status = 'UNKNOWN';
  return { status, purity, chars, primitives: [...new Set(prims)], missing };
}

// ── 迁移 ──────────────────────────────────────────────────────
const roots = JSON.parse(raw.toString());
console.log('待迁移条目:', roots.length);

let stat = { GROUNDED: 0, DECOMPOSED: 0, UNKNOWN: 0 };
let unknownSample = [];
let fieldMigrated = 0, fieldMissing = 0;

for (const r of roots) {
  const g = classify(r.lemma_zh);
  stat[g.status]++;
  if (g.status === 'UNKNOWN' && unknownSample.length < 20) unknownSample.push(r.lemma_zh + ':' + g.missing.join(''));

  // 1. 原生接地字段
  r.grounding = {
    lang: 'zh',
    status: g.status,
    purity: g.purity,
    chars: g.chars,
    primitives: g.primitives
  };
  if (g.missing.length) r.grounding.missing = g.missing;

  // 2. 中文场名
  const zh = fieldZh[r.field];
  if (zh) { r.field_zh = zh; fieldMigrated++; } else { fieldMissing++; }

  // 3. 英文降级为对齐层（不参与接地）
  r.alignment = {};
  if (r.lemma_en) { r.alignment.lemma_en = r.lemma_en; delete r.lemma_en; }
  if (r.nsm) { r.alignment.nsm = r.nsm; delete r.nsm; }
  if (r.bfo_type) { r.alignment.bfo_type = r.bfo_type; delete r.bfo_type; }
  if (r.field) { r.alignment.field_en = r.field; delete r.field; }
  if (r.place) { r.alignment.place = r.place; delete r.place; }
}

// ── 写回 ──────────────────────────────────────────────────────
const out = JSON.stringify(roots, null, 1);
fs.writeFileSync(ROOTS, out, 'utf8');

const total = roots.length;
console.log('\n=== 接地迁移结果 ===');
console.log('GROUNDED   :', stat.GROUNDED, '(' + (100 * stat.GROUNDED / total).toFixed(2) + '%)');
console.log('DECOMPOSED :', stat.DECOMPOSED, '(' + (100 * stat.DECOMPOSED / total).toFixed(2) + '%)');
console.log('UNKNOWN    :', stat.UNKNOWN, '(' + (100 * stat.UNKNOWN / total).toFixed(3) + '%)');
console.log('\n中文场名:', fieldMigrated, '| 缺失:', fieldMissing);
console.log('UNKNOWN 样例:', unknownSample.slice(0, 10).join(' '));

// ── 抽样核对 ──────────────────────────────────────────────────
const s = roots[12345];
console.log('\n抽样条目 #12346:');
console.log(JSON.stringify({
  id: s.id, lemma_zh: s.lemma_zh, field_zh: s.field_zh,
  grounding: s.grounding, alignment: s.alignment
}, null, 2).slice(0, 900));
