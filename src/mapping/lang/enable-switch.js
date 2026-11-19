// 语言启用开关（默认暂停；显式启用须通过独立资产 gate）。
//
// 硬规则：其他语言当前暂停，本框架只是「就绪」，不构成恢复映射工作的授权。
// 开关只控制**框架入口**（mapLanguage / resolveMode 扩展白名单），不改 src 现有 zh/legacy 行为，
// 也不删除任何历史语言数据（硬规则⑥：disable 只关开关）。
//
// 生效 active = 注册表声明 active ∩ gate 通过（启动时），或显式 enableLanguage 通过 gate。
// zh 的独立资产＝现行 lemma_zh 锚词表 + 中文义项候选 + 中文义项 gold（非英文 lemma）。
// zh-TW 声明 active，但缺独立简繁义项证据时 gate 拒绝 → 运行时暂停，绝不回退共享ID。

import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { dataDir } from '../../data-dir.js';
import {
  LANG_CODES, LANG_REGISTRY, BASE_ID_SPACE_OWNER, getLangConfig, isRegisteredLang, assertRegistryInvariants,
} from './lang-registry.js';
import { loadLangConcepts, loadLangCandidates, loadLangGold, legacySurfaceForms } from './independent-mapping.js';

export const LANG_CONFIG_FORMAT = 'diwen-lang-config/1';
const ZH_CANDIDATES_FORMAT = 'diwen-zh-sense-candidates/1';
const ZH_GOLD_FORMAT = 'diwen-zh-sense-gold/1';
const FORBIDDEN_CONFIG_KEYS = ['pivot', 'pivotLang', 'anchorLang', 'referenceLang', 'viaEnglish', 'lemma_en'];

/** 持久化位置（draft 建议，主线定）：opts.path > DIWEN_LANG_CONFIG > ~/.diwen/lang-config.json。 */
export function langConfigPath(opts = {}) {
  return opts.path || process.env.DIWEN_LANG_CONFIG || join(homedir(), '.diwen', 'lang-config.json');
}

/** 备选：仓库内 data/lang-config.json（随包分发；主线若选此路径须走 data/ 串行写规则）。 */
export function repoLangConfigPath() {
  return join(dataDir(), 'lang-config.json');
}

const state = { initialized: false, active: new Map(), gate: new Map() };

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** zh 独立资产 gate：lemma_zh 必需锚、lemma_en 非必需、gold 为义项级中文（非英文 lemma 查表）。 */
function checkZhGate(opts = {}) {
  const errors = [];
  const checks = {};
  const rootsPath = opts.rootsPath || join(dataDir(), 'roots.json');
  const candPath = opts.zhCandidatesPath || join(dataDir(), 'zh-sense-candidates.json');
  const goldPath = opts.zhGoldPath || join(dataDir(), 'zh-sense-gold-draft.json');
  try {
    const roots = readJson(rootsPath);
    if (!Array.isArray(roots) || roots.length === 0) throw new Error('roots.json 须为非空数组');
    const unanchored = roots.filter((r) => !r || (typeof r.lemma_zh !== 'string' || !r.lemma_zh) && r.demoted !== true);
    if (unanchored.length) throw new Error('缺 lemma_zh 锚 ' + unanchored.length + ' 条');
    checks.concepts = { ok: true, path: rootsPath, size: roots.length, anchor: 'lemma_zh', lemmaEnRequired: false };
  } catch (e) { checks.concepts = { ok: false, error: e.message }; errors.push('concepts: ' + e.message); }
  try {
    const c = readJson(candPath);
    if (c.format !== ZH_CANDIDATES_FORMAT) throw new Error('format 须为 ' + ZH_CANDIDATES_FORMAT);
    if (c.sourceLanguage !== 'zh') throw new Error('sourceLanguage 须为 zh');
    if (!Array.isArray(c.entries) || !c.entries.length) throw new Error('entries 须为非空数组');
    checks.candidates = { ok: true, path: candPath, size: c.entries.length };
  } catch (e) { checks.candidates = { ok: false, error: e.message }; errors.push('candidates: ' + e.message); }
  try {
    const g = readJson(goldPath);
    if (g.format !== ZH_GOLD_FORMAT) throw new Error('format 须为 ' + ZH_GOLD_FORMAT);
    if (g.sourceLanguage !== 'zh') throw new Error('sourceLanguage 须为 zh');
    if (g.independentGold !== true) throw new Error('independentGold 须为 true（义项级中文 gold）');
    checks.gold = { ok: true, path: goldPath, size: (g.entries || []).length, independentGold: true, semanticApproval: g.semanticApproval === true };
  } catch (e) { checks.gold = { ok: false, error: e.message }; errors.push('gold: ' + e.message); }
  return { ok: errors.length === 0, lang: 'zh', idSpace: 'base-zh', checks, errors };
}

/**
 * 启用 gate：该语言独立配置（概念表）+ 候选 + gold 齐备，且交叉互验、无英文裁判、无跨语言ID。
 * 历史表层包只作 morphology-only 资产，缺失**不阻断**（独立映射不依赖它）。
 */
export function checkEnableGate(lang, opts = {}) {
  if (!isRegisteredLang(lang)) return { ok: false, lang, errors: ['未注册语言: ' + lang], checks: {} };
  const cfg = getLangConfig(lang);
  if (cfg.anchor !== 'self') return { ok: false, lang, errors: ['anchor 须为 self（禁枢轴）'], checks: {} };
  if (lang === BASE_ID_SPACE_OWNER) return checkZhGate(opts);

  const errors = [];
  const checks = { registry: true, anchorSelf: true };
  let concepts = null, candidates = null, gold = null;
  try { concepts = loadLangConcepts(lang, opts); checks.concepts = { ok: true, path: concepts.path, size: concepts.entries.length }; }
  catch (e) { checks.concepts = { ok: false, error: e.message }; errors.push('concepts: ' + e.message); }
  try { candidates = loadLangCandidates(lang, opts); checks.candidates = { ok: true, path: candidates.path, size: candidates.entries.length }; }
  catch (e) { checks.candidates = { ok: false, error: e.message }; errors.push('candidates: ' + e.message); }
  try { gold = loadLangGold(lang, opts); checks.gold = { ok: true, path: gold.path, size: gold.entries.length, independentGold: true, semanticApproval: gold.semanticApproval }; }
  catch (e) { checks.gold = { ok: false, error: e.message }; errors.push('gold: ' + e.message); }

  if (concepts && candidates) {
    const orphan = candidates.entries.filter((e) => !concepts.bySurface.has(e.surface)).map((e) => e.surface);
    if (orphan.length) errors.push('候选词形不在独立概念表（禁借道他语言/共享ID）: ' + orphan.slice(0, 5).join(','));
    const dangling = [];
    for (const e of candidates.entries) for (const s of e.senses) {
      if (s.concept !== null && !concepts.byLocalId.has(s.concept)) dangling.push(e.surface + '/' + s.sense_key);
    }
    if (dangling.length) errors.push('候选 concept 悬空: ' + dangling.slice(0, 5).join(','));
    checks.crossCheck = { ok: orphan.length === 0 && dangling.length === 0, orphanSurfaces: orphan.length, danglingSenses: dangling.length };
  }
  if (concepts && gold) {
    const bad = gold.entries.filter((e) => !e.verbatim && !concepts.byLocalId.has(e.conceptId)).map((e) => e.id);
    if (bad.length) errors.push('gold conceptId 不在独立概念表: ' + bad.slice(0, 5).join(','));
    checks.goldTraceable = { ok: bad.length === 0, untraceable: bad.length };
  }
  try {
    const f = legacySurfaceForms(lang, opts);
    checks.morphologyAsset = { ok: true, forms: f.size, idSpaceDiscarded: true, blocking: false };
  } catch (e) {
    checks.morphologyAsset = { ok: false, error: e.message, blocking: false };
  }
  checks.noEnglishJudge = true;      // 资产格式层已拒绝 lemma_en/pivot/translation 字段
  checks.noCrossLanguageIdReuse = true; // localId 必须 "<lang>:<数字>"
  return { ok: errors.length === 0, lang, idSpace: 'lang-local', checks, errors };
}

function ensureInit() {
  if (state.initialized) return;
  const reg = assertRegistryInvariants();
  if (!reg.ok) throw new Error('语言注册表 invariant 违反: ' + reg.errors.join('; '));
  for (const code of LANG_CODES) {
    if (LANG_REGISTRY[code].status !== 'active') continue;
    let g;
    try { g = checkEnableGate(code); } catch (e) { g = { ok: false, lang: code, errors: [e.message], checks: {} }; }
    state.gate.set(code, g);
    if (g.ok) state.active.set(code, { source: 'registry-default', gate: g });
  }
  state.initialized = true;
}

/** 生效 active 判定（声明 active 且 gate 通过，或显式启用）。未注册语言恒 false。 */
export function isLanguageActive(lang) {
  if (!isRegisteredLang(lang)) return false;
  ensureInit();
  return state.active.has(lang);
}

export function assertLanguageActive(lang) {
  if (!isRegisteredLang(lang)) throw new RangeError('未注册语言: ' + JSON.stringify(lang));
  if (!isLanguageActive(lang)) {
    const g = state.gate.get(lang);
    const why = g && g.errors && g.errors.length ? '（gate: ' + g.errors.join('; ') + '）' : '';
    throw new RangeError(`语言暂停，需显式启用：${lang}${why}；enableLanguage('${lang}') 须先备齐独立概念表+候选+gold`);
  }
  return getLangConfig(lang);
}

export function activeLanguages() {
  ensureInit();
  return [...state.active.keys()].sort();
}

export function declaredActiveLanguages() {
  return LANG_CODES.filter((c) => LANG_REGISTRY[c].status === 'active');
}

/** 显式启用：gate 不过则抛（不半启用、不回退共享ID）。opts.persist=true 时写配置文件。 */
export function enableLanguage(lang, opts = {}) {
  ensureInit();
  getLangConfig(lang);
  const gate = checkEnableGate(lang, opts);
  state.gate.set(lang, gate);
  if (!gate.ok) {
    const err = new Error(`启用被拒（${lang}）：独立配置/候选/gold 不齐备 → ${gate.errors.join('; ')}`);
    err.gate = gate;
    throw err;
  }
  state.active.set(lang, { source: 'explicit', gate });
  const saved = opts.persist ? saveLangConfig(currentConfig(), opts) : null;
  return { lang, active: true, idSpace: gate.idSpace, gate, persisted: saved };
}

/** 关闭开关：只影响框架入口，不删除词表/表层包/gold 等任何历史语言成果。 */
export function disableLanguage(lang, opts = {}) {
  ensureInit();
  getLangConfig(lang);
  const was = state.active.has(lang);
  state.active.delete(lang);
  const saved = opts.persist ? saveLangConfig(currentConfig(), opts) : null;
  return { lang, active: false, wasActive: was, persisted: saved, note: '只关开关，不删除历史语言数据（硬规则⑥）' };
}

/** 全语言 gate 报告（主线巡检用；不改变开关状态）。 */
export function gateReport(opts = {}) {
  ensureInit();
  const rows = LANG_CODES.map((code) => {
    const g = state.gate.get(code) || checkEnableGate(code, opts);
    return { lang: code, declared: LANG_REGISTRY[code].status, active: state.active.has(code), gateOk: g.ok, errors: g.errors };
  });
  return { languages: rows.length, active: rows.filter((r) => r.active).map((r) => r.lang), rows };
}

/** 测试/重 hydrate 用：清空内存开关（不触碰磁盘配置与语言数据）。 */
export function resetLangSwitch() {
  state.initialized = false;
  state.active.clear();
  state.gate.clear();
}

// ── 配置持久化（draft 接口；存储位置主线定）──────────────────────────────────────

export function currentConfig() {
  ensureInit();
  const enabled = [...state.active.keys()].sort();
  return {
    format: LANG_CONFIG_FORMAT,
    anchor: 'self',
    pivotFree: true,
    enabled,
    paused: LANG_CODES.filter((c) => !state.active.has(c)).sort(),
    note: '默认暂停；启用须通过独立资产 gate。本配置不含任何语义映射数据。',
  };
}

function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object') return { ok: false, errors: ['配置须为对象'] };
  if (cfg.format !== LANG_CONFIG_FORMAT) errors.push('format 须为 ' + LANG_CONFIG_FORMAT);
  if (cfg.anchor !== undefined && cfg.anchor !== 'self') errors.push('anchor 须为 self（禁枢轴）');
  for (const k of FORBIDDEN_CONFIG_KEYS) if (Object.prototype.hasOwnProperty.call(cfg, k)) errors.push('配置含枢轴字段: ' + k);
  if (!Array.isArray(cfg.enabled)) errors.push('enabled 须为数组');
  else for (const c of cfg.enabled) if (!isRegisteredLang(c)) errors.push('enabled 含未注册语言: ' + c);
  return { ok: errors.length === 0, errors };
}

/** 读配置；不存在返回 null（不抛，便于首启）。 */
export function loadLangConfig(opts = {}) {
  const path = langConfigPath(opts);
  if (!existsSync(path)) return null;
  const cfg = readJson(path);
  const v = validateConfig(cfg);
  if (!v.ok) { const e = new Error('语言配置非法（' + path + '）: ' + v.errors.join('; ')); e.errors = v.errors; throw e; }
  return { ...cfg, path };
}

export function saveLangConfig(cfg = currentConfig(), opts = {}) {
  const v = validateConfig(cfg);
  if (!v.ok) { const e = new Error('语言配置非法: ' + v.errors.join('; ')); e.errors = v.errors; throw e; }
  const path = langConfigPath(opts);
  mkdirSync(dirname(path), { recursive: true });
  const out = { format: cfg.format, anchor: 'self', pivotFree: true, enabled: [...cfg.enabled].sort(), paused: LANG_CODES.filter((c) => !cfg.enabled.includes(c)).sort(), note: cfg.note || '' };
  writeFileSync(path, JSON.stringify(out, null, 2) + '\n', 'utf8');
  return { path, enabled: out.enabled };
}

/**
 * 从持久化配置 hydrate：配置是权威白名单，逐项重跑 gate（磁盘齐备才生效）。
 * gate 不过的条目记入 skipped，不静默启用；未列出的语言（含 zh）视为暂停。
 */
export function hydrateFromConfig(opts = {}) {
  const cfg = loadLangConfig(opts);
  if (!cfg) return { hydrated: false, path: langConfigPath(opts), active: activeLanguages(), skipped: [] };
  resetLangSwitch();
  const skipped = [];
  for (const code of cfg.enabled) {
    let g;
    try { g = checkEnableGate(code, opts); } catch (e) { g = { ok: false, lang: code, errors: [e.message], checks: {} }; }
    state.gate.set(code, g);
    if (g.ok) state.active.set(code, { source: 'persisted', gate: g });
    else skipped.push({ lang: code, errors: g.errors });
  }
  state.initialized = true;
  return { hydrated: true, path: cfg.path, active: activeLanguages(), skipped };
}

/**
 * resolveMode 扩展（集成钩子）：undefined/zh/legacy 分支与 src/mapping/index.js 现行为逐字一致，
 * 只追加「active 独立语言」白名单分支。defaultMode 由主线传入其 DEFAULT_LANG 单点定义值。
 */
export function resolveModeWithLanguages(opts = {}, defaultMode = 'zh') {
  const lang = opts.lang;
  if (lang === undefined) return defaultMode;
  if (lang === 'zh') return 'zh';
  if (lang === 'legacy') return 'legacy';
  if (isLanguageActive(lang)) return lang;
  throw new RangeError(`语言暂停，需显式启用：${lang}（lang 仅支持 zh / legacy / 已启用的独立语言）`);
}