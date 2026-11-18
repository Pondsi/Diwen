// T3 batch1 合并后数据质量修正（round178）：空例句补中文例句 / 头leader≥2句 / 简繁同形归属一致 / 重生gold+holdout重签名。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { holdoutSignature } from './gold-holdout.mjs';
import { loadLexicon } from '../../src/lexicon/index.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const S2T = { 亲: '親', 携: '攜', 开: '開', 条: '條', 弹: '彈', 药: '藥', 兴: '興', 风: '風', 领: '領', 质: '質', 视: '視', 个: '個', 级: '級', 热: '熱', 长: '長', 过: '過', 处: '處', 头: '頭' };
const toTW = (s) => [...s].map((c) => S2T[c] || c).join('');
const cand = JSON.parse(fs.readFileSync(D('zh-sense-candidates.json'), 'utf8'));
const amb = JSON.parse(fs.readFileSync(D('zh-sense-ambiguous-sentences.json'), 'utf8'));
const ho = JSON.parse(fs.readFileSync(D('zh-sense-gold-holdout.json'), 'utf8'));
const zh = JSON.parse(fs.readFileSync(D('surfaces/zh.json'), 'utf8'));
const tw = JSON.parse(fs.readFileSync(D('surfaces/zh-TW.json'), 'utf8'));

// 1. 补空例句（语法化/emic 义，中文例词）
const EX = {
  '头|suffix_noun': '石头。木头。砖头。馒头。',
  '头|suffix_locative': '上头。下头。前头。后头。里头。',
  '天|heavenly_stem': '～干地支。甲乙丙丁戊己庚辛壬癸。',
  '月|month': '～份。正～。腊～。每个～。',
  '大|doctor': '～夫（医生）。～王。',
};
let exFixed = 0;
for (const e of cand.entries) for (const s of e.senses) {
  const k = e.surface + '|' + s.sense_key;
  if (EX[k] && (!s.example || !s.example.trim())) { s.example = EX[k]; exFixed++; }
}
// 2. 头 leader ≥2 句
const leaderSense = cand.entries.find((e) => e.surface === '头').senses.find((s) => s.sense_key === 'leader');
const leaderCount = amb.sentences.filter((s) => s.surface === '头' && s.sense_key === 'leader').length;
let leaderAdded = 0;
if (leaderCount < 2 && leaderSense) {
  amb.sentences.push({ surface: '头', sense_key: 'leader', sentence: '他是我们单位的头儿。', start: 7, end: 8, concept: leaderSense.concept, verbatim: !!leaderSense.verbatim });
  leaderAdded = 1;
}
// 3. 简繁同形归属一致（mirror zh→tw for same-form keys）
let mirror = 0;
for (const [word, id] of Object.entries(zh.concepts)) {
  if (word === toTW(word)) { // 简繁同形
    if (tw.concepts[word] !== id) { tw.concepts[word] = id; mirror++; }
  }
}
tw.size = Object.keys(tw.concepts).length;
// 4. 重生 gold + holdout 重签名
const lex = loadLexicon(undefined, { noCache: true });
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
fs.writeFileSync(D('zh-sense-candidates.json'), JSON.stringify(cand, null, 2) + '\n');
fs.writeFileSync(D('zh-sense-ambiguous-sentences.json'), JSON.stringify(amb, null, 2) + '\n');
fs.writeFileSync(D('zh-sense-gold-draft.json'), JSON.stringify(gold, null, 2) + '\n');
fs.writeFileSync(D('zh-sense-gold-holdout.json'), JSON.stringify(ho, null, 2) + '\n');
fs.writeFileSync(D('surfaces/zh-TW.json'), JSON.stringify(tw, null, 2) + '\n');
console.log(JSON.stringify({ exFixed, leaderAdded, leaderCountBefore: leaderCount, mirror, gold: gold.entries.length, holdoutMeta: meta, twForms: tw.size }, null, 2));