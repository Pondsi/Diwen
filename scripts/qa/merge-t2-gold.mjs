// T2 扩样合并（round167，简化）：41 义项入候选（mapped复用既有concept；verbatim/approximate/new_concept_needed→verbatim待立），
// T2 gold 句入 dev，重生 draft + holdout polysemyDegree 元数据 + 重签名（保标签/切分）。approximate 归零不变式。
// 5 新概念（光scenery/真regular_script/面face_toward/面geometry_surface/子pellet）暂 verbatim，待后续门禁立项。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { holdoutSignature, devOf } from './gold-holdout.mjs';
import { loadLexicon } from '../../src/lexicon/index.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const AMB = path.join(ROOT, 'data', 'zh-sense-ambiguous-sentences.json');
const CAND = path.join(ROOT, 'data', 'zh-sense-candidates.json');
const HO = path.join(ROOT, 'data', 'zh-sense-gold-holdout.json');
const DRAFT = path.join(ROOT, 'data', 'zh-sense-gold-draft.json');
const ENH = path.join(ROOT, 'data', 'wsd-enhance.json');
const EXP = path.join(ROOT, 'tmp', 'pm3pp-expansion-senses.json');
const T1T2 = path.join(ROOT, 'tmp', 'pm3pp-gold-t1t2.json');
const dry = process.argv.includes('--dry');

const amb = JSON.parse(fs.readFileSync(AMB, 'utf8'));
const cand = JSON.parse(fs.readFileSync(CAND, 'utf8'));
const ho = JSON.parse(fs.readFileSync(HO, 'utf8'));
const enh = JSON.parse(fs.readFileSync(ENH, 'utf8'));
const exp = JSON.parse(fs.readFileSync(EXP, 'utf8'));
const t1t2 = JSON.parse(fs.readFileSync(T1T2, 'utf8'));
const lex = loadLexicon();
const rootIds = new Set(lex.roots.map((r) => r.id));
const labelOf = (e) => JSON.stringify([e.id, e.text, e.surface, e.sense_key, e.span, e.conceptId, e.verbatim, e.domain]);
const hoLabelsBefore = new Map(ho.entries.map((e) => [e.id, labelOf(e)]));
const hoIdsBefore = new Set(ho.entries.map((e) => e.id));
const freeze = { goldSize: ho.goldSize, holdoutSize: ho.holdoutSize, devSize: ho.devSize };

const t2 = exp.senses.filter((s) => s.tier === 'T2');
const candBySurface = new Map(cand.entries.map((e) => [e.surface, e]));
let addedSenses = 0, mapped = 0, verbatim = 0;
const senseConcept = new Map(); // surface|sense_key → {concept, verbatim}
for (const s of t2) {
  let entry = candBySurface.get(s.surface);
  if (!entry) { entry = { surface: s.surface, senses: [] }; cand.entries.push(entry); candBySurface.set(s.surface, entry); }
  if (entry.senses.some((x) => x.sense_key === s.sense_key)) {
    const ex = entry.senses.find((x) => x.sense_key === s.sense_key);
    senseConcept.set(s.surface + '|' + s.sense_key, { concept: ex.concept, verbatim: !!ex.verbatim });
    continue;
  }
  let concept = null, vb = true, note;
  if (s.status === 'mapped' && s.concept != null && rootIds.has(s.concept)) {
    concept = s.concept; vb = false; mapped++;
  } else {
    vb = true; verbatim++;
    note = s.status === 'new_concept_needed' ? `${s.definitionZh}（待立精确概念，暂verbatim）` : (s.status === 'approximate' ? `${s.definitionZh}（近似挂靠禁用，暂verbatim待精确概念）` : s.definitionZh);
  }
  const sense = { sense_key: s.sense_key, pinyin: s.pinyin, concept, definitionZh: s.definitionZh, example: s.example, source: s.source, verbatim: vb };
  if (vb && note) sense.verbatimNote = note;
  entry.senses.push(sense); addedSenses++;
  senseConcept.set(s.surface + '|' + s.sense_key, { concept, verbatim: vb });
  // 增强层对比定义覆盖不变式
  enh[s.surface] ??= { contrastive: {}, fewshot: [], notes: '' };
  enh[s.surface].contrastive[s.sense_key] = s.definitionZh + (vb ? '（verbatim 无精确概念）' : '');
}
// T2 gold 句入 ambiguous-sentences（dev），concept/verbatim 与候选对齐
const hoTexts = new Set(ho.entries.map((e) => e.text));
const ambTexts = new Set(amb.sentences.map((s) => s.sentence));
const t2gold = t1t2.entries.filter((e) => e.tier === 'T2');
const added = []; let skip = 0;
for (const e of t2gold) {
  const sc = senseConcept.get(e.surface + '|' + e.sense_key);
  if (!sc) { skip++; continue; }
  const sentence = e.text;
  if (hoTexts.has(sentence) || ambTexts.has(sentence)) { skip++; continue; }
  if (sentence.split(e.surface).length - 1 !== 1) { skip++; continue; }
  const start = sentence.indexOf(e.surface);
  added.push({ surface: e.surface, sense_key: e.sense_key, sentence, start, end: start + e.surface.length, concept: sc.concept, verbatim: sc.verbatim });
  ambTexts.add(sentence);
}
amb.sentences.push(...added);
const { gold } = buildSenseGoldDraft({ lex, sentences: amb, candidates: cand });
const goldById = new Map(gold.entries.map((e) => [e.id, e]));
let metaChanged = 0;
for (const e of ho.entries) {
  const g = goldById.get(e.id);
  if (!g) { console.error('holdout id 不在 gold:', e.id); process.exit(1); }
  if (labelOf(e) !== labelOf(g)) { console.error('holdout 标签漂移:', e.id, labelOf(e), labelOf(g)); process.exit(1); }
  if (e.polysemyDegree !== g.polysemyDegree) { e.polysemyDegree = g.polysemyDegree; metaChanged++; }
}
const hoIdsAfter = new Set(ho.entries.map((e) => e.id));
if (hoIdsAfter.size !== hoIdsBefore.size || [...hoIdsBefore].some((id) => !hoIdsAfter.has(id))) { console.error('holdout id 集合改变'); process.exit(1); }
ho.signature = holdoutSignature(ho.entries);
ho.goldSize = freeze.goldSize; ho.holdoutSize = freeze.holdoutSize; ho.devSize = freeze.devSize;
const dev = devOf(gold, ho);
const coveredSenses = new Set(gold.entries.map((e) => e.surface + '|' + e.sense_key)).size;
console.log(`addedSenses=${addedSenses}(mapped${mapped}/verbatim${verbatim}) goldAdded=${added.length} skip=${skip} draft=${gold.entries.length} coveredSenses=${coveredSenses} holdout=${ho.entries.length} dev=${dev.length} metaChanged=${metaChanged}`);
if (!dry) {
  fs.writeFileSync(CAND, JSON.stringify(cand, null, 2) + '\n');
  fs.writeFileSync(AMB, JSON.stringify(amb, null, 2) + '\n');
  fs.writeFileSync(HO, JSON.stringify(ho, null, 2) + '\n');
  fs.writeFileSync(DRAFT, JSON.stringify(gold, null, 2) + '\n');
  fs.writeFileSync(ENH, JSON.stringify(enh, null, 2) + '\n');
  console.log('written cand+amb+holdout+draft+enh');
} else console.log('(dry-run)');