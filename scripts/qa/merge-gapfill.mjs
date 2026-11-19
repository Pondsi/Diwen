// 概念缺口填补合并（round181）：node scripts/qa/merge-gapfill.mjs --batch=N [--dry]
// 读 tmp/gapfill-batchN.json {concepts,upgrades,keep}：立新概念（id 压实）+ 升级现有 verbatim 义项→mapped + 更新 gold + 表层镜像。
// keep（合法 verbatim）保留并附理由。备份+SHA256；holdout 标签/切分不变仅 polysemyDegree 重签名。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSenseGoldDraft } from './build-sense-gold.mjs';
import { holdoutSignature } from './gold-holdout.mjs';
import { loadLexicon, validateLexicon } from '../../src/lexicon/index.js';
import { S2T, toTW } from './s2t-map.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const arg = (k) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : null; };
const N = arg('batch');
if (!N) { console.error('需 --batch=N'); process.exit(1); }
const dry = process.argv.includes('--dry');
const FILES = ['roots.json', 'zh-sense-candidates.json', 'zh-sense-ambiguous-sentences.json', 'zh-sense-gold-draft.json', 'zh-sense-gold-holdout.json', 'surfaces/zh.json', 'surfaces/zh-TW.json'];
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(ROOT, 'data', `_gapfill-batch${N}-backup-` + stamp);
if (!dry) {
  fs.mkdirSync(backupDir, { recursive: true });
  const sha = {};
  for (const f of FILES) { const buf = fs.readFileSync(D(f)); sha[f] = crypto.createHash('sha256').update(buf).digest('hex'); fs.writeFileSync(path.join(backupDir, f.replace(/\//g, '__')), buf); }
  fs.writeFileSync(path.join(backupDir, 'SHA256.json'), JSON.stringify(sha, null, 2));
}
const roots = JSON.parse(fs.readFileSync(D('roots.json'), 'utf8'));
const cand = JSON.parse(fs.readFileSync(D('zh-sense-candidates.json'), 'utf8'));
const amb = JSON.parse(fs.readFileSync(D('zh-sense-ambiguous-sentences.json'), 'utf8'));
const ho = JSON.parse(fs.readFileSync(D('zh-sense-gold-holdout.json'), 'utf8'));
const zh = JSON.parse(fs.readFileSync(D('surfaces/zh.json'), 'utf8'));
const tw = JSON.parse(fs.readFileSync(D('surfaces/zh-TW.json'), 'utf8'));
const gf = JSON.parse(fs.readFileSync(path.join(ROOT, `tmp/gapfill-batch${N}.json`), 'utf8'));
let concepts = gf.concepts || [];
let upgrades = gf.upgrades || [];
const keep = gf.keep || [];

// holdout 冻结保护：升级若涉及 holdout 句的义项 → 排除（保留 verbatim），维持冻结 holdout 标签/产品±3pp 认证基准不变。
const hoKeys = new Set(ho.entries.map((e) => e.surface + '|' + e.sense_key));
const holdoutExcluded = [];
const safeUpgrades = [];
for (const u of upgrades) {
  if (hoKeys.has(u.surface + '|' + u.sense_key)) { holdoutExcluded.push(u); keep.push({ surface: u.surface, sense_key: u.sense_key, reason: 'holdout 冻结保护，暂不升级（涉及冻结评测句）' }); }
  else safeUpgrades.push(u);
}
upgrades = safeUpgrades;
// 移除仅被排除升级引用的孤儿新概念（保留仍被 safeUpgrades 引用的）
const referencedNew = new Set(upgrades.map((u) => u.concept));
const beforeConcepts = concepts.length;
concepts = concepts.filter((c) => referencedNew.has(c.id));
if (holdoutExcluded.length || concepts.length !== beforeConcepts) console.log('holdout 排除升级', holdoutExcluded.length, '；孤儿新概念移除', beforeConcepts - concepts.length, '；保留新概念', concepts.length);

// id 压实
const maxId = roots.reduce((a, r) => Math.max(a, r.id), 0);
const idMap = new Map();
concepts.forEach((c, i) => { const nid = maxId + 1 + i; idMap.set(c.id, nid); c.id = nid; });
const remap = (cid) => (cid != null && idMap.has(cid) ? idMap.get(cid) : cid);
for (const u of upgrades) u.concept = remap(u.concept);
if (idMap.size) console.log('id 压实:', idMap.size, '概念 →', maxId + 1, '..', maxId + idMap.size);

// 新概念冲突检查 + 加入
const usedId = new Set(roots.map((r) => r.id));
// 无字形概念（s3a/s3b=null）共用默认字形、id 键控，退出坐标键冲突检查（镜像 validateLexicon:96-109）。
const usedPair = new Set(roots.filter((r) => r.s3a != null && r.s3b != null).map((r) => r.s3a + ':' + r.s3b));
const usedLemmaZh = new Set(roots.map((r) => r.lemma_zh));
for (const c of concepts) {
  if (usedId.has(c.id)) { console.error('id 冲突', c.id); process.exit(1); }
  const glyphless = c.s3a == null && c.s3b == null;
  if ((c.s3a == null) !== (c.s3b == null)) { console.error('s3a/s3b 须同为 null 或同为整数', c.id); process.exit(1); }
  if (!glyphless && usedPair.has(c.s3a + ':' + c.s3b)) { console.error('坐标冲突', c.id, c.s3a + ':' + c.s3b); process.exit(1); }
  if (usedLemmaZh.has(c.lemma_zh)) { console.error('lemma_zh 冲突', c.id, c.lemma_zh); process.exit(1); }
  roots.push(c); usedId.add(c.id); if (!glyphless) usedPair.add(c.s3a + ':' + c.s3b); usedLemmaZh.add(c.lemma_zh);
}
// 升级现有 verbatim 义项 → mapped
let upgraded = 0; const upgIndex = new Map();
for (const u of upgrades) {
  const entry = cand.entries.find((e) => e.surface === u.surface);
  const sense = entry && entry.senses.find((s) => s.sense_key === u.sense_key);
  if (!sense) { console.error('upgrade 义项不存在', u.surface, u.sense_key); process.exit(1); }
  if (!sense.verbatim) { console.error('upgrade 义项非 verbatim', u.surface, u.sense_key); process.exit(1); }
  sense.verbatim = false; sense.concept = u.concept; delete sense.verbatimNote;
  upgraded++; upgIndex.set(u.surface + '|' + u.sense_key, u.concept);
}
// 更新 gold 源句（amb）：匹配 upgrade 的 surface+sense_key → concept/verbatim
let goldUpgraded = 0;
for (const s of amb.sentences) {
  const k = s.surface + '|' + s.sense_key;
  if (upgIndex.has(k)) { s.concept = upgIndex.get(k); s.verbatim = false; goldUpgraded++; }
}
// keep：附理由（保留 verbatim）
let kept = 0;
for (const kp of keep) {
  const entry = cand.entries.find((e) => e.surface === kp.surface);
  const sense = entry && entry.senses.find((s) => s.sense_key === kp.sense_key);
  if (sense && sense.verbatim) { sense.verbatimNote = '公理④合法 verbatim：' + (kp.reason || '语法化/无对应概念'); kept++; }
}
// 表层镜像（新概念 lemma_zh）
for (const c of concepts) { zh.concepts[c.lemma_zh] = c.id; tw.concepts[toTW(c.lemma_zh)] = c.id; }
zh.size = Object.keys(zh.concepts).length; tw.size = Object.keys(tw.concepts).length;
const { valid, errors } = validateLexicon(roots);
if (!valid) { console.error('validateLexicon 失败:', errors.slice(0, 8)); process.exit(1); }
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
const vCount = cand.entries.reduce((a, e) => a + e.senses.filter((s) => s.verbatim).length, 0);
console.log(JSON.stringify({ batch: N, newConcepts: concepts.length, upgraded, goldUpgraded, kept, roots: roots.length, verbatimRemaining: vCount, candSenses: cand.entries.reduce((a, e) => a + e.senses.length, 0), gold: gold.entries.length, zhForms: zh.size, twForms: tw.size, holdoutMeta: meta, validateLexicon: 'valid' }, null, 2));
if (!dry) {
  fs.writeFileSync(D('roots.json'), JSON.stringify(roots, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-candidates.json'), JSON.stringify(cand, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-ambiguous-sentences.json'), JSON.stringify(amb, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-gold-draft.json'), JSON.stringify(gold, null, 2) + '\n');
  fs.writeFileSync(D('zh-sense-gold-holdout.json'), JSON.stringify(ho, null, 2) + '\n');
  fs.writeFileSync(D('surfaces/zh.json'), JSON.stringify(zh, null, 2) + '\n');
  fs.writeFileSync(D('surfaces/zh-TW.json'), JSON.stringify(tw, null, 2) + '\n');
  console.log('written gapfill batch' + N + '; backup ' + backupDir);
} else console.log('(dry-run)');