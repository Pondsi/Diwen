// def-gloss-scan.mjs —— 全库释义污染扫描（round272 数据缺陷线）。
//
//   node scripts/qa/def-gloss-scan.mjs
//
// 三类客观判据（只报不改，人工/精读 triage 后另修）：
//   A. 跨概念重复释义：同一 definitionZh 原文出现在 ≥2 个不同 concept 下（复制型失真，如冠军案）；
//   B. 纯同义词释义：definitionZh 恰好等于另一概念的 lemma（释词即义项，无内容）；
//   C. 释词开头：definitionZh 以另一概念 lemma + 「；」「，」开头（释义用语写进正文，如「好像；两者相似」）。
// semanticApproval=false；只读扫描。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const roots = read('data/roots.json');
const lemmaSet = new Map(); // lemma -> [ids]
for (const r of roots) {
  const l = (r.lemma_zh || '').trim();
  if (!l) continue;
  if (!lemmaSet.has(l)) lemmaSet.set(l, []);
  lemmaSet.get(l).push(r.id);
}
console.log('概念', roots.length, '｜词形', lemmaSet.size);

// 汇集 (defText -> [{concept, surface, sense_key, file}])
const byDef = new Map();
function addDef(def, concept, surface, senseKey, file) {
  const d = String(def || '').trim();
  if (d.length < 4) return;
  if (!byDef.has(d)) byDef.set(d, []);
  byDef.get(d).push({ concept, surface, senseKey, file });
}
for (const r of roots) {
  const ce = r.grounding && r.grounding.chainExcerpt;
  if (ce) addDef(ce, r.id, r.lemma_zh, '(chainExcerpt)', 'roots.json');
}
for (const f of ['data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json']) {
  const doc = read(f);
  for (const e of doc.entries || []) {
    for (const s of e.senses || []) {
      if (s.concept == null) continue;
      addDef(s.definitionZh, s.concept, e.surface, s.sense_key, path.basename(f));
    }
  }
}
console.log('释义文本', byDef.size, '条');

// A. 跨概念重复释义
const dupA = [];
for (const [d, arr] of byDef) {
  const concepts = [...new Set(arr.map((x) => x.concept))];
  if (concepts.length >= 2) dupA.push({ def: d, concepts, hits: arr });
}
dupA.sort((a, b) => b.concepts.length - a.concepts.length);
console.log('\n=== A. 跨概念重复释义:', dupA.length, '条文本 ===');
for (const x of dupA.slice(0, 15)) {
  console.log('  [' + x.concepts.length + ' 概念]', JSON.stringify(x.def.slice(0, 40)), '→', x.concepts.slice(0, 6).join(','));
}

// B. 纯同义词释义（def == 另一概念 lemma）
const dupB = [];
for (const [d, arr] of byDef) {
  const owners = lemmaSet.get(d);
  if (!owners) continue;
  const foreign = arr.filter((x) => !owners.includes(x.concept));
  if (foreign.length) dupB.push({ def: d, lemmaConcepts: owners, hits: foreign });
}
console.log('\n=== B. 纯同义词释义:', dupB.length, '条 ===');
for (const x of dupB.slice(0, 15)) {
  console.log('  def=' + JSON.stringify(x.def), '词形概念=' + x.lemmaConcepts.join(','), '被写入:', x.hits.map((h) => h.concept + '@' + h.senseKey).join(' '));
}

// C. 释词开头（lemma + 「；」「，」开头）
const dupC = [];
for (const [d, arr] of byDef) {
  for (const [lemma, owners] of lemmaSet) {
    if (lemma.length < 2 || lemma.length > 4) continue;
    if (!d.startsWith(lemma)) continue;
    const rest = d[lemma.length];
    if (rest !== '；' && rest !== '，' && rest !== ',') continue;
    const foreign = arr.filter((x) => !owners.includes(x.concept));
    if (foreign.length) dupC.push({ def: d, gloss: lemma, lemmaConcepts: owners, hits: foreign });
    break;
  }
}
console.log('\n=== C. 释词开头:', dupC.length, '条 ===');
for (const x of dupC.slice(0, 15)) {
  console.log('  [' + x.gloss + ']', JSON.stringify(x.def.slice(0, 36)), '被写入:', x.hits.map((h) => h.concept + '@' + h.senseKey).join(' '));
}

const out = {
  semanticApproval: false,
  role: '全库释义污染扫描（只报不改）：A 跨概念重复释义 / B 纯同义词释义 / C 释词开头',
  scannedDefs: byDef.size,
  counts: { A: dupA.length, B: dupB.length, C: dupC.length },
  A: dupA.slice(0, 60),
  B: dupB.slice(0, 60),
  C: dupC.slice(0, 60),
};
fs.writeFileSync(path.join(ROOT, 'tmp', 'def-gloss-scan-272.json'), JSON.stringify(out, null, 1) + '\n');
console.log('\n已写 tmp/def-gloss-scan-272.json');
