// T3 batch1 主线串行合并（round178）：37 新概念(3056-3092)+118 义项(16 面)+236 gold 句。
// 跨家族验证已达成（qwen4 独立盲标 vs deepseek 家族 κ=1.0，tmp/t3-crossfamily-result.json）。
// 主人裁定：t3b1-014 头→side(3041)、t3b1-053 目→look(21)。坐标口径：空闲区（T2 先例，自决接受）。
// 备份+SHA256 先行；holdout 标签/切分不变，仅 polysemyDegree 重签名。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { holdoutSignature } from './gold-holdout.mjs';
import { loadLexicon, validateLexicon } from '../../src/lexicon/index.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const dry = process.argv.includes('--dry');
const S2T = { 亲: '親', 携: '攜', 开: '開', 条: '條', 弹: '彈', 药: '藥', 兴: '興', 风: '風', 领: '領', 质: '質', 视: '視', 个: '個', 级: '級', 热: '熱', 长: '長', 过: '過', 处: '處', 头: '頭' };
const toTW = (s) => [...s].map((c) => S2T[c] || c).join('');
const RULINGS = { 't3b1-014': { sense_key: 'side', concept: 3041 }, 't3b1-053': { sense_key: 'look', concept: 21 } };

const FILES = ['roots.json', 'zh-sense-candidates.json', 'zh-sense-ambiguous-sentences.json', 'zh-sense-gold-draft.json', 'zh-sense-gold-holdout.json', 'surfaces/zh.json', 'surfaces/zh-TW.json'];
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(ROOT, 'data', '_t3-batch1-backup-' + stamp);
const sha = {};
if (!dry) {
  fs.mkdirSync(backupDir, { recursive: true });
  for (const f of FILES) { const buf = fs.readFileSync(D(f)); sha[f] = crypto.createHash('sha256').update(buf).digest('hex'); fs.writeFileSync(path.join(backupDir, f.replace(/\//g, '__')), buf); }
  fs.writeFileSync(path.join(backupDir, 'SHA256.json'), JSON.stringify(sha, null, 2));
}

const roots = JSON.parse(fs.readFileSync(D('roots.json'), 'utf8'));
const cand = JSON.parse(fs.readFileSync(D('zh-sense-candidates.json'), 'utf8'));
const amb = JSON.parse(fs.readFileSync(D('zh-sense-ambiguous-sentences.json'), 'utf8'));
const ho = JSON.parse(fs.readFileSync(D('zh-sense-gold-holdout.json'), 'utf8'));
const zh = JSON.parse(fs.readFileSync(D('surfaces/zh.json'), 'utf8'));
const tw = JSON.parse(fs.readFileSync(D('surfaces/zh-TW.json'), 'utf8'));
const concepts = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp/t3-batch1-concepts.json'), 'utf8')).concepts;
const senses = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp/t3-batch1-senses.json'), 'utf8')).senses;
const goldT3 = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp/t3-batch1-gold.json'), 'utf8')).entries;

// 1. 新概念
const usedId = new Set(roots.map((r) => r.id));
const usedPair = new Set(roots.map((r) => r.s3a + ':' + r.s3b));
for (const c of concepts) {
  if (usedId.has(c.id)) { console.error('id 冲突', c.id); process.exit(1); }
  if (usedPair.has(c.s3a + ':' + c.s3b)) { console.error('坐标冲突', c.id, c.s3a + ':' + c.s3b); process.exit(1); }
  const { surface, sense_key, zhWord, twWord, anchor, ...root } = c; // 剥离非 root 字段（若有）
  roots.push(root); usedId.add(c.id); usedPair.add(c.s3a + ':' + c.s3b);
}
// 2. 候选义项（按 surface 分组）
const bySurface = new Map();
for (const s of senses) { if (!bySurface.has(s.surface)) bySurface.set(s.surface, []); bySurface.get(s.surface).push(s); }
let addedSenses = 0;
for (const [surface, ss] of bySurface) {
  let entry = cand.entries.find((e) => e.surface === surface);
  if (!entry) { entry = { surface, senses: [] }; cand.entries.push(entry); }
  for (const s of ss) {
    if (entry.senses.some((x) => x.sense_key === s.sense_key)) continue;
    const isV = s.status === 'verbatim';
    const sense = { sense_key: s.sense_key, pinyin: s.pinyin, concept: isV ? null : s.concept, definitionZh: s.definitionZh, example: s.example, source: s.source, verbatim: isV };
    if (isV) sense.verbatimNote = '迪文暂无该义项对应概念；如实指向原文（公理④）。';
    entry.senses.push(sense); addedSenses++;
  }
}
// 3. gold 句入 amb（应用主人裁定）
let ruled = 0;
for (const e of goldT3) {
  let sk = e.sense_key, concept = e.concept, verbatim = e.verbatim;
  if (RULINGS[e.id]) { sk = RULINGS[e.id].sense_key; concept = RULINGS[e.id].concept; verbatim = false; ruled++; }
  amb.sentences.push({ surface: e.surface, sense_key: sk, sentence: e.sentence, start: e.start, end: e.end, concept, verbatim });
}
// 4. 表层包：新概念 lemma_zh + 新表面字（若缺，映射到首个 mapped 义项概念）
for (const c of concepts) { zh.concepts[c.lemma_zh] = c.id; tw.concepts[toTW(c.lemma_zh)] = c.id; }
for (const [surface, ss] of bySurface) {
  const primary = ss.find((s) => s.status !== 'verbatim');
  if (primary) {
    if (!(surface in zh.concepts)) zh.concepts[surface] = primary.concept;
    const twSurf = toTW(surface);
    if (!(twSurf in tw.concepts)) tw.concepts[twSurf] = primary.concept;
  }
}
zh.size = Object.keys(zh.concepts).length; tw.size = Object.keys(tw.concepts).length;

// 5. 校验
const { valid, errors } = validateLexicon(roots);
if (!valid) { console.error('validateLexicon 失败:', errors.slice(0, 8)); process.exit(1); }
const lex = loadLexicon(undefined, { noCache: true });
// 6. 重生 gold draft
const { gold } = buildSenseGoldDraft({ lex, sentences: amb, candidates: cand });
// 7. holdout polysemyDegree 重签名（标签/切分不变）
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

console.log(JSON.stringify({ roots: roots.length, candSurfaces: cand.entries.length, candSenses: cand.entries.reduce((a, e) => a + e.senses.length, 0), addedSenses, amb: amb.sentences.length, gold: gold.entries.length, goldSenses: new Set(gold.entries.map((e) => e.surface + '|' + e.sense_key)).size, zhForms: zh.size, twForms: tw.size, holdoutMeta: meta, ruled, validateLexicon: 'valid', backup: dry ? '(dry)' : backupDir }, null, 2));
if (!dry) {
  fs.writeFileSync(D('roots.json'), JSON.stringify(roots, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-candidates.json'), JSON.stringify(cand, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-ambiguous-sentences.json'), JSON.stringify(amb, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-gold-draft.json'), JSON.stringify(gold, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-gold-holdout.json'), JSON.stringify(ho, null, 2) + '\n');
  fs.writeFileSync(D('surfaces/zh.json'), JSON.stringify(zh, null, 2) + '\n');
  fs.writeFileSync(D('surfaces/zh-TW.json'), JSON.stringify(tw, null, 2) + '\n');
  console.log('written: roots+cand+amb+draft+holdout+surfaces(zh/zh-TW); backup ' + backupDir);
} else console.log('(dry-run，未写)');