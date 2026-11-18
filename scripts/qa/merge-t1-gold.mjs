// T1 gold 合并（round166）：round156 新13义项的策展句（tmp/pm3pp-gold-t1t2.json T1）入 ambiguous-sentences（dev），
// 重生 draft + 更新冻结 holdout 的 polysemyDegree 派生元数据 + 重签名。铁律：holdout 标签/切分 id 不变。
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
const T1T2 = path.join(ROOT, 'tmp', 'pm3pp-gold-t1t2.json');
const dry = process.argv.includes('--dry');

const amb = JSON.parse(fs.readFileSync(AMB, 'utf8'));
const cand = JSON.parse(fs.readFileSync(CAND, 'utf8'));
const ho = JSON.parse(fs.readFileSync(HO, 'utf8'));
const t1t2 = JSON.parse(fs.readFileSync(T1T2, 'utf8'));
const candIdx = new Map();
for (const e of cand.entries) for (const s of e.senses) candIdx.set(e.surface + '|' + s.sense_key, s);
const hoTexts = new Set(ho.entries.map((e) => e.text));
const ambTexts = new Set(amb.sentences.map((s) => s.sentence));

// holdout 标签快照（不变性核验基线）
const labelOf = (e) => JSON.stringify([e.id, e.text, e.surface, e.sense_key, e.span, e.conceptId, e.verbatim, e.domain]);
const hoLabelsBefore = new Map(ho.entries.map((e) => [e.id, labelOf(e)]));
const hoIdsBefore = new Set(ho.entries.map((e) => e.id));
const freezeGoldSize = ho.goldSize, freezeHoldoutSize = ho.holdoutSize, freezeDevSize = ho.devSize;

const t1 = t1t2.entries.filter((e) => e.tier === 'T1');
const added = []; let skip = 0;
for (const e of t1) {
  const cs = candIdx.get(e.surface + '|' + e.sense_key);
  if (!cs) { console.log('候选无此义项 skip:', e.surface + '|' + e.sense_key); skip++; continue; }
  const sentence = e.text;
  if (hoTexts.has(sentence) || ambTexts.has(sentence)) { skip++; continue; }
  const cnt = sentence.split(e.surface).length - 1;
  if (cnt !== 1) { console.log('surface 非恰现1次 skip:', sentence, e.surface, cnt); skip++; continue; }
  const start = sentence.indexOf(e.surface);
  added.push({ surface: e.surface, sense_key: e.sense_key, sentence, start, end: start + e.surface.length, concept: cs.concept, verbatim: !!cs.verbatim });
  ambTexts.add(sentence);
}
// 每新义项≥2句核验
const newKeys = [...new Set(t1.map((e) => e.surface + '|' + e.sense_key))];
const addCount = {};
for (const a of added) addCount[a.surface + '|' + a.sense_key] = (addCount[a.surface + '|' + a.sense_key] || 0) + 1;
const existingCount = {};
for (const s of amb.sentences) existingCount[s.surface + '|' + s.sense_key] = (existingCount[s.surface + '|' + s.sense_key] || 0) + 1;
const short = newKeys.filter((k) => (existingCount[k] || 0) + (addCount[k] || 0) < 2);
console.log(`T1 added=${added.length} skip=${skip} newKeys=${newKeys.length} short(<2句)=${short.length}`, short);
if (short.length) { console.error('有义项不足2句，中止'); process.exit(1); }

amb.sentences.push(...added);
const { gold } = buildSenseGoldDraft({ lex: loadLexicon(), sentences: amb });
const goldById = new Map(gold.entries.map((e) => [e.id, e]));
// 更新 holdout polysemyDegree（派生元数据），标签不变
let metaChanged = 0;
for (const e of ho.entries) {
  const g = goldById.get(e.id);
  if (!g) { console.error('holdout id 不在当前 gold:', e.id); process.exit(1); }
  if (labelOf(e) !== labelOf(g)) { console.error('holdout 标签漂移（非元数据）:', e.id); process.exit(1); }
  if (e.polysemyDegree !== g.polysemyDegree) { e.polysemyDegree = g.polysemyDegree; metaChanged++; }
}
// 切分 id 不变核验
const hoIdsAfter = new Set(ho.entries.map((e) => e.id));
if (hoIdsAfter.size !== hoIdsBefore.size || [...hoIdsBefore].some((id) => !hoIdsAfter.has(id))) { console.error('holdout id 集合改变'); process.exit(1); }
ho.signature = holdoutSignature(ho.entries);
ho.goldSize = freezeGoldSize; ho.holdoutSize = freezeHoldoutSize; ho.devSize = freezeDevSize; // freeze-time 留痕
// 扩容分支自洽：dev = gold \ holdout
const dev = devOf(gold, ho);
if (dev.length !== gold.entries.length - ho.entries.length) { console.error('dev 计数不符'); process.exit(1); }
console.log(`draft=${gold.entries.length} holdout=${ho.entries.length} dev=${dev.length} polysemyMetaChanged=${metaChanged} signature=${ho.signature.slice(0, 12)}…`);
if (!dry) {
  fs.writeFileSync(AMB, JSON.stringify(amb, null, 2) + '\n');
  fs.writeFileSync(HO, JSON.stringify(ho, null, 2) + '\n');
  fs.writeFileSync(DRAFT, JSON.stringify(gold, null, 2) + '\n');
  console.log('written ambiguous-sentences + holdout + draft');
} else console.log('(dry-run)');