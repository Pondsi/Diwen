// 全27语言独立映射框架 —— per-language 独立数据 schema + 校验函数（DRAFT）
//
// 规范依据（必读）：
//   docs/LANGUAGE-INDEPENDENT-MAPPING.md —— 无枢轴；每语言以自身语义为锚点独立直接映射；
//     义项划分/角色/搭配/歧义/gold 依据源语言自身；评测可用稳定标识符但须追溯本语言义项定义；
//     技术字段拉丁字母 ≠ 英文语义权威；不提前复用跨语言ID暗示等同。
//   docs/CONCEPT-MERGE-DECISION.md —— 合并是全部语言独立映射完成后的后置 overlay；M1–M4；禁阈值。
//
// 位置纪律：本文件在 tmp/goal-work/lang-framework/，只读引用 src/（枚举/规范化JSON），
//   不改 src/ data/ tests/；主线之后串行集成。本框架只是"就绪供启用"，不做任何实际语言映射。
//
// 引证纪律：只做**机械结构校验**，semanticApproval 恒 false，requiresHumanReview 恒 true。
//   结构通过 ≠ 语义正确；脚本/字符集检查是必要非充分条件（拉丁字母语言无法机械区分 en/de/fr…）。
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BFO, NSM_BY_ID } from '../../core/constants.js';
import { ROOT_SPACE } from '../../core/rootcode.js';
import { CUSTOM_START } from '../../core/codespace-policy.js';
import { isValidPinyin } from '../../validate/pinyin-guard.js';
import { canonicalJson, semanticKeyOf as mainlineSemanticKeyOf } from '../../lexicon/private-package.js';

export const LANG_GOLD_FORMAT = 'diwen-lang-gold/1';
export const LANG_CANDIDATES_FORMAT = 'diwen-lang-candidates/1';

/** 框架覆盖的 27 语言（与 data/surfaces/*.json 现存语言集一致；只是登记，不授权开工）。 */
export const KNOWN_LANGUAGES = Object.freeze([
  'ar', 'cs', 'da', 'de', 'en', 'eo', 'es', 'fa', 'fr', 'hi', 'hu', 'id', 'it', 'ja', 'ko',
  'nb', 'nl', 'pl', 'pt', 'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'zh', 'zh-TW',
]);

/** 当前活跃语言（docs：只做中文，其他暂停）。暂停 ≠ 完成：后置合并门禁不因暂停而解锁。 */
export const ACTIVE_LANGUAGES = Object.freeze(['zh', 'zh-TW']);

/** 主线私有包/基础分区常量（只读引用，供 ID 空间方案使用）。 */
export const ID_SPACE_LIMITS = Object.freeze({ ROOT_SPACE, BASE_START: 0, CUSTOM_START });

// ---------------------------------------------------------------------------
// 0. 语言档案（字符集家族 + 本语言定义字段别名）
// ---------------------------------------------------------------------------

const SCRIPT_RE = Object.freeze({
  Han: /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/,
  Kana: /[\u3040-\u30FF\u31F0-\u31FF\uFF66-\uFF9F]/,
  Hangul: /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/,
  Latin: /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/,
  Cyrillic: /[\u0400-\u04FF\u0500-\u052F]/,
  Arabic: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/,
  Devanagari: /[\u0900-\u097F]/,
  Thai: /[\u0E00-\u0E7F]/,
});
export const SCRIPT_FAMILIES = Object.freeze(Object.keys(SCRIPT_RE));

const LATIN_LANGS = ['cs', 'da', 'de', 'en', 'eo', 'es', 'fr', 'hu', 'id', 'it', 'nb', 'nl', 'pl', 'pt', 'sv', 'tr', 'vi'];
const LANG_TABLE = [
  ['zh', ['Han'], { sinitic: true, definitionAlias: 'definitionZh' }],
  ['zh-TW', ['Han'], { sinitic: true, definitionAlias: 'definitionZh' }],
  ['ja', ['Han', 'Kana'], {}],
  ['ko', ['Hangul'], {}],
  ['th', ['Thai'], {}],
  ['hi', ['Devanagari'], {}],
  ['ar', ['Arabic'], {}],
  ['fa', ['Arabic'], {}],
  ['ru', ['Cyrillic'], {}],
  ['uk', ['Cyrillic'], {}],
  ...LATIN_LANGS.map((l) => [l, ['Latin'], {}]),
];

/** 每语言档案：allowed 脚本家族 / 是否汉语（拼音与 definitionZh 别名仅汉语适用）/ 是否拉丁字母文字。 */
export const LANGUAGE_PROFILES = Object.freeze(Object.fromEntries(LANG_TABLE.map(([lang, scripts, extra]) => [
  lang,
  Object.freeze({
    lang,
    scripts: Object.freeze(scripts),
    sinitic: extra.sinitic === true,
    latinScript: scripts.length === 1 && scripts[0] === 'Latin',
    definitionAlias: extra.definitionAlias ?? null,
  }),
])));

export function profileOf(lang) { return LANGUAGE_PROFILES[lang] ?? null; }

/** 本语言义项定义字段：一律 definitionLang；中文（zh/zh-TW）可沿用 definitionZh 别名。 */
export function definitionFieldFor(lang) {
  const p = profileOf(lang);
  return p?.definitionAlias ? ['definitionLang', p.definitionAlias] : ['definitionLang'];
}

/**
 * 读取本语言义项定义。返回 {value, field, aliasUsed, conflict}。
 * 非汉语出现 definitionZh → conflict（中文充当中介/裁判，违反无枢轴）。
 */
export function readDefinitionLang(obj, lang) {
  const o = obj ?? {};
  const p = profileOf(lang);
  const primary = typeof o.definitionLang === 'string' ? o.definitionLang : null;
  const aliasField = p?.definitionAlias ?? null;
  const alias = aliasField && typeof o[aliasField] === 'string' ? o[aliasField] : null;
  if (!p?.sinitic && alias !== null) {
    return { value: primary, field: primary !== null ? 'definitionLang' : null, aliasUsed: false, conflict: `${aliasField} 出现在非汉语包（中文不得作为中介/裁判）` };
  }
  if (primary !== null && alias !== null && primary.trim() !== alias.trim()) {
    return { value: primary, field: 'definitionLang', aliasUsed: true, conflict: `definitionLang 与 ${aliasField} 内容不一致（须同一本语言定义）` };
  }
  if (primary !== null) return { value: primary, field: 'definitionLang', aliasUsed: false, conflict: null };
  if (alias !== null) return { value: alias, field: aliasField, aliasUsed: true, conflict: null };
  return { value: null, field: null, aliasUsed: false, conflict: null };
}

// ---------------------------------------------------------------------------
// 1. 禁用枢轴字段（机械可判定部分）
// ---------------------------------------------------------------------------

/**
 * 禁止出现在 per-language gold/候选/映射轨迹中的"他语言裁判"字段名。
 * 注意：拉丁字母技术字段名本身合法（sense_key/domain/field/bfo_type…）；
 * 这里禁的是**语义权威来自另一语言**的字段，不是禁拉丁字母。
 */
export const FORBIDDEN_PIVOT_KEY_RES = Object.freeze([
  /^lemma_en$/i, /^lemmaEn$/i, /^english_?lemma$/i, /^en_?lemma$/i,
  /^definitionEn$/i, /^definition_?en$/i, /^glossEn$/i, /^en_?gloss$/i, /^english_?gloss$/i,
  /^definitionZh$/i, // 仅非汉语包禁用（汉语别名合法）——由 scanForbiddenKeys 的 lang 参数决定
  /^pivot(Lang|Language|Lemma)?$/i, /^anchorLang(uage)?$/i, /^bridgeLang(uage)?$/i,
  /^viaEnglish$/i, /^throughEnglish$/i, /^translationChain$/i, /^translatedFrom$/i,
  /^sharedConceptId$/i, /^crossLang(uage)?(Concept)?Id$/i, /^interlinguaId$/i,
  /^equivalentEn$/i, /^enEquivalent$/i, /^sameAsEn$/i,
]);

/** 非汉语包 additionally 禁 definitionZh；汉语包允许（别名）。 */
const ZH_ALIAS_RE = /^definitionZh$/i;

/**
 * 声明式字段的值感知豁免：轨迹里 `anchorLanguage:'ja'` / `pivot:null` 是**自证语言独立**的声明，
 * 不是枢轴依赖；只有声明了他语言锚点/非空枢轴时才违规（由 harness 的 PIVOT_ANCHOR 逐值判定）。
 */
function declarationExempt(key, value, lang) {
  if (/^anchorLang(uage)?$/i.test(key)) return value == null || value === lang;
  if (/^pivot$/i.test(key)) return value == null || value === false;
  if (/^pivot(Lang|Language|Lemma)$/i.test(key)) return value == null || value === lang;
  if (/^bridgeLang(uage)?$/i.test(key)) return value == null || value === lang;
  return false;
}

/**
 * 深度扫描对象树，收集禁用枢轴字段。
 * @returns {{path:string, key:string, value:*}[]}
 */
export function scanForbiddenKeys(value, lang = null, basePath = '$') {
  const hits = [];
  const sinitic = profileOf(lang)?.sinitic === true;
  const walk = (v, p) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${p}[${i}]`)); return; }
    if (!v || typeof v !== 'object') return;
    for (const k of Object.keys(v)) {
      const kp = `${p}.${k}`;
      const banned = FORBIDDEN_PIVOT_KEY_RES.some((re) => re.test(k))
        && !(sinitic && ZH_ALIAS_RE.test(k))
        && !declarationExempt(k, v[k], lang);
      if (banned) hits.push({ path: kp, key: k, value: v[k] });
      walk(v[k], kp);
    }
  };
  walk(value, basePath);
  return hits;
}

// ---------------------------------------------------------------------------
// 2. 字符集检查（必要非充分：拉丁字母语言须靠 definitionLanguage 声明 + 本语言来源证据）
// ---------------------------------------------------------------------------

/** 统计文本中各脚本家族占比（忽略空白/数字/标点/符号）。 */
export function scriptRatio(text) {
  const counts = Object.fromEntries(SCRIPT_FAMILIES.map((f) => [f, 0]));
  let total = 0;
  for (const ch of String(text ?? '')) {
    if (/[\s\d\p{P}\p{S}]/u.test(ch)) continue;
    let matched = false;
    for (const f of SCRIPT_FAMILIES) {
      if (SCRIPT_RE[f].test(ch)) { counts[f] += 1; matched = true; break; }
    }
    if (matched) total += 1;
  }
  const ratios = Object.fromEntries(SCRIPT_FAMILIES.map((f) => [f, total ? counts[f] / total : 0]));
  const dominant = total ? SCRIPT_FAMILIES.reduce((a, b) => (ratios[a] >= ratios[b] ? a : b)) : null;
  return { total, counts, ratios, dominant };
}

/**
 * 校验一段文本是否用本语言书写（机械层面）。
 * @param {string} text 源语言原句/词形/义项定义
 * @param {string} lang 源语言
 * @param {{declaredTag?:string|null, kind?:'definition'|'sentence'|'surface', strictLatinTag?:boolean}} opts
 * @returns {{ok:boolean, errors:string[], warnings:string[], ratio:object}}
 */
export function checkSourceLanguageScript(text, lang, opts = {}) {
  const errors = [];
  const warnings = [];
  const p = profileOf(lang);
  const kind = opts.kind ?? 'definition';
  const r = scriptRatio(text);
  if (!p) return { ok: false, errors: [`未知语言: ${JSON.stringify(lang)}`], warnings, ratio: r };
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, errors: [`${kind} 为空（须为${lang}本语言文本）`], warnings, ratio: r };
  }
  if (opts.declaredTag != null && opts.declaredTag !== lang) {
    errors.push(`${kind} 声明语言 ${opts.declaredTag} ≠ sourceLanguage ${lang}（不得由他语言裁定）`);
  }
  if (r.total === 0) {
    warnings.push(`${kind} 无可判定字符（纯数字/符号）：脚本检查不可判定，须人工核本语言来源`);
    return { ok: errors.length === 0, errors, warnings, ratio: r };
  }
  const allowed = p.scripts.reduce((a, f) => a + r.ratios[f], 0);
  // 外来脚本家族混入判定：拉丁字母在非拉丁语言里常作技术串/缩写（H2O、NSM、URL），容忍到 35%；
  // 其他自然语言脚本家族（如 ja 定义里的 Hangul、fr 定义里的 Cyrillic）>2% 即视为他语言中介。
  // 整段他语言释义仍会被下面的"本语言脚本占比 ≥50%"拦住。
  for (const f of SCRIPT_FAMILIES) {
    if (p.scripts.includes(f)) continue;
    const tol = (f === 'Latin' && !p.latinScript) ? 0.35 : 0.02;
    if (r.ratios[f] > tol) errors.push(`${kind} 混入 ${f} 文字 ${(r.ratios[f] * 100).toFixed(1)}% > ${(tol * 100).toFixed(0)}%（${lang} 允许 ${p.scripts.join('+')}）`);
  }
  if (allowed < 0.5) errors.push(`${kind} 本语言脚本占比 ${(allowed * 100).toFixed(1)}% < 50%（疑似他语言释义/翻译中介）`);
  if (lang === 'ja' && r.ratios.Kana === 0 && r.total > 0) {
    warnings.push('ja 文本无假名：Han 脚本中日共享，机械检查不可区分中文/日文，须 definitionLanguage 声明 + 本语言来源人工核');
  }
  if ((lang === 'zh' || lang === 'zh-TW') && r.total > 0) {
    warnings.push(`${lang} 简繁字形对应 ≠ 义项同一：脚本检查不可区分简繁，须中文自身证据（docs §二）`);
  }
  if (p.latinScript && opts.declaredTag == null) {
    const msg = `${lang} 为拉丁字母文字：脚本检查无法区分 en/de/fr/…；须 definitionLanguage 声明 + 本语言辞书/语料来源 + 标注者签署（机械检查必要非充分）`;
    if (opts.strictLatinTag) errors.push(msg); else warnings.push(msg);
  }
  return { ok: errors.length === 0, errors, warnings, ratio: r };
}

/**
 * 拼音音节形状（去调后）：主线 isValidPinyin 只查字符集+调符数，会把无调英文词（come/to）误判为轻声拼音，
 * 故这里叠加音节形状约束（声母×韵母），用于豁免定义里的拼音括注。保守近似：歧义单音节仍须人工核。
 */
const PINYIN_SYLLABLE_RE = /^(?:(?:[bpmfdtnlgkhjqxzcsryw]|zh|ch|sh)?(?:a|o|e|ai|ei|ao|ou|an|en|ang|eng|er|ong|i|ia|ie|iao|iu|ian|in|iang|ing|iong|u|ua|uo|uai|ui|uan|un|uang|ueng|ü|üe|üan|ün)|yi|ya|ye|yao|you|yan|yin|yang|ying|yong|wu|wa|wo|wai|wei|wan|wen|wang|weng|yu|yue|yuan|yun)$/;

function isPinyinToken(tok) {
  if (typeof tok !== 'string' || !tok) return false;
  if (!isValidPinyin(tok)) return false;
  const base = tok.replace(/[ǖǘǚǜ]/g, 'ü').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return PINYIN_SYLLABLE_RE.test(base);
}

/**
 * 检测本语言定义中夹带的外文括注（真实缺陷形态：zdic 双语括注 "引申为开放;舒放 [come into bloom;unfold]"）。
 * 豁免（避免误伤合法技术标注）：
 *   - 拼音罗马化括注（（fèn）/（tou））：isValidPinyin 逐音节判定 → 跳过（技术标注，非英文释义）
 *   - 机器坐标括注（（alive/Quality）= lemma/BFO 技术标记）→ technical-tag 告警
 *   - 含本语言内容的混合括注（（śūnyatā，缘起性空））→ mixed-annotation 告警
 * 只有**纯外文释义括注**判为 foreign-gloss（错误）：本语言定义不得由他语言释义充当裁判。
 * @returns {{bracket:string, kind:'foreign-gloss'|'technical-tag'|'mixed-annotation'|'pinyin-annotation', latinRatio?:number}[]}
 */
export function detectForeignGloss(text, lang) {
  const p = profileOf(lang);
  if (!p || p.latinScript) return [];
  const hits = [];
  const re = /[\[（(]([^\]）)]*)[\]）)]/g;
  let m;
  while ((m = re.exec(String(text ?? ''))) !== null) {
    const inner = m[1].trim();
    const r = scriptRatio(inner);
    if (r.total === 0) continue;
    const allowed = p.scripts.reduce((a, f) => a + r.ratios[f], 0);
    if (allowed > 0) { hits.push({ bracket: m[0], kind: 'mixed-annotation', latinRatio: Number(r.ratios.Latin.toFixed(3)) }); continue; }
    const syllables = inner.split(/[\s,;，；、]+/).filter(Boolean);
    if (syllables.length && syllables.every((x) => isPinyinToken(x))) {
      hits.push({ bracket: m[0], kind: 'pinyin-annotation', latinRatio: Number(r.ratios.Latin.toFixed(3)) });
      continue; // 拼音＝汉语罗马化技术标注（合法，不计入外文占比）
    }
    const parts = inner.split('/');
    if (parts.length === 2 && /^[A-Za-z][A-Za-z_]*$/.test(parts[0]) && BFO[parts[1]]) {
      hits.push({ bracket: m[0], kind: 'technical-tag', latinRatio: Number(r.ratios.Latin.toFixed(3)) });
      continue;
    }
    hits.push({ bracket: m[0], kind: 'foreign-gloss', latinRatio: Number(r.ratios.Latin.toFixed(3)) });
  }
  return hits;
}

/**
 * 定义的"本语言核心文本"：剔除非违规括注（拼音/机器坐标技术标注/含本语言内容的混合标注），
 * 保留纯外文释义括注（它们本身已是违规）。字符集占比只对核心文本计算——
 * 技术字段拉丁字母 ≠ 英文语义权威，故合法技术标注不应把本语言定义判成"他语言释义"。
 */
export function definitionCoreText(text, lang) {
  const src = String(text ?? '');
  const hits = detectForeignGloss(src, lang);
  if (!hits.length) return src;
  let out = src;
  for (const h of hits) if (h.kind !== 'foreign-gloss') out = out.split(h.bracket).join(' ');
  return out;
}

/**
 * 证据来源字符串检查：剔除 URL/拉丁技术串后，若仍含**他语言自然语言脚本**则报错。
 * 诚实边界：拉丁字母来源（Duden / Oxford …）无法机械判定语言 → 只告警，须人工核 + 标注者签署。
 */
export function checkEvidenceSource(source, lang) {
  const errors = [];
  const warnings = [];
  const p = profileOf(lang);
  if (typeof source !== 'string' || !source.trim()) return { errors: ['evidence.source 缺失（本语言来源必需）'], warnings };
  if (!p) return { errors: [`未知语言 ${JSON.stringify(lang)}`], warnings };
  const text = source.replace(/https?:\/\/\S+/gi, ' ').replace(/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+/g, ' ');
  const r = scriptRatio(text);
  if (r.total === 0) {
    warnings.push('evidence.source 仅 URL/拉丁技术串：脚本检查不可判定来源语言，须人工核为本语言辞书/语料');
    return { errors, warnings };
  }
  for (const f of SCRIPT_FAMILIES) {
    if (p.scripts.includes(f)) continue;
    if (r.ratios[f] > 0.02) errors.push(`evidence.source 含 ${f} 文字 ${(r.ratios[f] * 100).toFixed(1)}%（${lang} 的来源须为本语言，不得经他语言译本）`);
  }
  return { errors, warnings };
}

// ---------------------------------------------------------------------------
// 3. 独立 ID 空间（不跨语言共享；基础ID只作后置合并候选）
// ---------------------------------------------------------------------------

const NAMESPACED_ID_RE = /^([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?):([A-Za-z0-9][A-Za-z0-9._-]{0,63})$/;
const LANG_TAG_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;

/** 构造本语言命名空间概念ID（推荐方案：`<lang>:<local>`）。 */
export function langConceptId(lang, local) {
  if (!LANG_TAG_RE.test(String(lang))) throw new TypeError(`非法语言标签: ${lang}`);
  const l = String(local);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(l)) throw new TypeError(`非法本语言局部ID: ${local}`);
  return `${lang}:${l}`;
}

/** 解析概念ID形态：namespaced（本语言独立）/ numeric（旧共享或分区段）/ null / invalid。 */
export function parseConceptId(id) {
  if (id === null || id === undefined) return { kind: 'null', lang: null, local: null, raw: id ?? null };
  if (typeof id === 'string') {
    const m = NAMESPACED_ID_RE.exec(id);
    if (m) return { kind: 'namespaced', lang: m[1], local: m[2], raw: id };
    return { kind: 'invalid', lang: null, local: null, raw: id };
  }
  if (Number.isInteger(id)) return { kind: 'numeric', lang: null, local: null, numeric: id, raw: id };
  return { kind: 'invalid', lang: null, local: null, raw: id };
}

/**
 * 断言 conceptId ∈ 该语言独立ID空间。
 * @param {*} id 概念ID（null=未映射/verbatim）
 * @param {string} lang 源语言
 * @param {{idMode?:'namespaced'|'band'|'legacy-compat', bands?:Object, otherLangIds?:Map|Set|null}} opts
 *   idMode='namespaced'（默认，推荐）：只接受 `<lang>:<local>`
 *   idMode='band'：接受落在该语言专属数字段内的整数（段由主线分配，checkIdBandPlan 校验互斥）
 *   idMode='legacy-compat'：容许旧裸数字ID（现存 zh 数据），一律降级为**告警**（待审旧实现，不合法化）
 *   otherLangIds：其他语言已占用的ID（Map<id,lang> 或 Set<id>）→ 任何重合即违规
 * @returns {{ok:boolean, kind:string, reason:string|null, legacy:boolean}}
 */
export function inLangIdSpace(id, lang, opts = {}) {
  const mode = opts.idMode ?? 'namespaced';
  const parsed = parseConceptId(id);
  const other = opts.otherLangIds ?? null;
  const claimedBy = other instanceof Map ? other.get(id) : (other instanceof Set ? (other.has(id) ? 'other' : null) : null);
  if (claimedBy != null && claimedBy !== lang) {
    return { ok: false, kind: parsed.kind, reason: `conceptId ${JSON.stringify(id)} 已被语言 ${claimedBy} 占用（跨语言复用ID暗示等同，禁止）`, legacy: false };
  }
  if (parsed.kind === 'null') return { ok: true, kind: 'null', reason: null, legacy: false };
  if (parsed.kind === 'invalid') return { ok: false, kind: 'invalid', reason: `conceptId 形态非法: ${JSON.stringify(id)}（须 null / <lang>:<local> / 本语言段内整数）`, legacy: false };
  if (parsed.kind === 'namespaced') {
    if (parsed.lang !== lang) return { ok: false, kind: parsed.kind, reason: `conceptId 命名空间 ${parsed.lang} ≠ sourceLanguage ${lang}（不跨语言共享ID）`, legacy: false };
    return { ok: true, kind: parsed.kind, reason: null, legacy: false };
  }
  // numeric
  const n = parsed.numeric;
  if (n < 0 || n >= ROOT_SPACE) return { ok: false, kind: parsed.kind, reason: `conceptId 越界（须 0..${ROOT_SPACE - 1}）: ${n}`, legacy: false };
  if (mode === 'band') {
    const band = opts.bands?.[lang];
    if (!Array.isArray(band)) return { ok: false, kind: parsed.kind, reason: `语言 ${lang} 未分配独立ID段（bands.${lang} 缺失）`, legacy: false };
    if (n < band[0] || n > band[1]) return { ok: false, kind: parsed.kind, reason: `conceptId ${n} 不在 ${lang} 独立ID段 [${band[0]},${band[1]}]`, legacy: false };
    return { ok: true, kind: 'band', reason: null, legacy: false };
  }
  if (mode === 'legacy-compat') {
    return { ok: true, kind: 'legacy-numeric', reason: `裸数字ID ${n} 属旧共享概念空间（待审旧实现）：只作后置合并候选，不构成独立ID空间，不得被他语言参照`, legacy: true };
  }
  return { ok: false, kind: parsed.kind, reason: `裸数字ID ${n} 不属本语言独立ID空间（推荐 ${langConceptId(lang, 'LOCAL')}；旧数据迁移用 idMode='legacy-compat' 显式降级为告警）`, legacy: false };
}

/**
 * 校验"每语言独立数字ID段"方案（主线若选段式而非命名空间式）。
 * 要求：段互斥、落在 ROOT_SPACE 内、不侵占基础共享区 [0,CUSTOM_START)（除非显式 allowBase 且留痕）。
 * @param {Object<string,[number,number]>} plan
 * @returns {{valid:boolean, errors:string[], warnings:string[], plan:object}}
 */
export function checkIdBandPlan(plan, opts = {}) {
  const errors = [];
  const warnings = [];
  const entries = Object.entries(plan ?? {});
  const seen = [];
  for (const [lang, band] of entries) {
    if (!LANG_TAG_RE.test(lang)) errors.push(`非法语言标签: ${lang}`);
    if (!Array.isArray(band) || band.length !== 2 || !Number.isInteger(band[0]) || !Number.isInteger(band[1])) {
      errors.push(`${lang} 段须为 [lo,hi] 整数对`); continue;
    }
    const [lo, hi] = band;
    if (lo > hi) errors.push(`${lang} 段 lo>hi: [${lo},${hi}]`);
    if (lo < 0 || hi >= ROOT_SPACE) errors.push(`${lang} 段越界 0..${ROOT_SPACE - 1}: [${lo},${hi}]`);
    if (lo < CUSTOM_START && opts.allowBase !== true) errors.push(`${lang} 段侵占基础共享区 [0,${CUSTOM_START})：基础ID只作后置合并候选，不提前分配给语言`);
    else if (lo < CUSTOM_START) warnings.push(`${lang} 段占用基础区（allowBase=true，须主线留痕+可逆迁移）`);
    for (const prev of seen) {
      if (lo <= prev.hi && prev.lo <= hi) errors.push(`${lang} 段与 ${prev.lang} 段重叠（ID空间必须互斥）`);
    }
    seen.push({ lang, lo, hi });
  }
  return { valid: errors.length === 0, errors, warnings, plan: plan ?? {} };
}

// ---------------------------------------------------------------------------
// 4. 冻结签名（与 scripts/qa/gold-holdout.mjs 同算法，逐语言复用）
// ---------------------------------------------------------------------------

/** 规范化条目序列：按 id 排序 + 顶层键名排序的稳定 JSON（与主线 canonicalEntries 逐字节同口径）。 */
export function canonicalLangEntries(entries) {
  const sorted = [...(entries ?? [])].sort((a, b) => (a?.id < b?.id ? -1 : a?.id > b?.id ? 1 : 0));
  const stable = sorted.map((e) => {
    const o = {};
    for (const k of Object.keys(e ?? {}).sort()) o[k] = e[k];
    return o;
  });
  return JSON.stringify(stable);
}

/** 逐语言 gold/holdout 代批签名：sha256(canonicalLangEntries)。防篡改留痕，非语义批准。 */
export function langGoldSignature(entries) {
  return createHash('sha256').update(canonicalLangEntries(entries), 'utf8').digest('hex');
}

/** 校验冻结签名（重算比对）。 */
export function verifyLangGoldSignature(pkg) {
  const actual = langGoldSignature(pkg?.entries ?? []);
  const expected = pkg?.signature ?? null;
  return { valid: expected !== null && actual === expected, expected, actual, frozen: pkg?.frozen === true };
}

/** 告警去重折叠（同一消息 ×N）：拉丁字母语言的"须人工核"提示逐条重复，折叠后仍保留计数。 */
export function dedupeWarnings(warnings) {
  const counts = new Map();
  for (const w of warnings ?? []) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()].map(([m, n]) => (n > 1 ? `${m} (×${n})` : m));
}

// ---------------------------------------------------------------------------
// 5. 声明式 schema（被下面的校验引擎真实执行，非装饰）
// ---------------------------------------------------------------------------

const str = (extra = {}) => ({ type: 'string', minLength: 1, ...extra });
const bool = (extra = {}) => ({ type: 'boolean', ...extra });
const int = (extra = {}) => ({ type: 'integer', ...extra });

export const langGoldEvidenceSchema = Object.freeze({
  type: 'object',
  required: ['source', 'context'],
  fields: {
    source: str({ note: '本语言辞书/语料/母语者来源（URL 或文献），不得是他语言译本' }),
    context: str({ note: '本语言上下文/例句（义项适用边界证据）' }),
    counterexample: { type: ['string', 'array'], required: false, note: '反例：后置合并 M3/M4 审计必需，gold 阶段缺失→告警' },
    annotator: { type: ['string', 'array'], required: false, note: '本语言标注者/裁决者（ITA α 的标注者维度）' },
    reviewLanguage: { type: 'string', required: false, note: '评审所用语言，须 === sourceLanguage' },
  },
});

export const langGoldEntrySchema = Object.freeze({
  type: 'object',
  required: ['id', 'text', 'surface', 'sense_key', 'span', 'conceptId', 'verbatim', 'domain', 'evidence'],
  fields: {
    id: str({ note: '本语言 gold 内唯一；建议 <lang> 前缀以便跨语言审计' }),
    text: str({ note: '源语言原句（不是译文）' }),
    surface: str({ note: '源语言词形（不是英文 lemma）' }),
    sense_key: { type: 'string', pattern: /^[a-z][a-z0-9_.-]{0,63}$/, note: '本语言义项键：稳定技术标识（拉丁字母合法），语义权威在 definitionLang，不在键名英文字面' },
    definitionLang: { type: 'string', minLength: 1, langLocal: true, required: 'language-aware', aliases: { zh: 'definitionZh', 'zh-TW': 'definitionZh' }, note: '本语言义项定义（必需；中文可填 definitionZh）' },
    definitionLanguage: { type: 'string', required: false, note: '定义所用语言声明，须 === sourceLanguage' },
    span: { type: 'array', minItems: 2, maxItems: 2, items: int({ min: 0 }), note: 'UTF-16 code unit 区间，与主线 spanOk 同口径；text.slice(span) === surface' },
    conceptId: { type: ['string', 'integer', 'null'], note: '本语言独立ID（<lang>:<local> 或本语言段内整数）或 null（verbatim/未映射）；禁跨语言共享' },
    verbatim: bool({ note: '公理④：本语言无法/不应映射到概念时为 true，此时 conceptId 须 null' }),
    domain: str({ note: '本语言义项域标签（技术字段）' }),
    polysemyDegree: int({ min: 1, required: false, note: '本语言词形多义度（M1 基数对等用）' }),
    evidence: langGoldEvidenceSchema,
    sourceLanguage: { type: 'string', required: false, note: '若逐条声明，须与包级 sourceLanguage 一致' },
    mappingStatus: { type: 'string', enum: ['mapped', 'candidate', 'unresolved', 'verbatim'], required: false },
  },
});

export const langGoldSchema = Object.freeze({
  type: 'object',
  required: ['format', 'sourceLanguage', 'independentGold', 'entries'],
  fields: {
    format: { type: 'string', const: LANG_GOLD_FORMAT },
    sourceLanguage: { type: 'string', enum: KNOWN_LANGUAGES, note: '单一源语言；一包一语言，禁混合' },
    independentGold: { type: 'boolean', const: true, note: '公理⑤：本语言独立 gold，非英文 lemma 查表' },
    semanticApproval: { type: 'boolean', const: false, required: false, note: '机械校验≠语义批准；草案恒 false' },
    frozen: bool({ required: false }),
    signature: { type: 'string', required: false, note: 'frozen=true 时必需，sha256(canonicalLangEntries)' },
    splitSeed: int({ required: false, min: 0 }),
    splitMethod: { type: 'string', required: false },
    holdoutSize: int({ required: false, min: 0 }),
    devSize: int({ required: false, min: 0 }),
    goldSize: int({ required: false, min: 0 }),
    role: { type: 'string', required: false },
    provenance: { type: ['object', 'array', 'string'], required: false },
    entries: { type: 'array', minItems: 1, items: langGoldEntrySchema },
  },
  forbiddenKeys: FORBIDDEN_PIVOT_KEY_RES,
});

export const langCandidateSenseSchema = Object.freeze({
  type: 'object',
  required: ['sense_key', 'verbatim'],
  fields: {
    sense_key: { type: 'string', pattern: /^[a-z][a-z0-9_.-]{0,63}$/ },
    definitionLang: { type: 'string', minLength: 1, langLocal: true, required: 'language-aware', aliases: { zh: 'definitionZh', 'zh-TW': 'definitionZh' }, note: '本语言义项定义（必需）' },
    definitionLanguage: { type: 'string', required: false },
    conceptId: { type: ['string', 'integer', 'null'], note: '本语言独立ID或 null（未映射候选保持独立，不硬套最近概念）' },
    concept: { type: ['string', 'integer', 'null'], required: false, deprecatedAlias: 'conceptId', note: '旧 zh 候选字段名，兼容读入并告警' },
    verbatim: bool(),
    verbatimNote: { type: 'string', required: false },
    pinyin: { type: 'string', required: false, note: '仅汉语可选；非汉语不要求拼音（去 pinyin 强制）' },
    example: { type: 'string', required: false, note: '本语言例句' },
    source: { type: 'string', required: false, note: '本语言辞书/语料来源' },
    counterexample: { type: ['string', 'array'], required: false },
    grammaticalRoles: { type: 'array', required: false, items: { type: 'string' } },
    collocations: { type: 'array', required: false, items: { type: 'string' } },
    semanticConditions: { type: 'array', required: false, items: { type: 'string' }, note: '本语言语义条件（后置合并结构键成分）' },
  },
});

export const langCandidatesSchema = Object.freeze({
  type: 'object',
  required: ['format', 'sourceLanguage', 'entries'],
  fields: {
    format: { type: 'string', const: LANG_CANDIDATES_FORMAT },
    sourceLanguage: { type: 'string', enum: KNOWN_LANGUAGES },
    independentGold: { type: 'boolean', const: true, required: false },
    semanticApproval: { type: 'boolean', const: false, required: false },
    entries: {
      type: 'array', minItems: 1,
      items: {
        type: 'object',
        required: ['surface', 'senses'],
        fields: {
          surface: str({ note: '源语言词形' }),
          sourceLanguage: { type: 'string', required: false },
          senses: { type: 'array', minItems: 1, items: langCandidateSenseSchema },
        },
      },
    },
  },
  forbiddenKeys: FORBIDDEN_PIVOT_KEY_RES,
});

// ---------------------------------------------------------------------------
// 6. 轻量 schema 引擎（type/const/enum/required/pattern/minItems/minLength/fields/items）
// ---------------------------------------------------------------------------

function typeOk(v, t) {
  switch (t) {
    case 'object': return v !== null && typeof v === 'object' && !Array.isArray(v);
    case 'array': return Array.isArray(v);
    case 'string': return typeof v === 'string';
    case 'boolean': return typeof v === 'boolean';
    case 'integer': return Number.isInteger(v);
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'null': return v === null;
    default: return false;
  }
}

/** 执行声明式 schema（纯函数，收集 errors/warnings，不 mutate 输入）。 */
export function checkSchema(value, schema, pathStr, errors, warnings, opts = {}) {
  if (!schema) return;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const present = value !== undefined && value !== null;
  if (!present) {
    if (schema.required === true) errors.push(`${pathStr} 缺失（必需）`);
    return;
  }
  if (!types.some((t) => typeOk(value, t))) {
    errors.push(`${pathStr} 类型须为 ${types.join('|')}（当前 ${JSON.stringify(value)?.slice(0, 60)}）`);
    return;
  }
  if (schema.const !== undefined && value !== schema.const) errors.push(`${pathStr} 须为 ${JSON.stringify(schema.const)}（当前 ${JSON.stringify(value)}）`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${pathStr} 不在允许集合: ${JSON.stringify(value)}`);
  if (schema.minLength != null && typeof value === 'string' && value.trim().length < schema.minLength) errors.push(`${pathStr} 长度不足（须 ≥${schema.minLength}）`);
  if (schema.pattern && typeof value === 'string' && !schema.pattern.test(value)) errors.push(`${pathStr} 不匹配 ${schema.pattern}: ${JSON.stringify(value)}`);
  if (schema.min != null && typeof value === 'number' && value < schema.min) errors.push(`${pathStr} 须 ≥${schema.min}`);
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) errors.push(`${pathStr} 元素数 ${value.length} < ${schema.minItems}`);
    if (schema.maxItems != null && value.length > schema.maxItems) errors.push(`${pathStr} 元素数 ${value.length} > ${schema.maxItems}`);
    if (schema.items) value.forEach((x, i) => checkSchema(x, schema.items, `${pathStr}[${i}]`, errors, warnings, opts));
  }
  if (typeOk(value, 'object') && schema.fields) {
    for (const k of schema.required ?? []) {
      const fs = schema.fields[k];
      if (fs?.required === 'language-aware') continue; // 由语言感知层判定（definitionLang/别名）
      if (value[k] === undefined || value[k] === null) {
        if (fs?.type && (Array.isArray(fs.type) ? fs.type.includes('null') : fs.type === 'null')) continue;
        errors.push(`${pathStr}.${k} 缺失（必需）`);
      }
    }
    for (const [k, fs] of Object.entries(schema.fields)) {
      if (value[k] === undefined) continue;
      if (fs.deprecatedAlias && value[k] !== null) warnings.push(`${pathStr}.${k} 是旧字段名（→ ${fs.deprecatedAlias}），兼容读入但须迁移`);
      checkSchema(value[k], fs, `${pathStr}.${k}`, errors, warnings, opts);
    }
  }
}

// ---------------------------------------------------------------------------
// 7. 语言感知校验：gold
// ---------------------------------------------------------------------------

const isInt = (x) => Number.isInteger(x);
function spanOk(sp, len) {
  return Array.isArray(sp) && sp.length === 2 && isInt(sp[0]) && isInt(sp[1]) && sp[0] >= 0 && sp[1] > sp[0] && sp[1] <= len;
}

/** 候选文档归一（只读派生视图）：concept→conceptId、汉语 definitionZh→definitionLang；不改原对象。 */
export function normalizeLangCandidates(pkg) {
  const lang = pkg?.sourceLanguage ?? null;
  const p = profileOf(lang);
  const entries = (Array.isArray(pkg?.entries) ? pkg.entries : []).map((e) => ({
    ...e,
    senses: (Array.isArray(e?.senses) ? e.senses : []).map((s) => {
      const d = readDefinitionLang(s, lang);
      const out = { ...s };
      if (out.conceptId === undefined && out.concept !== undefined) out.conceptId = out.concept;
      if (d.value != null) out.definitionLang = d.value;
      if (p?.sinitic && out.definitionZh !== undefined && out.definitionLang === undefined) out.definitionLang = out.definitionZh;
      return out;
    }),
  }));
  return { ...pkg, entries };
}

/**
 * 校验 per-language 独立 gold（机械结构 + 无枢轴不变量的数据侧）。
 * @param {object} pkg diwen-lang-gold/1
 * @param {object} opts {idMode, bands, otherLangIds, candidates, allowUnknownLanguage, strictLatinTag, requireCounterexample, crossCheck}
 * @returns {{valid:boolean, structuralPass:boolean, errors:string[], warnings:string[], semanticApproval:false, independentGold:true, requiresHumanReview:true, lang:string|null, stats:object}}
 */
export function validateLangGold(pkg, opts = {}) {
  const errors = [];
  const warnings = [];
  const stats = { entries: 0, verbatim: 0, mapped: 0, unmapped: 0, idKinds: {}, legacyIds: 0 };
  const base = { semanticApproval: false, independentGold: true, requiresHumanReview: true, lang: null, stats };
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
    return { ...base, valid: false, structuralPass: false, errors: ['gold 须为对象（diwen-lang-gold/1）'], warnings };
  }
  const lang = typeof pkg.sourceLanguage === 'string' ? pkg.sourceLanguage : null;
  base.lang = lang;
  const prof = profileOf(lang);
  if (!prof && !opts.allowUnknownLanguage) errors.push(`sourceLanguage 未知/缺失: ${JSON.stringify(pkg.sourceLanguage)}（框架登记 ${KNOWN_LANGUAGES.length} 语言）`);

  checkSchema(pkg, langGoldSchema, '$', errors, warnings, opts);
  if (pkg.semanticApproval === true) errors.push('semanticApproval 须为 false（机械校验不冒充语义批准）');
  if (pkg.independentGold !== true) errors.push('independentGold 须为 true（本语言独立 gold，非他语言 lemma 查表）');

  // 禁用枢轴字段（深度扫描；汉语 definitionZh 别名合法）
  for (const h of scanForbiddenKeys(pkg, lang)) {
    errors.push(`禁用枢轴字段 ${h.path}（${h.key}）：语义权威须来自 ${lang ?? '本语言'} 自身，不得由他语言裁定`);
  }

  // 冻结签名
  if (pkg.frozen === true) {
    const sig = verifyLangGoldSignature(pkg);
    if (!sig.valid) errors.push(`frozen=true 但签名不符（expected=${sig.expected ?? 'null'} actual=${sig.actual.slice(0, 12)}…）：冻结 holdout 不得改动`);
    if (!pkg.splitMethod) warnings.push('frozen=true 但缺 splitMethod（切分方法留痕）');
  } else if (pkg.signature != null) {
    warnings.push('非冻结包带 signature（忽略；冻结留痕只在 frozen=true 时有意义）');
  }

  const entries = Array.isArray(pkg.entries) ? pkg.entries : [];
  stats.entries = entries.length;
  const ids = new Set();
  const rows = new Set();
  const idSpaceOpts = { idMode: opts.idMode, bands: opts.bands, otherLangIds: opts.otherLangIds };

  entries.forEach((e, i) => {
    const p = `$.entries[${i}]`;
    if (!e || typeof e !== 'object') return; // schema 已报
    if (typeof e.id === 'string') {
      if (ids.has(e.id)) errors.push(`${p}.id 重复: ${e.id}`); else ids.add(e.id);
    }
    if (e.sourceLanguage != null && e.sourceLanguage !== lang) errors.push(`${p}.sourceLanguage ${e.sourceLanguage} ≠ 包级 ${lang}（一包一语言）`);

    // 本语言定义（必需；中文可用 definitionZh 别名）
    const d = readDefinitionLang(e, lang);
    if (d.conflict) errors.push(`${p} ${d.conflict}`);
    if (d.value == null || !String(d.value).trim()) {
      errors.push(`${p}.definitionLang 缺失（本语言义项定义必需${prof?.definitionAlias ? `；中文可填 ${prof.definitionAlias}` : ''}）`);
    } else {
      const sc = checkSourceLanguageScript(definitionCoreText(d.value, lang), lang, { kind: 'definitionLang', declaredTag: e.definitionLanguage ?? null, strictLatinTag: opts.strictLatinTag });
      for (const m of sc.errors) errors.push(`${p} ${m}`);
      for (const m of sc.warnings) warnings.push(`${p} ${m}`);
      for (const g of detectForeignGloss(d.value, lang)) {
        if (g.kind === 'foreign-gloss') errors.push(`${p}.definitionLang 夹带外文括注 ${g.bracket}：本语言定义不得含他语言释义（须移除，英文括注不得作语义裁判）`);
        else if (g.kind !== 'pinyin-annotation') warnings.push(`${p}.definitionLang 括注 ${g.bracket} 属${g.kind === 'technical-tag' ? '机器坐标技术标注' : '含本语言内容的混合标注'}：不构成语义裁判，建议迁到独立技术字段（人工核）`);
      }
    }

    // 源语言原句/词形（不是译文）
    for (const [field, kind] of [['text', 'sentence'], ['surface', 'surface']]) {
      if (typeof e[field] !== 'string' || !e[field]) continue;
      const sc = checkSourceLanguageScript(e[field], lang, { kind: field, strictLatinTag: false });
      for (const m of sc.errors) errors.push(`${p} ${m}`);
    }

    // span ↔ surface 一致（UTF-16 口径，与主线 validateSenseGold 同）
    if (typeof e.text === 'string') {
      if (!spanOk(e.span, e.text.length)) errors.push(`${p}.span 非法（须 [start,end]，0≤start<end≤text.length）`);
      else if (typeof e.surface === 'string' && e.text.slice(e.span[0], e.span[1]) !== e.surface) {
        errors.push(`${p}.surface 须等于 text.slice(span)（源语言词形定位不得漂移）`);
      }
    }

    // verbatim ↔ conceptId（公理④）
    if (e.verbatim === true) {
      stats.verbatim += 1;
      if (e.conceptId !== null) errors.push(`${p} verbatim=true 时 conceptId 须为 null（正确拒答，不硬套概念）`);
    } else if (e.verbatim === false) {
      if (e.conceptId === null || e.conceptId === undefined) {
        stats.unmapped += 1;
        errors.push(`${p} verbatim=false 时 conceptId 不得为 null（未映射应标 verbatim 或 mappingStatus='unresolved'）`);
      } else stats.mapped += 1;
    }

    // 独立 ID 空间
    if (e.conceptId !== null && e.conceptId !== undefined) {
      const r = inLangIdSpace(e.conceptId, lang, idSpaceOpts);
      stats.idKinds[r.kind] = (stats.idKinds[r.kind] ?? 0) + 1;
      if (!r.ok) errors.push(`${p}.conceptId ${r.reason}`);
      else if (r.legacy) { stats.legacyIds += 1; warnings.push(`${p}.conceptId ${r.reason}`); }
    }

    // 证据（本语言来源/上下文/反例）
    const ev = e.evidence;
    if (ev && typeof ev === 'object') {
      if (ev.reviewLanguage != null && ev.reviewLanguage !== lang) errors.push(`${p}.evidence.reviewLanguage ${ev.reviewLanguage} ≠ ${lang}（评审须用本语言）`);
      const srcChk = checkEvidenceSource(ev.source, lang);
      for (const m of srcChk.errors) errors.push(`${p} ${m}`);
      for (const m of srcChk.warnings) warnings.push(`${p} ${m}`);
      if (ev.counterexample == null || (Array.isArray(ev.counterexample) && ev.counterexample.length === 0)) {
        const msg = `${p}.evidence.counterexample 缺失（后置合并 M3/M4 反例审计必需）`;
        if (opts.requireCounterexample) errors.push(msg); else warnings.push(msg);
      }
    }

    if (typeof e.text === 'string' && typeof e.surface === 'string' && typeof e.sense_key === 'string') {
      const rowKey = `${e.text}\u0000${e.surface}\u0000${e.sense_key}\u0000${JSON.stringify(e.span)}`;
      if (rows.has(rowKey)) warnings.push(`${p} 重复标注行（text+surface+sense_key+span 相同）`); else rows.add(rowKey);
    }
    if (e.polysemyDegree != null && (!isInt(e.polysemyDegree) || e.polysemyDegree < 1)) errors.push(`${p}.polysemyDegree 须为 ≥1 整数（本语言多义度，M1 用）`);
  });

  // 与候选交叉核对（稳定标识符须可追溯本语言义项定义）
  if (opts.candidates && opts.crossCheck !== false) {
    const cc = crossCheckGoldCandidates(pkg, opts.candidates, { ...opts, lang });
    for (const m of cc.errors) errors.push(m);
    for (const m of cc.warnings) warnings.push(m);
  }

  const structuralPass = errors.length === 0;
  return { ...base, valid: structuralPass, structuralPass, errors, warnings: dedupeWarnings(warnings) };
}

// ---------------------------------------------------------------------------
// 8. 语言感知校验：候选
// ---------------------------------------------------------------------------

/**
 * 校验 per-language 独立候选表（机械结构 + 本语言定义 + 独立ID空间）。
 * 兼容旧 zh 字段名 concept（→conceptId）与 definitionZh（汉语别名），归一后校验，原对象不改。
 */
export function validateLangCandidates(pkg, opts = {}) {
  const errors = [];
  const warnings = [];
  const stats = { surfaces: 0, senses: 0, verbatim: 0, unmapped: 0, idKinds: {}, legacyIds: 0 };
  const base = { semanticApproval: false, requiresHumanReview: true, lang: null, stats };
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
    return { ...base, valid: false, errors: ['candidates 须为对象（diwen-lang-candidates/1）'], warnings };
  }
  const lang = typeof pkg.sourceLanguage === 'string' ? pkg.sourceLanguage : null;
  base.lang = lang;
  const prof = profileOf(lang);
  if (!prof && !opts.allowUnknownLanguage) errors.push(`sourceLanguage 未知/缺失: ${JSON.stringify(pkg.sourceLanguage)}`);

  const norm = normalizeLangCandidates(pkg);
  // schema 校验用归一视图，但 format 兼容旧 zh 候选（diwen-zh-sense-candidates/1）→ 告警而非错误
  const legacyFormat = pkg.format === 'diwen-zh-sense-candidates/1';
  const schemaPkg = legacyFormat ? { ...norm, format: LANG_CANDIDATES_FORMAT } : norm;
  checkSchema(schemaPkg, langCandidatesSchema, '$', errors, warnings, opts);
  if (legacyFormat) warnings.push(`format=${pkg.format} 为旧中文候选格式；迁移到 ${LANG_CANDIDATES_FORMAT}（主线串行）`);
  if (pkg.semanticApproval === true) errors.push('semanticApproval 须为 false');

  for (const h of scanForbiddenKeys(pkg, lang)) {
    errors.push(`禁用枢轴字段 ${h.path}（${h.key}）：候选义项定义须为本语言，不得经他语言中介`);
  }

  const idSpaceOpts = { idMode: opts.idMode, bands: opts.bands, otherLangIds: opts.otherLangIds };
  const entries = Array.isArray(norm.entries) ? norm.entries : [];
  stats.surfaces = entries.length;
  const seenSurface = new Set();
  entries.forEach((e, i) => {
    const p = `$.entries[${i}]`;
    if (!e || typeof e !== 'object') return;
    if (typeof e.surface === 'string') {
      if (seenSurface.has(e.surface)) errors.push(`${p}.surface 重复: ${e.surface}`); else seenSurface.add(e.surface);
      const sc = checkSourceLanguageScript(e.surface, lang, { kind: 'surface' });
      for (const m of sc.errors) errors.push(`${p} ${m}`);
    }
    if (e.sourceLanguage != null && e.sourceLanguage !== lang) errors.push(`${p}.sourceLanguage ≠ 包级 ${lang}`);
    const senses = Array.isArray(e.senses) ? e.senses : [];
    const seenKey = new Set();
    senses.forEach((s, j) => {
      const sp = `${p}.senses[${j}]`;
      if (!s || typeof s !== 'object') return;
      stats.senses += 1;
      if (typeof s.sense_key === 'string') {
        if (seenKey.has(s.sense_key)) errors.push(`${sp}.sense_key 在同一 surface 内重复: ${s.sense_key}`); else seenKey.add(s.sense_key);
      }
      const d = readDefinitionLang(s, lang);
      if (d.conflict) errors.push(`${sp} ${d.conflict}`);
      if (d.value == null || !String(d.value).trim()) errors.push(`${sp}.definitionLang 缺失（每义项须有本语言定义）`);
      else {
        const sc = checkSourceLanguageScript(definitionCoreText(d.value, lang), lang, { kind: 'definitionLang', declaredTag: s.definitionLanguage ?? null, strictLatinTag: opts.strictLatinTag });
        for (const m of sc.errors) errors.push(`${sp} ${m}`);
        for (const m of sc.warnings) warnings.push(`${sp} ${m}`);
        for (const g of detectForeignGloss(d.value, lang)) {
          if (g.kind === 'foreign-gloss') errors.push(`${sp}.definitionLang 夹带外文括注 ${g.bracket}：本语言定义不得含他语言释义（须移除，英文括注不得作语义裁判）`);
          else if (g.kind !== 'pinyin-annotation') warnings.push(`${sp}.definitionLang 括注 ${g.bracket} 属${g.kind === 'technical-tag' ? '机器坐标技术标注' : '含本语言内容的混合标注'}：不构成语义裁判，建议迁到独立技术字段（人工核）`);
        }
      }
      if (s.pinyin != null) {
        if (!prof?.sinitic) warnings.push(`${sp}.pinyin 出现在非汉语候选（不要求拼音；罗马化只作技术标注，不作语义锚）`);
        else if (typeof s.pinyin !== 'string' || !s.pinyin.trim()) errors.push(`${sp}.pinyin 须为非空字符串（汉语可选字段）`);
      }
      if (s.verbatim === true) {
        stats.verbatim += 1;
        if (s.conceptId !== null && s.conceptId !== undefined) errors.push(`${sp} verbatim=true 时 conceptId 须为 null`);
      } else if (s.conceptId === null || s.conceptId === undefined) {
        stats.unmapped += 1;
        warnings.push(`${sp} 未映射候选（conceptId=null）：保留为独立候选/未解决项，不得硬套最接近的他语言概念`);
      }
      if (s.conceptId !== null && s.conceptId !== undefined) {
        const r = inLangIdSpace(s.conceptId, lang, idSpaceOpts);
        stats.idKinds[r.kind] = (stats.idKinds[r.kind] ?? 0) + 1;
        if (!r.ok) errors.push(`${sp}.conceptId ${r.reason}`);
        else if (r.legacy) { stats.legacyIds += 1; warnings.push(`${sp}.conceptId ${r.reason}`); }
      }
      if (s.source != null && typeof s.source !== 'string') errors.push(`${sp}.source 须为字符串（本语言辞书/语料来源）`);
    });
  });

  const valid = errors.length === 0;
  return { ...base, valid, errors, warnings: dedupeWarnings(warnings) };
}

// ---------------------------------------------------------------------------
// 9. gold ↔ 候选交叉核对（评测标识符可追溯本语言义项定义）
// ---------------------------------------------------------------------------

/**
 * 交叉核对：gold 的 (surface,sense_key) 必须在候选中存在本语言定义；conceptId 一致。
 * 这是"评测可用稳定标识符，但须追溯本语言义项定义"的机械落实。
 */
export function crossCheckGoldCandidates(gold, candidates, opts = {}) {
  const errors = [];
  const warnings = [];
  const lang = opts.lang ?? gold?.sourceLanguage ?? null;
  const cand = normalizeLangCandidates(candidates ?? {});
  if (cand.sourceLanguage != null && gold?.sourceLanguage != null && cand.sourceLanguage !== gold.sourceLanguage) {
    errors.push(`候选 sourceLanguage ${cand.sourceLanguage} ≠ gold sourceLanguage ${gold.sourceLanguage}（禁跨语言对照裁定）`);
  }
  const idx = new Map();
  for (const e of cand.entries ?? []) {
    const m = new Map();
    for (const s of e.senses ?? []) m.set(s.sense_key, s);
    idx.set(e.surface, m);
  }
  if (idx.size === 0) return { errors, warnings, checked: 0 };
  let checked = 0;
  for (const [i, e] of (gold?.entries ?? []).entries()) {
    const p = `$.entries[${i}]`;
    const m = idx.get(e?.surface);
    if (!m) { errors.push(`${p} surface 不在本语言候选索引: ${e?.surface}`); continue; }
    const s = m.get(e?.sense_key);
    if (!s) { errors.push(`${p} sense_key 不在本语言候选索引（评测标识符不可追溯本语言义项）: ${e?.surface}/${e?.sense_key}`); continue; }
    checked += 1;
    const d = readDefinitionLang(s, lang);
    if (d.value == null || !String(d.value).trim()) errors.push(`${p} 候选义项缺本语言定义，gold 标识符无真值锚: ${e?.surface}/${e?.sense_key}`);
    const goldDef = readDefinitionLang(e, lang);
    if (goldDef.value != null && d.value != null && goldDef.value.trim() !== d.value.trim()) {
      warnings.push(`${p} gold 与候选的本语言定义文本不一致（须同一义项定义；人工核）: ${e?.surface}/${e?.sense_key}`);
    }
    const candId = s.conceptId === undefined ? null : s.conceptId;
    const goldId = e.conceptId === undefined ? null : e.conceptId;
    if (candId !== goldId) errors.push(`${p}.conceptId 与本语言候选不一致: gold=${JSON.stringify(goldId)} cand=${JSON.stringify(candId)}`);
  }
  return { errors, warnings, checked };
}

// ---------------------------------------------------------------------------
// 10. 坐标结构键（后置合并用；与主线 semanticKeyOf 同算法骨架，语义成分换成本语言定义条件）
// ---------------------------------------------------------------------------

export { canonicalJson, mainlineSemanticKeyOf };
export const SEM_SEP = '\u0001';
export const COND_SEP = '\u0002';

/** NFC + 去首尾空白 + 折叠内部空白（不改大小写、不删标点：避免抹掉有意义差异）。 */
export function normalizeCondition(s) {
  return String(s ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
}

/** 本语言语义条件集合（优先 semanticConditions；退化到 definitionLang 全文）。 */
export function semanticConditionsOf(sense) {
  const explicit = Array.isArray(sense?.semanticConditions) ? sense.semanticConditions.filter((x) => typeof x === 'string' && x.trim()) : [];
  if (explicit.length) return { conditions: [...new Set(explicit.map(normalizeCondition))].sort(), basis: 'semanticConditions' };
  const d = sense?.definitionLang ?? sense?.definitionZh ?? null;
  if (typeof d === 'string' && d.trim()) return { conditions: [normalizeCondition(d)], basis: 'definitionLang' };
  return { conditions: [], basis: 'none' };
}

/**
 * 语言中立**结构**条件 token 判定（机器词汇，非自然语言文本）。
 * 合法形态：NSM 原语 id / BFO 节点 / `role:type` 论元结构 / `feat:<tag>` 语义特征标记。
 * 每语言由**自身**定义独立归纳出这些 token（Φ_L），故跨语言恒等可逐点核对；
 * 自然语言定义文本本身不可跨语言字面比较（那会变成翻译裁判）。
 */
export function isStructuralCondition(tok) {
  const t = normalizeCondition(tok);
  if (!t) return false;
  if (NSM_BY_ID[t]) return true;
  if (BFO[t]) return true;
  if (/^[CLSTVXMKN]:(?:[A-Za-z]+|Any)$/.test(t)) {
    const type = t.slice(2);
    return type === 'Any' || Boolean(BFO[type]);
  }
  return /^feat:[a-z0-9][a-z0-9_.-]{0,63}$/.test(t);
}

/** 取结构条件（全部 token 须语言中立）；返回 {conditions, structural, rejected}。 */
export function structuralConditionsOf(sense) {
  const { conditions, basis } = semanticConditionsOf(sense);
  if (basis !== 'semanticConditions') return { conditions: [], structural: false, rejected: [], basis };
  const rejected = conditions.filter((t) => !isStructuralCondition(t));
  const good = conditions.filter((t) => isStructuralCondition(t));
  return { conditions: good, structural: rejected.length === 0 && good.length > 0, rejected, basis };
}

/**
 * 语言无关**结构**坐标键：本语言语义条件（结构 token）+ field + bfo_type + nsm 集合 + place 有序 role:type。
 * 与主线 semanticKeyOf 的差别：语义成分不是 lemma_zh（中文锚），而是该语言自己归纳的结构条件；
 *   且**不含 surface/拼写/lemma_en/旧ID**——防"译词相同/拼写相似/旧坐标相同"式合并。
 * 恒等（≡）是等价关系；禁阈值相似度（非传递，链式漂移）。
 * basis='definition-text' 时 key 只可用于**同语言内**去重，跨语言恒等不成立（自然语言文本不可字面对照）。
 */
export function langSemanticKeyOf(concept) {
  const c = concept ?? {};
  const { conditions, basis } = semanticConditionsOf(c);
  if (!conditions.length) return { key: null, basis: 'none', structural: false, components: null };
  const st = structuralConditionsOf(c);
  const nsm = [...new Set((Array.isArray(c.nsm) ? c.nsm : []).filter((x) => typeof x === 'string'))].sort();
  const place = (Array.isArray(c.place) ? c.place : []).map((p) => `${p?.role}:${p?.type}`).join('|');
  const components = { conditions, field: c.field ?? '', bfo_type: c.bfo_type ?? '', nsm, place };
  return {
    key: [conditions.join(COND_SEP), components.field, components.bfo_type, nsm.join(','), place].join(SEM_SEP),
    basis: st.structural ? 'structural-conditions' : (basis === 'semanticConditions' ? 'mixed-conditions' : 'definition-text'),
    structural: st.structural,
    rejectedConditions: st.rejected,
    components,
  };
}

/** 坐标合法性（BFO 节点 / NSM 原语 / place 角色）——枚举从 src/core/constants.js 只读引入，不硬编码。 */
export function checkCoordinate(c, pathStr = '$') {
  const errors = [];
  if (typeof c?.field !== 'string' || !c.field) errors.push(`${pathStr}.field 缺失`);
  if (!c?.bfo_type || !BFO[c.bfo_type]) errors.push(`${pathStr}.bfo_type 非法: ${JSON.stringify(c?.bfo_type)}`);
  if (!Array.isArray(c?.place) || c.place.length === 0) errors.push(`${pathStr}.place 须为非空数组`);
  else c.place.forEach((pl, j) => {
    if (!/^[CLSTVXMKN]$/.test(pl?.role ?? '')) errors.push(`${pathStr}.place[${j}].role 非法: ${JSON.stringify(pl?.role)}`);
    if (!pl?.type || (!BFO[pl.type] && pl.type !== 'Any')) errors.push(`${pathStr}.place[${j}].type 非法: ${JSON.stringify(pl?.type)}`);
  });
  if (c?.nsm != null) {
    if (!Array.isArray(c.nsm)) errors.push(`${pathStr}.nsm 须为数组`);
    else c.nsm.forEach((n) => { if (!NSM_BY_ID[n]) errors.push(`${pathStr}.nsm 含未知原语: ${JSON.stringify(n)}`); });
  }
  return { valid: errors.length === 0, errors };
}

/** 框架自检入口（node 直接运行则打印登记摘要；不写盘、不读 data/）。 */
export function frameworkSummary() {
  return {
    role: '全27语言独立映射框架 draft（schema/校验），只做机械结构校验',
    formats: [LANG_GOLD_FORMAT, LANG_CANDIDATES_FORMAT],
    languages: KNOWN_LANGUAGES.length,
    active: ACTIVE_LANGUAGES,
    idSpace: { recommended: 'namespaced <lang>:<local>', alternative: 'per-language numeric band（主线分配，checkIdBandPlan 校验互斥）', legacyBaseIds: '只作后置合并候选，不提前共享' },
    semanticApproval: false,
    requiresHumanReview: true,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(frameworkSummary(), null, 2));
}