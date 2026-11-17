// 覆盖扩张 Phase 2（round156）：立 4 新概念 + 迁移 verbatim/approximate 义项到精确概念。
// convene/举行、severe/严重、firm/营业所、issue_document/开具（zdic 取证 + Kimi high new_concept）。
// 坐标按语义场 s3a + 空闲 s3b=25；validateLexicon 校验通过才写盘。holdout 冻结不动。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLexicon } from '../../src/lexicon/index.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROOTS = path.join(ROOT, 'data', 'roots.json');
const CAND = path.join(ROOT, 'data', 'zh-sense-candidates.json');
const dry = process.argv.includes('--dry');
const NEW = [
  { id: 3047, s3a: 55, s3b: 10, field: 'causation', lemma_en: 'convene', lemma_zh: '举行', bfo_type: 'Process', place: [{ role: 'C', type: 'Process' }], nsm: ['DO', 'SOMETHING', 'WANT'], pinyin: ['jǔ', 'xíng'], pinyin_source: 'manual_verified' },
  { id: 3048, s3a: 126, s3b: 0, field: 'evaluation1', lemma_en: 'severe', lemma_zh: '严重', bfo_type: 'Quality', place: [{ role: 'C', type: 'Quality' }], nsm: ['VERY', 'BAD'], pinyin: ['yán', 'zhòng'], pinyin_source: 'manual_verified' },
  { id: 3049, s3a: 127, s3b: 0, field: 'commerce', lemma_en: 'firm', lemma_zh: '营业所', bfo_type: 'Site', place: [{ role: 'C', type: 'Site' }], nsm: ['PLACE', 'DO', 'SOMETHING'], pinyin: ['yíng', 'yè', 'suǒ'], pinyin_source: 'manual_verified' },
  { id: 3050, s3a: 56, s3b: 0, field: 'speech', lemma_en: 'issue_document', lemma_zh: '开具', bfo_type: 'Process', place: [{ role: 'C', type: 'Process' }], nsm: ['KNOW', 'THINK', 'SOMETHING'], pinyin: ['kāi', 'jù'], pinyin_source: 'manual_verified' },
];
// surface/sense_key → 迁移到精确概念
const MIGRATE = { '开/hold': 3047, '重/severe': 3048, '行/firm': 3049, '开/issue': 3050 };
const roots = JSON.parse(fs.readFileSync(ROOTS, 'utf8'));
const cand = JSON.parse(fs.readFileSync(CAND, 'utf8'));
const ids = new Set(roots.map((r) => r.id));
const pairs = new Set(roots.map((r) => r.s3a + ':' + r.s3b));
for (const n of NEW) {
  if (ids.has(n.id)) { console.error('id 已存在', n.id); process.exit(1); }
  if (pairs.has(n.s3a + ':' + n.s3b)) { console.error('坐标已占用', n.s3a + ':' + n.s3b); process.exit(1); }
  roots.push(n); ids.add(n.id); pairs.add(n.s3a + ':' + n.s3b);
}
let migrated = 0;
for (const [key, concept] of Object.entries(MIGRATE)) {
  const [surface, sk] = key.split('/');
  const entry = cand.entries.find((e) => e.surface === surface);
  const sense = entry?.senses.find((s) => s.sense_key === sk);
  if (!sense) { console.error('义项不存在', key); process.exit(1); }
  sense.concept = concept; sense.verbatim = false;
  delete sense.approximate; delete sense.migrateTo;
  if (sense.verbatimNote) { sense.note = sense.verbatimNote; delete sense.verbatimNote; }
  migrated++;
}
const { valid, errors } = validateLexicon(roots);
if (!valid) { console.error('validateLexicon 失败:\n' + errors.slice(0, 20).join('\n')); process.exit(1); }
console.log(`new roots=${NEW.length} migrated=${migrated} validateLexicon=valid`);
if (!dry) {
  fs.writeFileSync(ROOTS, JSON.stringify(roots, null, 2) + '\n');
  fs.writeFileSync(CAND, JSON.stringify(cand, null, 2) + '\n');
  console.log('written roots + candidates');
} else console.log('(dry-run)');