// T2 新概念立项（round172）：5 稀有义项精确概念（光scenery/真regular_script/面face_toward·geometry_surface/子pellet）。
// 稠密场s3a满→用空闲区s3a126(视觉≤127)+perception区55:11；场标签承载语义，形读与义无关。
// 更新候选(verbatim→mapped)+表层包(zh/zh-TW)+gold T2句conceptId+重生draft+holdout polysemyDegree重签名(保标签/切分)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { holdoutSignature } from './gold-holdout.mjs';
import { loadLexicon, validateLexicon } from '../../src/lexicon/index.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dry = process.argv.includes('--dry');
const NEW = [
  { id: 3051, s3a: 55, s3b: 11, field: 'perception', lemma_en: 'scenery', lemma_zh: '景物', bfo_type: 'Object', place: [{ role: 'C', type: 'Object' }], nsm: ['SEE', 'SOMETHING'], pinyin: ['jǐng', 'wù'], pinyin_source: 'manual_verified', surface: '光', sense_key: 'scenery', zhWord: '景物', twWord: '景物' },
  { id: 3052, s3a: 126, s3b: 4, field: 'education', lemma_en: 'regular_script', lemma_zh: '楷书', bfo_type: 'Object', place: [{ role: 'C', type: 'Object' }], nsm: ['WORDS', 'KNOW'], pinyin: ['kǎi', 'shū'], pinyin_source: 'manual_verified', surface: '真', sense_key: 'regular_script', zhWord: '楷书', twWord: '楷書' },
  { id: 3053, s3a: 126, s3b: 5, field: 'space', lemma_en: 'face_toward', lemma_zh: '朝向', bfo_type: 'Process', place: [{ role: 'C', type: 'Process' }], nsm: ['SIDE', 'SEE'], pinyin: ['cháo', 'xiàng'], pinyin_source: 'manual_verified', surface: '面', sense_key: 'face_toward', zhWord: '朝向', twWord: '朝向' },
  { id: 3054, s3a: 126, s3b: 6, field: 'quantity', lemma_en: 'geometry_surface', lemma_zh: '几何面', bfo_type: 'Object', place: [{ role: 'C', type: 'Object' }], nsm: ['SIDE', 'SOMETHING'], pinyin: ['jǐ', 'hé', 'miàn'], pinyin_source: 'manual_verified', surface: '面', sense_key: 'geometry_surface', zhWord: '几何面', twWord: '幾何面' },
  { id: 3055, s3a: 126, s3b: 7, field: 'quantity', lemma_en: 'pellet', lemma_zh: '颗粒', bfo_type: 'Object', place: [{ role: 'C', type: 'Object' }], nsm: ['SMALL', 'SOMETHING'], pinyin: ['kē', 'lì'], pinyin_source: 'manual_verified', surface: '子', sense_key: 'pellet', zhWord: '颗粒', twWord: '顆粒' },
];
const roots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'roots.json'), 'utf8'));
const cand = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'zh-sense-candidates.json'), 'utf8'));
const amb = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'zh-sense-ambiguous-sentences.json'), 'utf8'));
const ho = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'zh-sense-gold-holdout.json'), 'utf8'));
const usedPair = new Set(roots.map((r) => r.s3a + ':' + r.s3b));
const usedId = new Set(roots.map((r) => r.id));
for (const n of NEW) {
  if (usedId.has(n.id) || usedPair.has(n.s3a + ':' + n.s3b)) { console.error('id/坐标冲突', n.id); process.exit(1); }
  const { surface, sense_key, zhWord, twWord, ...root } = n;
  roots.push(root); usedId.add(n.id); usedPair.add(n.s3a + ':' + n.s3b);
  const entry = cand.entries.find((e) => e.surface === surface);
  const sense = entry.senses.find((s) => s.sense_key === sense_key);
  sense.concept = n.id; sense.verbatim = false; delete sense.verbatimNote;
  // gold T2 句 conceptId 对齐
  for (const s of amb.sentences) if (s.surface === surface && s.sense_key === sense_key) { s.concept = n.id; s.verbatim = false; }
  // 表层包
  for (const [lang, word] of [['zh', zhWord], ['zh-TW', twWord]]) {
    const P = path.join(ROOT, 'data', 'surfaces', lang + '.json');
    const p = JSON.parse(fs.readFileSync(P, 'utf8'));
    p.concepts[word] = n.id; p.size = Object.keys(p.concepts).length;
    fs.writeFileSync(P, JSON.stringify(p, null, 2) + '\n');
  }
}
const { valid, errors } = validateLexicon(roots);
if (!valid) { console.error('validateLexicon 失败:', errors.slice(0, 5)); process.exit(1); }
const lex = loadLexicon();
const { gold } = buildSenseGoldDraft({ lex, sentences: amb, candidates: cand });
const goldById = new Map(gold.entries.map((e) => [e.id, e]));
const labelOf = (e) => JSON.stringify([e.id, e.text, e.surface, e.sense_key, e.span, e.conceptId, e.verbatim, e.domain]);
let meta = 0;
for (const e of ho.entries) {
  const g = goldById.get(e.id);
  if (!g) { console.error('holdout id 缺失', e.id); process.exit(1); }
  if (labelOf(e) !== labelOf(g)) { console.error('holdout 标签漂移', e.id); process.exit(1); }
  if (e.polysemyDegree !== g.polysemyDegree) { e.polysemyDegree = g.polysemyDegree; meta++; }
}
ho.signature = holdoutSignature(ho.entries);
console.log(`new concepts=${NEW.length} roots=${roots.length} draft=${gold.entries.length} holdoutMeta=${meta} validateLexicon=valid`);
if (!dry) {
  fs.writeFileSync(path.join(ROOT, 'data', 'roots.json'), JSON.stringify(roots, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'data', 'zh-sense-candidates.json'), JSON.stringify(cand, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'data', 'zh-sense-ambiguous-sentences.json'), JSON.stringify(amb, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'data', 'zh-sense-gold-holdout.json'), JSON.stringify(ho, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'data', 'zh-sense-gold-draft.json'), JSON.stringify(gold, null, 2) + '\n');
  console.log('written roots+cand+amb+holdout+draft+surfaces');
} else console.log('(dry-run)');