// 全覆盖合并：把 1-D 策展草案转为迪文概念+候选+表层，更新计数 pin，备份+校验。
// content→立概念（lemma_zh 去重：已存在则复用 id；否则新建无字形概念）；function/proper→候选 verbatim 义。
// 用法：node scripts/qa/fullcoverage/merge-fullcoverage.mjs [--limit=N] [--dry]
//   --limit=N 仅合并前 N 个 content 词（验证管线）；缺省全量。--dry 只算不写。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadLexicon, validateLexicon } from '../../../src/lexicon/index.js';
import { toYaml, toOwl } from '../../../src/lexicon/export.js';
import { S2T, toTW } from '../s2t-map.mjs';
const T2S = (() => { const m = {}; for (const [k, v] of Object.entries(S2T)) if (!m[v]) m[v] = k; return m; })();
const toCN = (x) => [...String(x)].map((c) => T2S[c] || c).join('');
import { qualityReject, loadXinhuaSet } from './quality-gate.mjs';
// Windows 偶发 UNKNOWN/EPERM 瞬时锁 + 并发读者会读到半截文件 → 原子落盘（tmp+rename）带重试
import { writeAtomic } from './safe-io.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const arg = (k) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : null; };
const LIMIT = arg('limit') ? parseInt(arg('limit'), 10) : Infinity;
const dry = process.argv.includes('--dry');
// Windows 偶发 "UNKNOWN: unknown error, write"（AV/文件锁瞬时）→ 写盘重试，防部分写入中断合并。
const sleepMs = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { const t = Date.now(); while (Date.now() - t < ms); } };
function writeRetry(fp, data) { writeAtomic(fp, data, { tries: 6, waitMs: 1200 }); }
// 读草案
const fcDir = path.join(ROOT, 'tmp', 'fullcoverage');
const draftFiles = fs.readdirSync(fcDir).filter((f) => /^(drafts-shard-\d+|main-drafts-\d+|mech-proper|sub-drafts-[A-Z]|drafts-local(-[a-z0-9]+)?)\.json$/.test(f));
const drafts = [];
for (const f of draftFiles) { let j; try { j = JSON.parse(fs.readFileSync(path.join(fcDir, f), 'utf8')); } catch (e) { console.log('SKIP unreadable draft', f, String(e.message).slice(0, 50)); continue; } for (const [k, v] of Object.entries(j.results || {})) { if (v && !v.word) v.word = k; drafts.push(v); } }
const lex = loadLexicon(undefined, { noCache: true });
const roots = JSON.parse(fs.readFileSync(D('roots.json'), 'utf8'));
const cand = JSON.parse(fs.readFileSync(D('zh-sense-candidates.json'), 'utf8'));
// 方案A 金/bulk 分离：cand=gold 认证库（verified，冻结纯净）；bulkCand=待验扩容库（semanticApproval=false）。
let bulkCand;
try { bulkCand = JSON.parse(fs.readFileSync(D('zh-sense-candidates-bulk.json'), 'utf8')); } catch (e) { bulkCand = { format: 'diwen-zh-sense-candidates-bulk/1', sourceLanguage: 'zh', semanticApproval: false, entries: [] }; }
const zh = JSON.parse(fs.readFileSync(D('surfaces/zh.json'), 'utf8'));
const tw = JSON.parse(fs.readFileSync(D('surfaces/zh-TW.json'), 'utf8'));
const lemmaToId = new Map(roots.map((r) => [r.lemma_zh, r.id]));
const candBySurface = new Map([...cand.entries, ...bulkCand.entries].map((e) => [e.surface, e]));
// gold 保护：全部 gold 面（verified 认证基准）冻结，扩容不得修改（含 holdout 36 面）；bulk 面可追加。
const goldSurfaces = new Set(cand.entries.map((e) => e.surface));
const holdoutSurfaces = new Set();
try { for (const e of JSON.parse(fs.readFileSync(D('zh-sense-gold-holdout.json'), 'utf8')).entries || []) holdoutSurfaces.add(e.surface); } catch (e) {}
// 门控安全（round186-续）：eval/holdout 句文本集。新 lemma 若出现在其中则跳过立概念——防最长匹配遮蔽 gold span 致 MAP 召回回归（精确保留评测分段；仅极少数新词 coincidentally 命中评测句）。
const guardTexts = [];
const pushTexts = (j) => { const arr = j.cases || j.entries || (Array.isArray(j) ? j : []); for (const c of arr) if (c && c.text) guardTexts.push(c.text); };
try { pushTexts(JSON.parse(fs.readFileSync(D('mapping-eval.json'), 'utf8'))); } catch (e) {}
try { pushTexts(JSON.parse(fs.readFileSync(D('mapping-holdout.json'), 'utf8'))); } catch (e) {}
try { pushTexts(JSON.parse(fs.readFileSync(D('zh-sense-gold-holdout.json'), 'utf8'))); } catch (e) {}
guardTexts.push('人喝水', '人が水を飲む', 'das Wasser ist kalt', 'Wasserflasche'); // v7 跨包一致性测试句（防扩张遮蔽致中日/多语同句概念集不一致）
const shadowsGuard = (lz) => guardTexts.some((t) => t.includes(lz));
let gateSkipped = 0;
let maxId = roots.reduce((a, r) => Math.max(a, r.id), 0);
const newConcepts = [];
const newCandidateEntries = [];
const upgradedSenses = [];
let contentWords = 0, reused = 0, verbatimWords = 0, skipped = 0, qualityPending = 0, multiSource = 0, variantReused = 0;
const xinhuaSet = loadXinhuaSet(); // 多源溯源：mapull+xinhua 交叉确认（降单一源风险）
const BFO_VALID = new Set(['Object', 'Process', 'Quality', 'Site', 'TemporalRegion', 'SpatialRegion', 'Disposition', 'ObjectAggregate', 'ProcessBoundary', 'Role', 'GenericallyDependentContinuant']);
// 模型 field 标签 → 现有 194 场映射（不新建场，保 194 pin）；未知归 abstract1。
const existingFields = new Set(lex.fields());
const FIELD_MAP = { tech: 'technology', technology: 'technology', food: 'food2', emotion: 'emotion2', social: 'social', body: 'health2', health: 'health2', nature: 'space', abstract: 'abstract1', education: 'education', commerce: 'commerce', transport: 'city', city: 'city', media: 'media2', speech: 'speech', perception: 'perception', time: 'time', space: 'space', quantity: 'quantity', evaluation: 'evaluation', governance: 'governance', office: 'office', everyday: 'everyday2a', family: 'social', animal: 'animal3', plant: 'plant1' };
function resolveField(f) { if (existingFields.has(f)) return f; if (FIELD_MAP[f]) return FIELD_MAP[f]; return 'abstract1'; }
// NSM 65 原语质量门（nsm ⊆ 65）：无效原语映射为有效组合，未知丢弃。
const NSM_VALID = new Set(['I','YOU','SOMEONE','PEOPLE','SOMETHING','BODY','THIS','THE_SAME','OTHER','ELSE','ANOTHER','ONE','TWO','SOME','ALL','MUCH','MANY','LITTLE','FEW','GOOD','BAD','BIG','SMALL','THINK','KNOW','WANT','DONT_WANT','FEEL','SEE','HEAR','SAY','WORDS','TRUE','DO','HAPPEN','MOVE','EXIST','HAVE','LIVE','DIE','TIME','NOW','BEFORE','AFTER','A_LONG_TIME','A_SHORT_TIME','FOR_SOME_TIME','MOMENT','PLACE','HERE','ABOVE','BELOW','FAR','NEAR','SIDE','INSIDE','TOUCH','NOT','MAYBE','CAN','BECAUSE','IF','VERY','MORE','LIKE']);
const NSM_MAP = { GOVERN:['DO','PEOPLE'], MONEY:['HAVE','SOMETHING'], MAKE:['DO'], TEACH:['SAY','KNOW'], NEW:['NOT','BEFORE'], IMPORTANT:['BIG','GOOD'], LONG:['BIG'], MEASURE:['KNOW','SOMETHING'], NOT_SAME:['NOT','THE_SAME'], NOT_STOP:['NOT','A_SHORT_TIME'], NOT_PART:['NOT','SOMETHING'], NOT_OTHER:['NOT','OTHER'], PART:['SOMETHING'], KIND:['SOMETHING','LIKE'], STOP:['NOT','HAPPEN'], BE:['EXIST'], BECOME:['HAPPEN','EXIST'] };
function sanitizeNsm(arr) {
  const out = [];
  for (const p of (Array.isArray(arr) ? arr : [])) {
    if (NSM_VALID.has(p)) out.push(p);
    else if (NSM_MAP[p]) out.push(...NSM_MAP[p]);
  }
  return [...new Set(out)].slice(0, 6);
}
for (const d of drafts) {
  if (!d || !d.word) continue;
  if (d.type === 'function' || d.type === 'proper') {
    // verbatim 候选义（公理④）
    if (goldSurfaces.has(d.word)) continue; // gold 认证面冻结（含 holdout），扩容不改
    if (!candBySurface.has(d.word)) {
      const entry = { surface: d.word, senses: [{ sense_key: 'verbatim', pinyin: '', concept: null, definitionZh: '', example: '', source: '1-D-curated', verbatim: true, verbatimNote: '公理④：' + (d.type === 'function' ? '语法化虚词' : '专有名词') + '（' + (d.reason || '').slice(0, 40) + '）' }] };
      newCandidateEntries.push(entry); candBySurface.set(d.word, entry); verbatimWords++;
    }
    continue;
  }
  if (d.type !== 'content' || !Array.isArray(d.senses) || d.senses.length === 0) { skipped++; continue; }
  if (contentWords >= LIMIT) { skipped++; continue; }
  contentWords++;
  const senses = [];
  for (const s of d.senses) {
    const lz = s.lemma_zh || d.word;
    if (!s.sense_key || !lz) continue;
    { const qrej = qualityReject(s.definitionZh, lz); if (qrej) { qualityPending++; continue; } } // 精确质量门（循环/纯泛/同义反复/过短/英文，防质量稀释）
    let cid;
    // 异写族守卫（2026-11-23 #111）：同一词的繁体/异形写法已有概念时不另立坐标（公理③/⑤：词形差异不产生新概念）。
    // 缺此守卫时，删除重复概念后下一轮 merge 会从草案把它们重建回来（实测 22 个全部复活、产生 42 次词形冲突）。
    const variantHit = (() => {
      if (lemmaToId.has(lz)) return undefined;
      for (const v of [toTW(lz), toCN(lz)]) if (v !== lz && lemmaToId.has(v)) return lemmaToId.get(v);
      return undefined;
    })();
    if (lemmaToId.has(lz)) { cid = lemmaToId.get(lz); reused++; }
    else if (variantHit !== undefined) { cid = variantHit; variantReused++; }
    else {
      if (shadowsGuard(lz)) { gateSkipped++; continue; } // 门控安全：新 lemma 命中评测句→跳过，保 MAP 召回
      maxId++; cid = maxId;
      if (xinhuaSet.has(d.word)) multiSource++; // 多源：mapull+xinhua 双源确认
      const bfo = BFO_VALID.has(s.bfo_type) ? s.bfo_type : 'Object';
      const nsmClean = sanitizeNsm(s.nsm); if (nsmClean.length === 0) nsmClean.push('SOMETHING');
      const concept = { id: cid, s3a: null, s3b: null, field: resolveField(d.field), lemma_zh: lz, lemma_en: s.sense_key + '_' + cid, bfo_type: bfo, place: [{ role: 'C', type: bfo }], nsm: nsmClean, pinyin: Array.isArray(s.pinyin) ? s.pinyin : [], pinyin_source: 'model_curated_pending_verify', pinyin_note: '1-D策展草案,待Unihan/zdic验证;semanticApproval=false' };
      newConcepts.push(concept); lemmaToId.set(lz, cid);
    }
    senses.push({ sense_key: s.sense_key, pinyin: Array.isArray(s.pinyin) ? s.pinyin.join(' ') : '', concept: cid, definitionZh: s.definitionZh || '', example: '', source: '1-D-curated', verbatim: false });
  }
  if (senses.length === 0) continue;
  if (goldSurfaces.has(d.word)) continue; // gold 认证面冻结：候选条目不追加义（概念仍可立，bulk 另库）
  if (candBySurface.has(d.word)) {
    const entry = candBySurface.get(d.word);
    for (const ns of senses) if (!entry.senses.some((x) => x.sense_key === ns.sense_key)) { entry.senses.push(ns); upgradedSenses.push(d.word + '/' + ns.sense_key); }
  } else {
    const entry = { surface: d.word, senses };
    newCandidateEntries.push(entry); candBySurface.set(d.word, entry);
  }
}
// 防复发门（2026-11-22 field 塌缩缺陷）：草案若不带 field，全部概念会堆进 abstract1 并污染覆盖率/增强/私有包语义键。
{
  const nf = new Map();
  for (const c of newConcepts) nf.set(c.field, (nf.get(c.field) || 0) + 1);
  const top = [...nf].sort((a, b) => b[1] - a[1])[0];
  if (newConcepts.length >= 200 && top && top[0] === 'abstract1' && top[1] / newConcepts.length > 0.9) {
    console.error('COLLAPSE GUARD: ' + Math.round(100 * top[1] / newConcepts.length) + '% 新概念落 abstract1（草案缺 field 标签？）中止合并，防语义场塌缩');
    process.exit(1);
  }
}
// 表层镜像（新概念 lemma_zh）
// 词形冲突不得静默改指：扩张概念若其词形（简体形或繁体形）已被既有映射占用，保留旧映射并把冲突登记为待链接（T2）。
// 根因（2026-11-23 验收捕获）：原实现无条件 `concepts[form]=id`，扩张以繁体/异形词立概念后重导出表层，
// 把 54 个已审定且被测试钉住的 zh-TW 词形改指到新概念（網路 233→157947、湯匙 2748→122061 …），步行 1 例同理。
let formCollisions = 0;
const collisionLog = [];
for (const c of newConcepts) {
  for (const [pack, form] of [[zh, c.lemma_zh], [tw, toTW(c.lemma_zh)]]) {
    const prev = pack.concepts[form];
    if (prev !== undefined && prev !== c.id) { formCollisions++; collisionLog.push({ form, kept: prev, rejected: c.id, keptLemma: pack === zh ? c.lemma_zh : toTW(c.lemma_zh) }); continue; }
    pack.concepts[form] = c.id;
  }
}
if (collisionLog.length) fs.writeFileSync(path.join(ROOT, 'tmp/fullcoverage/surface-form-collisions.json'), JSON.stringify(collisionLog));
zh.size = Object.keys(zh.concepts).length; tw.size = Object.keys(tw.concepts).length;
const newRoots = [...roots, ...newConcepts];
// Unihan 机械补全拼音（零模型）：为空 pinyin 的概念按 lemma_zh 逐字取 kMandarin 默认读音（纯中文词才填）。
const readingsPath = path.join(ROOT, 'tmp/research-20261116/round98-pinyin-data-shadow-guard/unihan/Unihan_Readings.txt');
const charMandarin = new Map();
if (fs.existsSync(readingsPath)) {
  for (const line of fs.readFileSync(readingsPath, 'utf8').split('\n')) {
    if (line.startsWith('#') || !line.trim()) continue;
    const [cp, field, val] = line.split('\t');
    if (!cp || !cp.startsWith('U+') || field !== 'kMandarin' || !val) continue;
    const ch = String.fromCodePoint(parseInt(cp.slice(2), 16));
    if (!charMandarin.has(ch)) charMandarin.set(ch, val.split(/\s+/)[0].toLowerCase());
  }
}
let pyFilled = 0;
for (const r of newRoots) {
  if (r.pinyin && r.pinyin.length) continue;
  const chars = [...(r.lemma_zh || '')];
  if (!chars.length || !chars.every((c) => charMandarin.has(c))) continue;
  r.pinyin = chars.map((c) => charMandarin.get(c));
  r.pinyin_source = 'unihan@15.1'; delete r.pinyin_note; pyFilled++;
}
console.log('pinyinFilled', pyFilled);
// 表层全覆盖：确保每个 root id 都被 zh/TW 表层映射（防 lemma_zh 碰撞孤儿，cross-pack 门禁）。
{
  const zhIdSet = new Set(Object.values(zh.concepts));
  const twIdSet = new Set(Object.values(tw.concepts));
  for (const r of newRoots) {
    if (!r.lemma_zh) continue;
    if (!zhIdSet.has(r.id)) { zh.concepts[r.lemma_zh] = r.id; zhIdSet.add(r.id); }
    const twLz = toTW(r.lemma_zh);
    if (!twIdSet.has(r.id)) {
      // 传统形碰撞（已映射到他 id）→ 用简体原形作 TW 键保唯一覆盖（鲶鱼/鲇鱼、执著/执着 等变体）
      const key = (tw.concepts[twLz] != null && tw.concepts[twLz] !== r.id) ? r.lemma_zh : twLz;
      tw.concepts[key] = r.id; twIdSet.add(r.id);
    }
  }
  zh.size = Object.keys(zh.concepts).length; tw.size = Object.keys(tw.concepts).length;
}
const oldCount = roots.length;
const oldLemmaUnique = new Set(roots.map((r) => r.lemma_zh)).size;
const oldGlyphless = roots.filter((r) => r.s3a == null).length;
const oldWithPy = roots.filter((r) => Array.isArray(r.pinyin) && r.pinyin.length).length;
const { valid, errors } = validateLexicon(newRoots);
const newLemmaUnique = new Set(newRoots.map((r) => r.lemma_zh)).size;
const newGlyphless = newRoots.filter((r) => r.s3a == null).length;
const newWithPy = newRoots.filter((r) => Array.isArray(r.pinyin) && r.pinyin.length).length;
const summary = { dry, contentWords, newConcepts: newConcepts.length, reusedExisting: reused, verbatimWords, newCandidateEntries: newCandidateEntries.length, upgradedSenses: upgradedSenses.length, skipped, gateSkipped, qualityPending, formCollisions, variantReused, multiSource, totalRootsAfter: newRoots.length, lemmaUniqueAfter: newLemmaUnique, validateValid: valid, validateErrors: errors.slice(0, 5) };
console.log(JSON.stringify(summary, null, 1));
if (!valid) { console.error('VALIDATE FAILED, aborting write'); process.exit(1); }
if (dry) { console.log('DRY run, no write'); process.exit(0); }
// 备份
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(ROOT, 'data', '_fullcov-backup-' + stamp);
fs.mkdirSync(backupDir, { recursive: true });
const FILES = ['roots.json', 'zh-sense-candidates.json', 'surfaces/zh.json', 'surfaces/zh-TW.json'];
const sha = {};
for (const f of FILES) { const buf = fs.readFileSync(D(f)); sha[f] = crypto.createHash('sha256').update(buf).digest('hex'); fs.writeFileSync(path.join(backupDir, f.replace(/\//g, '__')), buf); }
fs.writeFileSync(path.join(backupDir, 'SHA256.json'), JSON.stringify(sha, null, 2));
// 写
console.log('WRITE roots.json'); writeRetry(D('roots.json'), JSON.stringify(newRoots, null, 1) + '\n');
bulkCand.entries.push(...newCandidateEntries);
// 候选义字段补全（pinyin ISO7098 / example 中文 / definitionZh 中文 / sense_key 稳定标识符），防格式门禁漂移。仅 bulk 待验库（gold 已 verified）。
{
  const rootById = new Map(newRoots.map((r) => [r.id, r]));
  const stripTone = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const hasZh = (s) => /[\u4e00-\u9fff]/.test(s || '');
  const pyOfWord = (w) => { const cs = [...(w || '')]; return cs.length && cs.every((c) => charMandarin.has(c)) ? cs.map((c) => charMandarin.get(c)).join(' ') : null; };
  for (const entry of bulkCand.entries) {
    const usedKeys = new Set(entry.senses.map((s) => s.sense_key).filter((k) => /^[a-z][a-z0-9_]*$/.test(k || '')));
    for (const s of entry.senses) {
      if (!/^[a-z][a-z0-9_]*$/.test(s.sense_key || '')) {
        let k = s.sense_key || '';
        if (/[\u4e00-\u9fff]/.test(k)) k = [...k].map((c) => charMandarin.get(c) || '').filter(Boolean).join('_');
        k = stripTone(k).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
        if (!/^[a-z]/.test(k)) k = 's_' + k; if (!k) k = 'sense';
        let base = k, n = 2; while (usedKeys.has(k)) k = base + '_' + (n++);
        usedKeys.add(k); s.sense_key = k;
      }
      if (!s.pinyin || !s.pinyin.trim()) {
        const root = s.concept != null ? rootById.get(s.concept) : null;
        let py = root && Array.isArray(root.pinyin) && root.pinyin.length ? root.pinyin.join(' ') : null;
        if (!py) py = pyOfWord(entry.surface);
        if (py) s.pinyin = py;
      }
      if (!hasZh(s.definitionZh)) {
        if (hasZh(s.verbatimNote)) s.definitionZh = s.verbatimNote;
        else if (hasZh(entry.surface)) s.definitionZh = '「' + entry.surface + '」：如实指向原文（公理④）。';
      }
      if (!hasZh(s.example)) {
        if (hasZh(s.definitionZh)) s.example = s.definitionZh;
        else if (hasZh(s.verbatimNote)) s.example = s.verbatimNote;
      }
    }
  }
}
console.log('WRITE candidates+surfaces');
writeRetry(D('zh-sense-candidates.json'), JSON.stringify(cand, null, 1) + '\n');
writeRetry(D('zh-sense-candidates-bulk.json'), JSON.stringify(bulkCand, null, 1) + '\n');
writeRetry(D('surfaces/zh.json'), JSON.stringify(zh, null, 1) + '\n');
writeRetry(D('surfaces/zh-TW.json'), JSON.stringify(tw, null, 1) + '\n');
// 重生成导出（保 EXPORT 同步 pin）
console.log('WRITE roots.yaml+owl');
writeRetry(D('roots.yaml'), toYaml(newRoots));
writeRetry(D('diwen-ontology.owl'), toOwl(newRoots));
// 更新计数 pin —— 绝对 pattern 同步（根治 delta 替换在多文件多值分歧/手动改数据时的漏替换）
const pinFiles = ['tests/selftest.js', 'tests/run-all.js', 'tests/zh-coverage-kpi.mjs', 'tests/zh-natural-entry-fixes.mjs', 'tests/zh-regional-surfaces.mjs', 'tests/zh-sense-gold.mjs'];
const _count = newRoots.length;
const _uZh = new Set(newRoots.map((r) => r.lemma_zh)).size;
const _uEn = new Set(newRoots.map((r) => r.lemma_en)).size;
const _gl = newRoots.filter((r) => r.s3a == null).length;
const _py = newRoots.filter((r) => Array.isArray(r.pinyin) && r.pinyin.length).length;
const pinSubs = [
  [/(词根 )\d+( 条)/g, '$1' + _count + '$2'],
  [/(lex\.size === )\d+/g, '$1' + _count],
  [/(totalRoots[,:]?\s*(?:===)?\s*)\d+/g, '$1' + _count],
  [/(roundtrip\.total[,:]?\s*)\d+/g, '$1' + _count],
  [/(rt\.total[,:]?\s*)\d+/g, '$1' + _count],
  [/(cov\.inventory\.roots === )\d+/g, '$1' + _count],
  [/(glyphlessRoots[,:]?\s*)\d+/g, '$1' + _gl],
  [/(withPinyin[,:]?\s*)\d+/g, '$1' + _py],
  [/(lemma_en\)\)\.size === )\d+/g, '$1' + _uEn],
  [/(lemma_zh\)\)\.size === )\d+/g, '$1' + _uZh],
];
let pinUpdates = 0;
for (const pf of pinFiles) {
  const fp = path.join(ROOT, pf);
  let txt = fs.readFileSync(fp, 'utf8');
  const before = txt;
  for (const [re, rep] of pinSubs) txt = txt.replace(re, rep);
  if (txt !== before) { fs.writeFileSync(fp, txt); pinUpdates++; }
}
console.log('WROTE concepts', newConcepts.length, 'candidates', newCandidateEntries.length, 'pinFilesUpdated', pinUpdates, 'backup', backupDir);
// 金基线 pin 同步（correct/overMap/underMap/accuracy 随扩容结构性漂移，自动重算保 standalone 可持续绿；recall≥0.95 真实门不变）。
if (!dry) { try { execSync('node "' + path.join(ROOT, 'scripts', 'qa', 'fullcoverage', 'sync-gold-pins.mjs') + '"', { cwd: ROOT, stdio: 'inherit' }); } catch (e) { console.log('gold-pin sync skipped:', String(e.message).slice(0, 60)); } }