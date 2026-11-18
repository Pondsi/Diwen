// 增强层扩面合并（round165，#54）：tmp/enhance-expansion.json 增量合入 data/wsd-enhance.json。
// 对比定义：expansion 同 key 覆盖（更精准），保留 expansion 未含的既有 key（保覆盖不变式）。
// fewshot：追加 dev 句，严禁 holdout 原句。notes：expansion 非空则覆盖。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENH = path.join(ROOT, 'data', 'wsd-enhance.json');
const EXP = path.join(ROOT, 'tmp', 'enhance-expansion.json');
const HO = path.join(ROOT, 'data', 'zh-sense-gold-holdout.json');
const CAND = path.join(ROOT, 'data', 'zh-sense-candidates.json');
const dry = process.argv.includes('--dry');
const enh = JSON.parse(fs.readFileSync(ENH, 'utf8'));
const exp = JSON.parse(fs.readFileSync(EXP, 'utf8'));
const ho = JSON.parse(fs.readFileSync(HO, 'utf8'));
const hoTexts = new Set((ho.entries || ho).map((e) => e.text));
const cand = JSON.parse(fs.readFileSync(CAND, 'utf8'));
let leak = 0, merged = 0, addedFew = 0;
for (const [surface, e] of Object.entries(exp)) {
  enh[surface] ??= { contrastive: {}, fewshot: [], notes: '' };
  const tgt = enh[surface];
  if (e.contrastive) { tgt.contrastive = { ...tgt.contrastive, ...e.contrastive }; merged++; }
  if (e.notes) tgt.notes = e.notes;
  if (Array.isArray(e.fewshot)) {
    tgt.fewshot ??= [];
    const have = new Set(tgt.fewshot.map((f) => f.sentence));
    for (const f of e.fewshot) {
      if (hoTexts.has(f.sentence)) { leak++; console.log('LEAK skip:', f.sentence); continue; }
      if (have.has(f.sentence)) continue;
      tgt.fewshot.push({ ...f, source: f.source || 'dev' }); have.add(f.sentence); addedFew++;
    }
  }
}
// 覆盖不变式：每个多义候选面的 contrastive 须覆盖全部 sense_key
const missing = [];
for (const entry of cand.entries) {
  if ((entry.senses || []).length < 2) continue;
  const c = enh[entry.surface]?.contrastive || {};
  for (const s of entry.senses) if (!c[s.sense_key]) missing.push(entry.surface + '/' + s.sense_key);
}
console.log(`merged surfaces=${merged} addedFewshot=${addedFew} leak=${leak}`);
if (missing.length) { console.error('对比定义覆盖缺口:\n' + missing.join('\n')); process.exit(1); }
if (leak) { console.error('存在 holdout 泄漏，中止'); process.exit(1); }
if (!dry) { fs.writeFileSync(ENH, JSON.stringify(enh, null, 2) + '\n'); console.log('written', ENH); }
else console.log('(dry-run)');