// 义项库扩充合并工具（决策⑭，机械）。主线串行调用：把策展 patch 合入候选索引+歧义句集，
// 全量结构校验通过后落盘，并再生独立 gold 草案。不做语义批准（semanticApproval=false）。
//
// patch 结构：{ entries:[{surface,senses:[...]}], sentences:[{surface,sense_key,sentence,start,end,concept,verbatim}] }
// 纪律：新 surface 不得与现有重复；合并后候选/句集须各自通过结构合同；每义项≥2句、覆盖全部义项。
import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';
import { validateSenseCandidates } from './validate-zh-sense-candidates.mjs';
import { buildSenseGoldDraft, baselinePredictions } from './build-sense-gold.mjs';
import { scoreSenseLevel, bootstrapCI } from '../../src/mapping/sense-gold.js';

const here = (f) => new URL(f, import.meta.url);
const CJK = /[㐀-鿿]/u;

/** 歧义句集结构合同（与 tests/zh-sense-sentences-data.mjs 同口径） */
export function validateSenseSentences(data, candidates) {
  const errors = [];
  if (!data || data.format !== 'diwen-zh-sense-sentences/1') errors.push('format错误');
  if (data.sourceLanguage !== 'zh') errors.push('sourceLanguage必须zh');
  if (data.independentGold !== false) errors.push('不得声明独立gold');
  if (data.semanticApproval !== false) errors.push('semanticApproval必须false');
  if (!Array.isArray(data.sentences)) { errors.push('sentences必须数组'); return { valid: false, errors }; }
  const gold = new Map();
  for (const e of candidates.entries) for (const s of e.senses || []) gold.set(e.surface + '|' + s.sense_key, s);
  const counts = new Map();
  const seen = new Set();
  for (const s of data.sentences) {
    const key = s.surface + '|' + s.sense_key;
    const g = gold.get(key);
    if (!g) { errors.push('句集义项不在候选索引: ' + key); continue; }
    if (!CJK.test(s.sentence)) errors.push('句子须含中文: ' + key);
    if (s.sentence.split(s.surface).length - 1 !== 1) errors.push('surface须恰好出现一次: ' + key + ' @ ' + s.sentence);
    // 与 sense-gold.js spanOk 同口径：整数且 0≤start<end≤句长，杜绝 slice 截断浮点造成的合同缺口。
    if (!Number.isInteger(s.start) || !Number.isInteger(s.end) || s.start < 0 || s.end <= s.start || s.end > s.sentence.length) errors.push('span须为整数且位于句内: ' + key);
    if (s.sentence.slice(s.start, s.end) !== s.surface) errors.push('start/end须定位surface: ' + key);
    if (s.end - s.start !== s.surface.length) errors.push('span长度不符: ' + key);
    if (s.concept !== g.concept) errors.push('gold concept须与候选一致: ' + key);
    if (s.verbatim !== g.verbatim) errors.push('gold verbatim须与候选一致: ' + key);
    const dedup = key + '|' + s.sentence;
    if (seen.has(dedup)) errors.push('句集重复: ' + dedup);
    seen.add(dedup);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const [key] of gold) if ((counts.get(key) || 0) < 2) errors.push('每义项须≥2句: ' + key + ' 实际 ' + (counts.get(key) || 0));
  if (counts.size !== gold.size) errors.push('须覆盖候选索引全部义项: ' + counts.size + '/' + gold.size);
  return { valid: errors.length === 0, errors };
}

/** 合并 patch（纯函数，不落盘）。返回合并结果与校验。 */
export function mergeSenseLibrary(patch, opts = {}) {
  const lex = opts.lex || loadLexicon();
  const rootIds = new Set(lex.roots.map((r) => r.id));
  const candidates = opts.candidates || JSON.parse(fs.readFileSync(here('../../data/zh-sense-candidates.json'), 'utf8'));
  const sentences = opts.sentences || JSON.parse(fs.readFileSync(here('../../data/zh-sense-ambiguous-sentences.json'), 'utf8'));
  const existing = new Set(candidates.entries.map((e) => e.surface));
  const errors = [];
  for (const e of patch.entries || []) {
    if (existing.has(e.surface)) errors.push('surface已存在，扩充不得覆盖现有: ' + e.surface);
  }
  const mergedCand = { ...candidates, entries: [...candidates.entries, ...(patch.entries || [])] };
  const mergedSent = { ...sentences, sentences: [...sentences.sentences, ...(patch.sentences || [])] };
  const candV = validateSenseCandidates(mergedCand, { rootIds });
  const sentV = validateSenseSentences(mergedSent, mergedCand);
  const counts = {
    surfaces: mergedCand.entries.length,
    senses: mergedCand.entries.reduce((s, e) => s + (e.senses || []).length, 0),
    sentences: mergedSent.sentences.length,
  };
  return { mergedCand, mergedSent, counts, valid: errors.length === 0 && candV.valid && sentV.valid, errors: [...errors, ...candV.errors, ...sentV.errors] };
}

function backup(file, dir) {
  const buf = fs.readFileSync(file);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const name = file.pathname.split('/').pop();
  fs.writeFileSync(new URL(name, dir), buf);
  return { file: name, sha256: sha };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const patchPath = process.argv[2];
  if (!patchPath) { console.error('用法: node expand-sense-library.mjs <patch.json>'); process.exit(1); }
  const patch = JSON.parse(fs.readFileSync(patchPath, 'utf8'));
  const lex = loadLexicon();
  const result = mergeSenseLibrary(patch, { lex });
  if (!result.valid) { console.error('合并校验失败：', result.errors); process.exit(1); }

  // 先在内存中基于合并结果再生并校验 gold；任何失败都在备份/落盘前退出，
  // 杜绝「cand/sent 已写新、gold 仍旧」的不一致盘状态（第112轮审查缺陷①）。
  const { gold, validation } = buildSenseGoldDraft({ lex, sentences: result.mergedSent, candidates: result.mergedCand });
  if (!validation.valid) { console.error('再生 gold 校验失败：', validation.errors); process.exit(1); }

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = here('../../tmp/research-20261117/round111-sense-expand/backup/' + ts + '/');
  fs.mkdirSync(backupDir, { recursive: true });
  const candFile = here('../../data/zh-sense-candidates.json');
  const sentFile = here('../../data/zh-sense-ambiguous-sentences.json');
  const goldFile = here('../../data/zh-sense-gold-draft.json');
  const receipts = [backup(candFile, backupDir), backup(sentFile, backupDir), backup(goldFile, backupDir)];
  fs.writeFileSync(new URL('backup-manifest.json', backupDir), JSON.stringify({ ts, receipts, rollback: '用本目录同名文件覆盖 data/ 对应文件即可回滚' }, null, 2) + '\n');

  fs.writeFileSync(candFile, JSON.stringify(result.mergedCand, null, 2) + '\n', 'utf8');
  fs.writeFileSync(sentFile, JSON.stringify(result.mergedSent, null, 2) + '\n', 'utf8');
  fs.writeFileSync(goldFile, JSON.stringify(gold, null, 2) + '\n', 'utf8');
  const preds = baselinePredictions(gold, lex);
  const score = scoreSenseLevel(gold, preds);
  const ci = bootstrapCI(score.rows.map((r) => (r.ok ? 1 : 0)), { nResamples: 2000, seed: 1 });
  const report = { counts: result.counts, validation, score, bootstrapCI: ci, backup: receipts };
  fs.writeFileSync(here('../../tmp/research-20261117/round111-sense-expand/merge-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ counts: result.counts, accuracy: score.accuracy, correct: score.correct, total: score.total, overMapVerbatim: score.overMapVerbatim, underMapMissed: score.underMapMissed, ci: [ci.lo, ci.hi], semanticApproval: false }, null, 2));
}