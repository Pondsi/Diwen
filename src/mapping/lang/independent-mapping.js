// 语言独立映射骨架（docs/LANGUAGE-INDEPENDENT-MAPPING.md 硬规则①②③④⑤）。
//
// 核心 invariant（结构上可验证，不靠约定）：
//   I1 任何 active 语言的映射路径不得读取 lemma_en 作语义裁判；
//   I2 不得复用其他语言的ID：非 zh 语言只产出 lang-local 字符串ID（"<lang>:<seq>"），
//      数字基础ID空间归 zh（BASE_ID_SPACE_OWNER），历史27表层包的共享ID一律丢弃；
//   I3 无枢轴中介：资产格式禁止 pivot/translation/lemma_en 等字段，形态层里的英语不规则表
//      对非 en 语言由 englishIrregularHit 护栏拦截；
//   I4 跨语言合并后置且默认锁死：全27语言独立映射完成前 proposeCrossLanguageMerge 抛错，
//      无证据时结论是「不合并/待审」。
//
// zh 路径委托现有 mapChinese（生产零回归）；其他语言默认暂停，须 enable-switch 显式启用。
// 本文件只 draft 框架，不做任何实际语言映射数据。

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../../data-dir.js';
import { matchSurfaces, loadSurfacePack, surfacePath, SURFACE_FORMAT, MORPH_IRREGULAR } from '../../lexicon/surfaces.js';
import { mapChinese } from '../../mapping/pipeline.js';
import {
  LANG_CODES, BASE_ID_SPACE_OWNER, getLangConfig, morphologyOptions, langIdPrefix, isRegisteredLang,
} from './lang-registry.js';
import { assertLanguageActive } from './enable-switch.js';

export const LANG_DATA_SUBDIR = 'lang';
export const LANG_CONCEPTS_FORMAT = 'diwen-lang-concepts/1';
export const LANG_CANDIDATES_FORMAT = 'diwen-lang-sense-candidates/1';
export const LANG_GOLD_FORMAT = 'diwen-lang-sense-gold/1';

// 独立资产里的禁止字段：出现即整份拒绝（不静默忽略，防半迁移）。
const FORBIDDEN_KEYS = new Set([
  'lemma_en', 'lemmaEn', 'englishLemma', 'en', 'english', 'goldLemmas',
  'pivot', 'pivotLang', 'pivotLanguage', 'anchorLang', 'referenceLang',
  'viaEnglish', 'translation', 'translatedFrom', 'sharedConceptId', 'sharedId',
]);
// sense_key 只是不透明技术标识（拉丁字母不赋予英文语义权威），真值须追溯到本语言定义。
const SENSE_KEY = /^[a-z0-9_]+$/;
const isContentChar = (ch) => /[\p{L}\p{N}]/u.test(ch);

/** 独立资产目录：opts.dir > DIWEN_LANG_DIR > data/lang/<lang>/。主线可改存私有目录。 */
export function langDataDir(lang, opts = {}) {
  getLangConfig(lang);
  const base = opts.dir || process.env.DIWEN_LANG_DIR || join(dataDir(), LANG_DATA_SUBDIR);
  return join(base, lang);
}

export function makeLocalId(lang, seq) {
  if (!Number.isInteger(seq) || seq < 0) throw new RangeError('lang-local 序号须为非负整数: ' + seq);
  return langIdPrefix(lang) + seq;
}

/** lang-local ID 判定：必须是 "<本语言>:<数字>"。数字（基础ID）与其他语言前缀一律非法。 */
export function isLangLocalId(id, lang) {
  if (typeof id !== 'string') return false;
  const prefix = langIdPrefix(lang);
  if (!id.startsWith(prefix)) return false;
  const rest = id.slice(prefix.length);
  return rest.length > 0 && /^\d+$/.test(rest);
}

function assertNoPivotFields(value, lang, path = '$') {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoPivotFields(v, lang, path + '[' + i + ']'));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(k)) throw new Error(`${lang} 独立资产含禁止字段（枢轴/英文裁判）: ${path}.${k}`);
    if (k === 'anchor' && v !== 'self') throw new Error(`${lang} 独立资产 anchor 须为 self: ${path}.anchor=${v}`);
    if (k === 'sourceLanguage' && v !== lang) throw new Error(`${lang} 独立资产 sourceLanguage 须为本语言: ${path}.sourceLanguage=${v}`);
    assertNoPivotFields(v, lang, path + '.' + k);
  }
}

function readAsset(lang, opts, kind, file) {
  const inline = opts[kind];
  if (inline !== undefined && inline !== null) return { raw: inline, path: null };
  const path = join(langDataDir(lang, opts), file);
  if (!existsSync(path)) {
    throw new Error(`语言 ${lang} 缺独立${kind}（${path}）；不得回退共享ID表层包或英文中介`);
  }
  return { raw: JSON.parse(readFileSync(path, 'utf8')), path };
}

function assertHeader(raw, lang, format, kind, path) {
  if (!raw || typeof raw !== 'object') throw new Error(`${lang} ${kind} 须为对象${path ? '（' + path + '）' : ''}`);
  if (raw.format !== format) throw new Error(`${lang} ${kind} format 须为 ${format}（实为 ${raw.format}）`);
  if (raw.sourceLanguage !== lang) throw new Error(`${lang} ${kind} sourceLanguage 须为 ${lang}`);
  if (raw.anchor !== 'self') throw new Error(`${lang} ${kind} anchor 须为 self（禁枢轴）`);
  assertNoPivotFields(raw, lang);
  if (!Array.isArray(raw.entries) || raw.entries.length === 0) throw new Error(`${lang} ${kind} entries 须为非空数组`);
}

/**
 * 本语言独立概念（义项）表：localId + 本语言词形 + 本语言定义 + 来源 + 用例/反例。
 * 这是该语言自己的ID空间，与基础数字ID、其他语言ID无任何共享。
 */
export function loadLangConcepts(lang, opts = {}) {
  getLangConfig(lang);
  const { raw, path } = readAsset(lang, opts, 'concepts', 'concepts.json');
  assertHeader(raw, lang, LANG_CONCEPTS_FORMAT, '概念表', path);
  if (raw.independent !== true) throw new Error(`${lang} 概念表 independent 须为 true`);
  const byLocalId = new Map();
  const bySurface = new Map();
  raw.entries.forEach((e, i) => {
    const p = `entries[${i}]`;
    if (!e || typeof e !== 'object') throw new Error(`${lang} 概念表 ${p} 须为对象`);
    if (!isLangLocalId(e.localId, lang)) throw new Error(`${lang} 概念表 ${p}.localId 须为 ${lang}:<数字>（禁数字基础ID/他语言前缀）: ${e.localId}`);
    if (byLocalId.has(e.localId)) throw new Error(`${lang} 概念表 localId 重复: ${e.localId}`);
    if (typeof e.surface !== 'string' || !e.surface) throw new Error(`${lang} 概念表 ${p}.surface 须为非空本语言词形`);
    if (typeof e.definition !== 'string' || !e.definition) throw new Error(`${lang} 概念表 ${p}.definition 须为本语言释义（不得用英文释义裁定）`);
    if (typeof e.source !== 'string' || !e.source) throw new Error(`${lang} 概念表 ${p}.source 缺失（须可追溯本语言证据）`);
    if (e.forms !== undefined && (!Array.isArray(e.forms) || e.forms.some((f) => typeof f !== 'string' || !f))) {
      throw new Error(`${lang} 概念表 ${p}.forms 须为非空字符串数组`);
    }
    byLocalId.set(e.localId, e);
    for (const sf of [e.surface, ...(e.forms || [])]) {
      if (!bySurface.has(sf)) bySurface.set(sf, []);
      bySurface.get(sf).push(e.localId);
    }
  });
  return {
    format: raw.format, lang, anchor: 'self', idSpace: 'lang-local', entries: raw.entries,
    byLocalId, bySurface, semanticApproval: raw.semanticApproval === true, path,
  };
}

/** 本语言候选义项表（surface → senses[]）：选义值域，禁止发明概念、禁止英文 gold。 */
export function loadLangCandidates(lang, opts = {}) {
  getLangConfig(lang);
  const { raw, path } = readAsset(lang, opts, 'candidates', 'sense-candidates.json');
  assertHeader(raw, lang, LANG_CANDIDATES_FORMAT, '候选表', path);
  const bySurface = new Map();
  raw.entries.forEach((e, i) => {
    const p = `entries[${i}]`;
    if (!e || typeof e.surface !== 'string' || !e.surface) throw new Error(`${lang} 候选表 ${p}.surface 须为非空字符串`);
    if (!Array.isArray(e.senses) || e.senses.length === 0) throw new Error(`${lang} 候选表 ${p}.senses 须为非空数组`);
    if (bySurface.has(e.surface)) throw new Error(`${lang} 候选表 surface 重复: ${e.surface}`);
    const keys = new Set();
    e.senses.forEach((s, j) => {
      const q = `${p}.senses[${j}]`;
      if (!s || typeof s.sense_key !== 'string' || !SENSE_KEY.test(s.sense_key)) throw new Error(`${lang} 候选表 ${q}.sense_key 非法`);
      if (keys.has(s.sense_key)) throw new Error(`${lang} 候选表 ${q}.sense_key 重复: ${s.sense_key}`);
      keys.add(s.sense_key);
      const verbatim = s.verbatim === true || s.concept === null;
      if (verbatim) {
        if (s.concept !== null && s.concept !== undefined) throw new Error(`${lang} 候选表 ${q} verbatim 时 concept 须为 null`);
      } else {
        if (!isLangLocalId(s.concept, lang)) throw new Error(`${lang} 候选表 ${q}.concept 须为 ${lang}:<数字> 或 null（禁基础ID/他语言ID）: ${s.concept}`);
        if (typeof s.definition !== 'string' || !s.definition) throw new Error(`${lang} 候选表 ${q}.definition 须为本语言释义`);
        if (typeof s.source !== 'string' || !s.source) throw new Error(`${lang} 候选表 ${q}.source 缺失`);
      }
    });
    bySurface.set(e.surface, e.senses);
  });
  return {
    format: raw.format, lang, anchor: 'self', entries: raw.entries, bySurface,
    semanticApproval: raw.semanticApproval === true, path,
  };
}

/** 本语言独立义项级 gold：真值＝conceptId(lang-local) + sense_key + verbatim，不是英文 lemma 查表。 */
export function loadLangGold(lang, opts = {}) {
  getLangConfig(lang);
  const { raw, path } = readAsset(lang, opts, 'gold', 'sense-gold.json');
  assertHeader(raw, lang, LANG_GOLD_FORMAT, 'gold', path);
  if (raw.independentGold !== true) throw new Error(`${lang} gold independentGold 须为 true（义项级本语言 gold，非英文 lemma）`);
  if (typeof raw.semanticApproval !== 'boolean') throw new Error(`${lang} gold semanticApproval 须为布尔（草案 false，待人工批准）`);
  const ids = new Set();
  raw.entries.forEach((e, i) => {
    const p = `entries[${i}]`;
    if (!e || typeof e !== 'object') throw new Error(`${lang} gold ${p} 须为对象`);
    if (typeof e.id !== 'string' || !e.id) throw new Error(`${lang} gold ${p}.id 须为非空字符串`);
    if (ids.has(e.id)) throw new Error(`${lang} gold ${p}.id 重复: ${e.id}`);
    ids.add(e.id);
    if (typeof e.text !== 'string' || !e.text) throw new Error(`${lang} gold ${p}.text 须为非空字符串`);
    if (typeof e.surface !== 'string' || !e.surface) throw new Error(`${lang} gold ${p}.surface 须为非空字符串`);
    const sp = e.span;
    if (!Array.isArray(sp) || sp.length !== 2 || !Number.isInteger(sp[0]) || !Number.isInteger(sp[1]) ||
        sp[0] < 0 || sp[1] <= sp[0] || sp[1] > e.text.length || e.text.slice(sp[0], sp[1]) !== e.surface) {
      throw new Error(`${lang} gold ${p}.span/surface 不互验`);
    }
    if (typeof e.sense_key !== 'string' || !SENSE_KEY.test(e.sense_key)) throw new Error(`${lang} gold ${p}.sense_key 非法`);
    if (typeof e.verbatim !== 'boolean') throw new Error(`${lang} gold ${p}.verbatim 须为布尔`);
    if (e.verbatim) {
      if (e.conceptId !== null) throw new Error(`${lang} gold ${p} verbatim 时 conceptId 须为 null`);
    } else if (!isLangLocalId(e.conceptId, lang)) {
      throw new Error(`${lang} gold ${p}.conceptId 须为 ${lang}:<数字>（禁英文 lemma/基础ID）: ${e.conceptId}`);
    }
  });
  return {
    format: raw.format, lang, anchor: 'self', entries: raw.entries, independentGold: true,
    semanticApproval: raw.semanticApproval, path,
  };
}

/**
 * 历史27语言表层包＝**morphology-only 资产**（硬规则⑥：不机械删除）。
 * 只取键（本语言词形）与脚本元数据用于形态/覆盖诊断；concepts 的**值一律丢弃**——
 * 它们是旧枢轴共享ID（水/water/水皆→965），不得进入任何映射结果或ID空间。
 */
export function legacySurfaceForms(lang, opts = {}) {
  getLangConfig(lang);
  const dir = opts.surfaceDir;
  const pack = loadSurfacePack(lang, dir);
  const forms = Object.keys(pack.concepts);
  return {
    lang, script: pack.script, size: forms.length, forms,
    asset: 'morphology-only', idSpaceDiscarded: true, sharedIdsReturned: 0,
    path: surfacePath(lang, dir),
  };
}

/** 英语不规则表护栏：MORPH_IRREGULAR 是 en 自身的形态证据，非 en 语言不得借它做「本语言词→英语词元」中介。 */
export function englishIrregularHit(token, stem) {
  if (typeof token !== 'string' || typeof stem !== 'string') return false;
  const low = token.toLowerCase();
  return Object.prototype.hasOwnProperty.call(MORPH_IRREGULAR, low) && MORPH_IRREGULAR[low] === stem;
}

/**
 * 由独立概念表构造 matchSurfaces 用的**合成表层包**：值全是 lang-local 字符串ID。
 * 同形多义时按表序首义占位（确定性），歧义交选义层裁决；历史包不参与，故基础ID结构上无法泄漏。
 */
export function buildLangPack(lang, concepts, script) {
  const map = {};
  const surfaceIds = new Map();
  for (const e of concepts.entries) {
    for (const sf of [e.surface, ...(e.forms || [])]) {
      if (!surfaceIds.has(sf)) surfaceIds.set(sf, []);
      surfaceIds.get(sf).push(e.localId);
      if (!Object.prototype.hasOwnProperty.call(map, sf)) map[sf] = e.localId;
    }
  }
  const ambiguous = [...surfaceIds.entries()].filter(([, ids]) => new Set(ids).size > 1).map(([sf, ids]) => ({ surface: sf, localIds: [...new Set(ids)] }));
  return {
    pack: { format: SURFACE_FORMAT, lang, script, size: Object.keys(map).length, concepts: map, idSpace: 'lang-local', provenance: 'independent' },
    surfaceIds, ambiguous,
  };
}

function defaultResolveSense(ctx) {
  const senses = ctx.senses;
  if (!senses || senses.length === 0) return { localId: ctx.mechanicalId, senseKey: null, verbatim: false, basis: 'mechanical-only' };
  const s = senses[0]; // MFS 基线：本语言候选表序首义（确定性、零模型、零英文）
  return { localId: s.concept, senseKey: s.sense_key, verbatim: s.concept === null || s.verbatim === true, basis: 'mfs-table-order' };
}

/** 选义值域校验（lang-local 字符串版；fill-contract.validateCandidateChoice 只认数字基础ID，不能直接用）。 */
export function validateLangSenseChoice(ctx, choice, concepts) {
  const errors = [];
  if (!choice || typeof choice !== 'object') return { ok: false, errors: ['选义结果须为对象'] };
  const senses = ctx.senses || [];
  if (choice.verbatim === true || choice.localId === null) {
    if (senses.length && !senses.some((s) => s.concept === null)) errors.push('候选集无 verbatim 通道，不得选 null');
    return { ok: errors.length === 0, errors };
  }
  if (!isLangLocalId(choice.localId, ctx.lang)) errors.push('所选ID须为本语言 lang-local: ' + choice.localId);
  else if (!concepts.byLocalId.has(choice.localId)) errors.push('所选ID不在本语言独立概念表: ' + choice.localId);
  if (senses.length && !senses.some((s) => s.concept === choice.localId)) errors.push('所选ID不在候选集内（禁止发明/就近吞并）: ' + choice.localId);
  return { ok: errors.length === 0, errors };
}

// zh 委托白名单：只透传 mapChinese 认识的 opts，框架自有键（dir/concepts/gold/resolveSense）不下渗。
const ZH_OPT_KEYS = ['model', 'transport', 'providers', 'lex', 'candidates', 'minRoots', 'minCoverage',
  'segmentZh', 'votes', 'enhance', 'decisionModel', 'threshold', 'perDomain', 'maxRetries', 'maxInvalidRate'];

async function mapChineseDelegate(text, opts) {
  const zhOpts = { lang: 'zh' };
  for (const k of ZH_OPT_KEYS) if (opts[k] !== undefined) zhOpts[k] = opts[k];
  const r = await mapChinese(text, zhOpts);
  const out = { lang: 'zh', anchor: 'self', idSpace: 'base-zh', delegate: 'mapChinese', ...r };
  assertMappingInvariant(out, 'zh');
  out.invariant = invariantFlags('zh');
  return out;
}

function invariantFlags(lang) {
  return {
    noEnglishJudge: true,
    noCrossLanguageIdReuse: true,
    baseIdSpaceTouched: lang === BASE_ID_SPACE_OWNER,
    pivotFree: true,
    idSpace: lang === BASE_ID_SPACE_OWNER ? 'base-zh' : 'lang-local',
  };
}

/**
 * 独立映射入口：本语言文本 → 本语言义项 → 本语言独立ID空间。
 * 不经英文、不经任何其他语言；未启用语言抛「语言暂停，需显式启用」。
 * @param {string} text 本语言原文
 * @param {string} lang 注册语言码
 * @param {object} opts {dir, concepts, candidates, gold（inline 资产，测试/主线可注入）,
 *   resolveSense(ctx)→{localId,senseKey,verbatim}, morph, semitic, particles, particleDir,
 *   minRoots, minCoverage；zh 另透传 mapChinese 的 model/transport/... }
 */
export async function mapLanguage(text, lang, opts = {}) {
  if (typeof text !== 'string' || text.length === 0) throw new RangeError('text 须为非空字符串');
  const cfg = getLangConfig(lang);
  if (cfg.anchor !== 'self') throw new Error(`语言 ${lang} 非 self 锚点，拒绝映射（禁枢轴）`);
  assertLanguageActive(lang);
  if (lang === BASE_ID_SPACE_OWNER) return mapChineseDelegate(text, opts);

  const concepts = loadLangConcepts(lang, opts);
  const candidates = loadLangCandidates(lang, opts);
  const morph = morphologyOptions(lang);
  const { pack, surfaceIds, ambiguous } = buildLangPack(lang, concepts, cfg.script);
  const useMorph = opts.morph !== undefined ? opts.morph === true : morph.morph;
  const useSemitic = opts.semitic === true && morph.semiticAllowed;
  const m = matchSurfaces(text, lang, {
    pack, morph: useMorph, semitic: useSemitic, particles: opts.particles,
    particleDir: opts.particleDir, segmentZh: false,
  });

  const resolved = [];
  const blocked = [];
  const verbatim = [];
  const invalidChoices = [];
  for (const sp of m.spans) {
    const surface = text.slice(sp.start, sp.end);
    // I3：非 en 语言若命中英语不规则表派生的词干，拒绝该命中（宁可 verbatim，不做英文中介）。
    if (lang !== 'en' && sp.stem !== undefined && englishIrregularHit(surface, sp.stem)) {
      blocked.push({ start: sp.start, end: sp.end, surface, stem: sp.stem, reason: 'english-irregular-mediated' });
      continue;
    }
    const senses = candidates.bySurface.get(surface) || candidates.bySurface.get(sp.surface) || [];
    const ctx = { lang, surface, text, span: [sp.start, sp.end], senses, mechanicalId: sp.id, matchedForm: sp.surface };
    let choice;
    try { choice = opts.resolveSense ? opts.resolveSense(ctx) : defaultResolveSense(ctx); }
    catch (err) { choice = defaultResolveSense(ctx); invalidChoices.push({ surface, error: String(err && err.message || err) }); }
    const v = validateLangSenseChoice(ctx, choice, concepts);
    if (!v.ok) { invalidChoices.push({ surface, errors: v.errors }); choice = defaultResolveSense(ctx); }
    const via = {};
    if (sp.viaStem) via.stem = sp.stem;
    if (sp.viaPrefix) via.prefix = true;
    if (sp.viaAlias) via.alias = true;
    if (sp.viaClitic) via.clitic = sp.viaClitic;
    if (sp.viaSemitic) via.semitic = sp.viaSemitic;
    if (choice.verbatim === true || choice.localId === null) {
      verbatim.push({ start: sp.start, end: sp.end, surface, senseKey: choice.senseKey ?? null, detail: 'sense-verbatim' });
      continue;
    }
    resolved.push({
      start: sp.start, end: sp.end, surface, matchedForm: sp.surface,
      localId: choice.localId, senseKey: choice.senseKey ?? null, basis: choice.basis || 'custom',
      senseCandidates: [...new Set(senses.map((s) => s.concept))], via,
    });
  }

  // 公理④：无概念/被护栏拒绝/选义 verbatim 的内容如实保留原文，不就近吞并。
  const covered = new Uint8Array(text.length);
  for (const s of resolved) for (let i = s.start; i < s.end; i += 1) covered[i] = 1;
  for (const p of m.particleSpans) for (let i = p.start; i < p.end; i += 1) covered[i] = 1;
  const special = new Map();
  for (const b of blocked) special.set(b.start, { end: b.end, detail: 'english-irregular-blocked' });
  for (const v of verbatim) special.set(v.start, { end: v.end, detail: v.detail });
  const glyphSet = new Set(m.charSpans.map((c) => c.surface));
  const uncovered = [];
  let start = -1;
  for (let i = 0; i <= text.length; i += 1) {
    const uncov = i < text.length && isContentChar(text[i]) && !covered[i];
    if (uncov && start === -1) start = i;
    if (!uncov && start !== -1) {
      const surface = text.slice(start, i);
      const sp = special.get(start);
      const detail = sp && sp.end === i ? sp.detail
        : ([...surface].every((ch) => glyphSet.has(ch)) ? 'known-glyph-no-entry' : 'no-lang-entry');
      uncovered.push({ start, end: i, surface, reason: 'no-concept', detail });
      start = -1;
    }
  }

  const ids = [];
  const seen = new Set();
  for (const s of resolved) if (!seen.has(s.localId)) { seen.add(s.localId); ids.push(s.localId); }
  const contentChars = [...text].filter(isContentChar).length;
  const matchedChars = resolved.reduce((n, s) => n + (s.end - s.start), 0);
  const coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
  const minRoots = opts.minRoots ?? 1;
  const minCoverage = opts.minCoverage ?? 0.4;
  const status = ids.length === 0 ? 'REJECT'
    : (ids.length >= minRoots && coverage >= minCoverage) ? 'STRUCTURED' : 'FALLBACK_TEXT';

  const out = {
    lang, anchor: 'self', idSpace: 'lang-local', status, ids, spans: resolved, uncovered,
    coverage, contentChars, matchedChars,
    particles: m.particleSpans,
    morphology: {
      layer: morph.layer, script: cfg.script, morph: useMorph, semitic: useSemitic,
      understoodCoverage: m.understoodCoverage, glyphCoverage: m.glyphCoverage,
      ambiguousSurfaces: ambiguous.length, blockedEnglishIrregular: blocked,
    },
    senseSelection: { basis: opts.resolveSense ? 'custom' : 'mfs-table-order', invalidChoices, semanticApproval: false },
    provenance: {
      concepts: concepts.path || 'inline', candidates: candidates.path || 'inline', gold: null,
      legacySurfacePack: 'morphology-only（未用于身份）', surfaceIdCount: surfaceIds.size,
    },
    semanticApproval: false,
  };
  assertMappingInvariant(out, lang);
  out.invariant = invariantFlags(lang);
  return out;
}

function collectEmittedIds(result) {
  const ids = [...(result.ids || [])];
  for (const s of result.spans || []) ids.push(s.localId);
  return ids;
}

/** invariant 审计（不抛）：I1 无英文裁判 / I2 无跨语言ID复用 / 公理④ verbatim 保真。 */
export function auditMappingInvariant(result, lang) {
  const errors = [];
  if (!result || typeof result !== 'object') return { ok: false, errors: ['结果须为对象'], lang };
  if (result.lang !== lang) errors.push(`result.lang(${result.lang}) ≠ ${lang}`);
  if (result.anchor !== 'self') errors.push('anchor 须为 self');
  if (lang === BASE_ID_SPACE_OWNER) {
    // zh：结构证明＝机械层跑 zh 模式（buildMatchers 只注册 lemma_zh，不注册 lemma_en）。
    if (result.delegate !== 'mapChinese') errors.push('zh 须委托 mapChinese（零回归）');
    const mech = result.mechanical;
    if (!mech || (mech.lang !== 'zh' && mech.lang !== 'mixed')) errors.push('zh 机械层模式须为 zh/mixed（不得 legacy 英文模式）');
    for (const sp of (mech && mech.spans) || []) {
      if (!sp.root || typeof sp.root.lemma_zh !== 'string' || !sp.root.lemma_zh) errors.push('zh span 缺 lemma_zh 锚: ' + sp.surface);
    }
    for (const w of (result.contract && result.contract.words) || []) {
      if (!Number.isInteger(w.root && w.root.id)) errors.push('zh 契约 root.id 须为基础数字ID');
    }
    if (result.goldProvenance === 'legacy-lemma-lookup') errors.push('zh 评测不得用 legacy lemma 查表作真值');
  } else {
    if (result.idSpace !== 'lang-local') errors.push('非 zh 语言 idSpace 须为 lang-local');
    for (const id of collectEmittedIds(result)) {
      if (!isLangLocalId(id, lang)) errors.push(`ID 非本语言独立空间（禁基础数字ID/他语言ID）: ${JSON.stringify(id)}`);
    }
    try { assertNoPivotFields(result, lang); } catch (e) { errors.push(e.message); }
    if (result.morphology && Array.isArray(result.morphology.blockedEnglishIrregular)) {
      for (const b of result.morphology.blockedEnglishIrregular) {
        if ((result.spans || []).some((s) => s.start === b.start && s.end === b.end)) errors.push('英语不规则中介命中未被拦截: ' + b.surface);
      }
    }
  }
  if (typeof result.text === 'string') {
    for (const u of result.uncovered || []) {
      if (result.text.slice(u.start, u.end) !== u.surface) errors.push('uncovered.surface 须等于原文切片（公理④）');
    }
  }
  return { ok: errors.length === 0, errors, lang, noEnglishJudge: errors.length === 0, noCrossLanguageIdReuse: errors.length === 0 };
}

export function assertMappingInvariant(result, lang) {
  const a = auditMappingInvariant(result, lang);
  if (!a.ok) {
    const err = new Error(`语言独立映射 invariant 违反（${lang}）: ${a.errors.join('; ')}`);
    err.errors = a.errors;
    throw err;
  }
  return a;
}

/**
 * 独立语言评测：真值＝本语言义项级 gold（lang-local conceptId），不做 lemma 查表、不用英文裁判。
 * cases 缺省时直接以 gold 文本为用例集（按 caseId 或 text 分组）。
 */
export async function evaluateLanguage(lang, opts = {}) {
  assertLanguageActive(lang);
  if (lang === BASE_ID_SPACE_OWNER) {
    throw new Error('zh 评测请用现有 src/mapping/sense-gold.js scoreSenseLevel（义项级中文 gold）；本函数只评独立语言 lang-local gold');
  }
  const gold = loadLangGold(lang, opts);
  const concepts = loadLangConcepts(lang, opts);
  const groups = new Map();
  for (const e of gold.entries) {
    const key = e.caseId || e.text;
    if (!groups.has(key)) groups.set(key, { id: e.caseId || e.id, text: e.text, domain: e.domain || 'unspecified', expectStatus: e.expectStatus || 'STRUCTURED', entries: [] });
    groups.get(key).entries.push(e);
  }
  const cases = opts.cases || [...groups.values()].map((g) => ({ id: g.id, text: g.text, domain: g.domain, expectStatus: g.expectStatus }));
  const rows = [];
  let tp = 0, fp = 0, fn = 0, exact = 0, statusOk = 0, missingGold = 0, verbatimOk = 0, verbatimTotal = 0;
  for (const c of cases) {
    const g = groups.get(c.id) || groups.get(c.text) || { entries: [], domain: c.domain, expectStatus: c.expectStatus };
    const goldIds = new Set();
    const uncSurfaces = new Set();
    for (const e of g.entries) {
      if (e.verbatim) { verbatimTotal += 1; uncSurfaces.add(e.surface); continue; }
      if (!concepts.byLocalId.has(e.conceptId)) { missingGold += 1; continue; }
      goldIds.add(e.conceptId);
    }
    const pred = await mapLanguage(c.text, lang, opts);
    const predSet = new Set(pred.ids);
    const hit = [...predSet].filter((x) => goldIds.has(x));
    tp += hit.length; fp += predSet.size - hit.length; fn += goldIds.size - hit.length;
    const isExact = goldIds.size === predSet.size && hit.length === goldIds.size;
    if (isExact) exact += 1;
    const okStatus = pred.status === (c.expectStatus || g.expectStatus || 'STRUCTURED');
    if (okStatus) statusOk += 1;
    const predUnc = new Set((pred.uncovered || []).map((u) => u.surface));
    for (const sf of uncSurfaces) if (predUnc.has(sf)) verbatimOk += 1;
    rows.push({
      id: c.id, domain: c.domain || g.domain, status: pred.status, expectStatus: c.expectStatus || g.expectStatus || 'STRUCTURED',
      statusOk: okStatus, gold: [...goldIds], pred: [...predSet], exact: isExact, coverage: Number(pred.coverage.toFixed(3)),
    });
  }
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const domains = [...new Set(rows.map((r) => r.domain))];
  const byDomain = {};
  for (const d of domains) {
    const rs = rows.filter((r) => r.domain === d);
    byDomain[d] = {
      cases: rs.length, exact: rs.filter((r) => r.exact).length, statusOk: rs.filter((r) => r.statusOk).length,
      avgCoverage: Number((rs.reduce((s, r) => s + r.coverage, 0) / rs.length).toFixed(3)),
    };
  }
  return {
    lang, cases: rows.length,
    precision: Number(precision.toFixed(4)), recall: Number(recall.toFixed(4)), f1: Number(f1.toFixed(4)),
    exact, exactRate: Number((rows.length ? exact / rows.length : 0).toFixed(4)),
    statusOk, statusRate: Number((rows.length ? statusOk / rows.length : 0).toFixed(4)),
    missingGold, verbatimOk, verbatimTotal,
    goldProvenance: 'lang-independent-sense-gold', independentEvaluation: true, englishJudge: false,
    goldSemanticApproval: gold.semanticApproval, semanticApproval: false, byDomain, rows,
  };
}

// ── 后置合并门禁（硬规则④⑤）：全27语言独立映射完成前锁死；不能合并是常态 ──────────────
const completion = new Map();

/** 登记某语言「独立映射完成」证据：须有本语言 gold、人工批准、可追溯定义。不接受他语言证据。 */
export function recordIndependentCompletion(lang, evidence = {}) {
  getLangConfig(lang);
  const required = ['goldPath', 'reviewedBy', 'definitionsTraceable'];
  const missing = required.filter((k) => evidence[k] === undefined || evidence[k] === null || evidence[k] === '');
  if (missing.length) throw new Error(`独立完成证据不足（${lang}）: 缺 ${missing.join(',')}`);
  if (evidence.semanticApproval !== true) throw new Error(`独立完成须人工语义批准（${lang}）：semanticApproval 须为 true`);
  if (evidence.definitionsTraceable !== true) throw new Error(`独立完成须本语言定义可追溯（${lang}）`);
  if (evidence.viaOtherLanguage === true) throw new Error(`独立完成不得借他语言完成自身映射（${lang}）`);
  completion.set(lang, { lang, goldPath: evidence.goldPath, reviewedBy: evidence.reviewedBy, semanticApproval: true });
  return crossLanguageMergeGate();
}

export function crossLanguageMergeGate() {
  const completed = LANG_CODES.filter((c) => completion.has(c));
  const pending = LANG_CODES.filter((c) => !completion.has(c));
  return {
    open: pending.length === 0, required: LANG_CODES.length, completed, pending,
    defaultDecision: '不合并/待审', rule: 'docs/LANGUAGE-INDEPENDENT-MAPPING.md §四',
  };
}

export function assertMergeAllowed() {
  const g = crossLanguageMergeGate();
  if (!g.open) throw new Error(`跨语言合并门禁未开：${g.pending.length}/${g.required} 语言未完成独立映射（不能合并是常态，不强行统一）`);
  return g;
}

/**
 * 提出跨语言合并候选（只在门禁开后）。无足够证据 → 「不合并/待审」，绝不默认合并。
 * 即使可合并也只产出**可逆 overlay 建议**，不改任何语言的独立ID（保留来源与区分能力）。
 */
export function proposeCrossLanguageMerge(langA, langB, evidence = {}) {
  assertMergeAllowed();
  getLangConfig(langA); getLangConfig(langB);
  if (langA === langB) throw new Error('合并候选须为两种不同语言');
  const need = ['definitionA', 'definitionB', 'usageA', 'usageB', 'scopeCompare', 'counterExamples', 'reviewer'];
  const missing = need.filter((k) => evidence[k] === undefined || evidence[k] === null || evidence[k] === '');
  if (missing.length || evidence.provenMerge !== true) {
    return { langA, langB, decision: '不合并/待审', reason: missing.length ? '证据不足: 缺 ' + missing.join(',') : '未证明可合并（译词相同/拼写相似/旧坐标相同均不足）', semanticApproval: false };
  }
  return {
    langA, langB, decision: '可合并（待人工批准）', overlay: true, reversible: true,
    independentIdsPreserved: true, evidence: { reviewer: evidence.reviewer, scopeCompare: evidence.scopeCompare },
    semanticApproval: false,
  };
}

/** 测试用：清空完成登记（不触碰任何语言数据）。 */
export function resetCompletionRegistry() { completion.clear(); }

// 未注册语言的显式判定入口（供 CLI/主线做友好报错）。
export function assertRegisteredLang(lang) {
  if (!isRegisteredLang(lang)) throw new RangeError('未注册语言: ' + JSON.stringify(lang));
  return getLangConfig(lang);
}