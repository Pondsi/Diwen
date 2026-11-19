// 无枢轴校验 harness（DRAFT）—— 机械断言"某语言映射路径语言独立"
//
// 规范：docs/LANGUAGE-INDEPENDENT-MAPPING.md §一/§三/§五。
// 用途：①某语言启用前的门禁（requireTrace=true + concepts）②回归（每次数据/映射改动后重跑）。
//
// 四条不变量（全部机械可判定，不依赖语义判断）：
//   ① 不读 lemma_en（或任何他语言 lemma/gloss/定义）作语义裁判：字段深度扫描 + 轨迹 inputs/reads/matchedOn/decisionBasis/mode 检查
//   ② 不复用其他语言 conceptId：ID 命名空间/段归属 + 跨语言 ID 注册表碰撞检测
//   ③ gold/候选 definition 为本语言：definitionLang 必需 + 字符集家族检查 + definitionLanguage 声明一致 + 禁非汉语 definitionZh
//   ④ 独立 ID 空间隔离：同一 ID 不得被 >1 语言占用；轨迹 idSpace 声明须 === lang；禁 pre-merge 共享/等同链接
//
// 诚实边界：机械检查是**必要非充分**。拉丁字母语言（en/de/fr/…）无法用字符集区分，
//   须 definitionLanguage 声明 + 本语言来源证据 + 标注者签署（ITA α）；结构通过 ≠ 语义正确。
//   本 harness 不做任何语言映射，不冒充语义批准（semanticApproval 恒 false）。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  KNOWN_LANGUAGES, ACTIVE_LANGUAGES, profileOf, scanForbiddenKeys, readDefinitionLang,
  checkSourceLanguageScript, parseConceptId, inLangIdSpace, verifyLangGoldSignature, definitionCoreText,
  validateLangGold, validateLangCandidates, normalizeLangCandidates, langConceptId, dedupeWarnings,
} from './lang-data-schema.js';

/** 轨迹步骤合法类别（'translate' 不在其中：翻译中介步骤一律违规）。 */
export const ALLOWED_TRACE_KINDS = Object.freeze([
  'segment', 'sense-induction', 'definition', 'coordinate', 'review', 'eval', 'verbatim-refusal', 'annotate',
]);

/** 合法裁定依据：只能是本语言自身的语义/语法/语料/母语者评审，或机器坐标层。 */
export const ALLOWED_DECISION_BASIS = Object.freeze([
  'source-language-definition', 'source-language-corpus', 'source-language-grammar',
  'source-language-collocation', 'native-speaker-review', 'diwen-coordinate', 'verbatim-axiom4',
]);

/** 禁止的裁定依据（他语言裁判/翻译/模型投票/旧坐标）。 */
export const FORBIDDEN_DECISION_BASIS = Object.freeze([
  'lemma_en', 'english-lemma', 'english-gloss', 'translation', 'translation-match', 'pivot',
  'cross-language-id', 'legacy-id', 'shared-concept', 'model-vote', 'spelling-similarity', 'threshold-similarity',
]);

/** 禁止的映射模式：legacy = 英文 lemma 查表（旧枢轴实现）；pivot/translated 显式中介。 */
export const FORBIDDEN_MODES = Object.freeze(['legacy', 'pivot', 'translated', 'en-pivot', 'interlingua']);

/** 机器层语言标记（迪文坐标层本身语言中立，不算他语言中介）。 */
export const MACHINE_LAYER = 'diwen';

const OTHER_LANG_DEF_RE = /^definition_?([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/;
const OTHER_LANG_LEMMA_RE = /^lemma_?([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/;
const OTHER_LANG_GLOSS_RE = /^gloss_?([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/;

function violation(code, pathStr, message, evidence = null) {
  return { code, severity: 'error', path: pathStr, message, evidence };
}

/** 判断字段名是否"他语言语义锚"（lemma_xx / definitionXx / gloss_xx，xx ≠ 本语言）。 */
export function foreignAnchorKey(key, lang) {
  const sinitic = profileOf(lang)?.sinitic === true;
  for (const re of [OTHER_LANG_DEF_RE, OTHER_LANG_LEMMA_RE, OTHER_LANG_GLOSS_RE]) {
    const m = re.exec(key);
    if (!m) continue;
    const tag = m[1].toLowerCase();
    const self = String(lang ?? '').toLowerCase();
    if (tag === self) continue;
    if (sinitic && tag === 'zh' && re === OTHER_LANG_DEF_RE) continue; // 汉语 definitionZh 别名合法
    if (re === OTHER_LANG_LEMMA_RE && tag === 'zh' && self === 'zh') continue;
    return { key, foreignLang: tag };
  }
  // lemma_en 对任何语言（含 en 自身的旧 legacy 裁判路径）都按禁用字段处理：英语无规范名特权
  if (/^lemma_?en$/i.test(key)) return { key, foreignLang: 'en' };
  return null;
}

/** 深度扫描他语言锚字段（比 scanForbiddenKeys 更宽：覆盖 lemma_<lang>/definition<Lang>/gloss_<lang>）。 */
export function scanForeignAnchors(value, lang, basePath = '$') {
  const hits = [];
  const walk = (v, p) => {
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${p}[${i}]`)); return; }
    if (!v || typeof v !== 'object') return;
    for (const k of Object.keys(v)) {
      const f = foreignAnchorKey(k, lang);
      if (f) hits.push({ path: `${p}.${k}`, key: k, foreignLang: f.foreignLang, value: v[k] });
      walk(v[k], `${p}.${k}`);
    }
  };
  walk(value, basePath);
  return hits;
}

/** 收集一个语言包内出现的全部 conceptId（gold + 候选 + 概念表）。 */
export function collectLangIds(lang, { gold = null, candidates = null, concepts = null } = {}) {
  const ids = new Set();
  const add = (id) => { if (id !== null && id !== undefined) ids.add(id); };
  for (const e of gold?.entries ?? []) add(e?.conceptId);
  const cand = candidates ? normalizeLangCandidates(candidates) : null;
  for (const e of cand?.entries ?? []) for (const s of e?.senses ?? []) add(s?.conceptId);
  for (const c of concepts ?? []) add(c?.id);
  return ids;
}

/**
 * 跨语言 ID 注册表：Map<rawId, Set<lang>>。用于不变量④（同一 ID 不得被多语言占用）。
 * @param {{lang:string, gold?:object, candidates?:object, concepts?:object[]}[]} packages
 */
export function buildIdRegistry(packages = []) {
  const reg = new Map();
  for (const p of packages) {
    if (!p?.lang) continue;
    for (const id of collectLangIds(p.lang, p)) {
      if (!reg.has(id)) reg.set(id, new Set());
      reg.get(id).add(p.lang);
    }
  }
  return reg;
}

/** 归一注册表为 Map<id, Set<lang>>（接受 Map<id,lang> / Map<id,Set> / 普通对象）。 */
function normalizeRegistry(reg) {
  if (!reg) return new Map();
  if (reg instanceof Map) {
    const out = new Map();
    for (const [k, v] of reg) out.set(k, v instanceof Set ? v : new Set([v]));
    return out;
  }
  if (typeof reg === 'object') {
    const out = new Map();
    for (const [k, v] of Object.entries(reg)) out.set(k, v instanceof Set ? v : new Set(Array.isArray(v) ? v : [v]));
    return out;
  }
  return new Map();
}

/**
 * 审计某语言映射路径的语言独立性（无枢轴）。
 *
 * @param {string} lang 源语言（如 'ja'；英语 'en' 只是普通语言之一，无特权）
 * @param {object} input
 *   {gold, candidates, mappingTrace, concepts, idRegistry, otherLangIds, opts}
 *   - gold: diwen-lang-gold/1（本语言独立 gold）
 *   - candidates: diwen-lang-candidates/1（本语言候选；旧 zh 格式兼容读入）
 *   - mappingTrace: {lang, mode, anchorLanguage, pivot, idSpace, steps:[{kind,lang,inputs,reads,matchedOn,decisionBasis,outputConceptId}], evaluations:[...]}
 *   - concepts: 本语言独立概念表 [{id:'<lang>:<local>', field, bfo_type, nsm, place, definitionLang}]
 *   - idRegistry: 跨语言 ID 注册表（buildIdRegistry 产出）
 *   - opts: {idMode, bands, requireTrace, strictLatinTag, allowUnknownLanguage, legacyCompat}
 * @returns {{passed:boolean, violations:object[], warnings:string[], checks:object, lang:string, semanticApproval:false, requiresHumanReview:true}}
 */
export function auditLanguageIndependence(lang, input = {}) {
  const opts = input.opts ?? {};
  const { gold = null, candidates = null, mappingTrace = null, concepts = null } = input;
  const violations = [];
  const warnings = [];
  const checks = {};
  const idSpaceOpts = { idMode: opts.idMode, bands: opts.bands, otherLangIds: input.otherLangIds ?? null };
  const registry = normalizeRegistry(input.idRegistry);
  const prof = profileOf(lang);

  if (!prof && !opts.allowUnknownLanguage) {
    violations.push(violation('UNKNOWN_LANGUAGE', '$.lang', `未登记语言 ${JSON.stringify(lang)}（框架登记 ${KNOWN_LANGUAGES.length} 语言）`));
  }
  if (gold && gold.sourceLanguage != null && gold.sourceLanguage !== lang) {
    violations.push(violation('LANG_MISMATCH', '$.gold.sourceLanguage', `gold.sourceLanguage ${gold.sourceLanguage} ≠ 审计语言 ${lang}`));
  }
  if (candidates && candidates.sourceLanguage != null && candidates.sourceLanguage !== lang) {
    violations.push(violation('LANG_MISMATCH', '$.candidates.sourceLanguage', `candidates.sourceLanguage ${candidates.sourceLanguage} ≠ 审计语言 ${lang}`));
  }

  // ── 不变量①-a：禁用枢轴字段（gold/候选/轨迹/概念表全树扫描）
  const pivotHits = [];
  for (const [name, doc] of [['gold', gold], ['candidates', candidates], ['mappingTrace', mappingTrace], ['concepts', concepts]]) {
    if (!doc) continue;
    for (const h of scanForbiddenKeys(doc, lang, `$.${name}`)) {
      pivotHits.push(h);
      violations.push(violation('PIVOT_FIELD', h.path, `禁用枢轴字段 ${h.key}：语义权威须来自 ${lang} 自身（技术字段拉丁字母合法，他语言裁判字段不合法）`, { value: typeof h.value === 'string' ? h.value.slice(0, 80) : h.value }));
    }
    for (const h of scanForeignAnchors(doc, lang, `$.${name}`)) {
      if (pivotHits.some((x) => x.path === h.path)) continue;
      violations.push(violation('FOREIGN_ANCHOR_FIELD', h.path, `他语言锚字段 ${h.key}（${h.foreignLang}）：不得用 ${h.foreignLang} 词项/释义裁定 ${lang} 语义`));
    }
  }
  checks.pivotFields = { passed: pivotHits.length === 0, hits: pivotHits.length };

  // ── 不变量③：本语言定义（gold + 候选）+ 原句/词形字符集
  const defProblems = [];
  const goldDefCheck = (entries, label) => {
    (entries ?? []).forEach((e, i) => {
      const d = readDefinitionLang(e, lang);
      const p = `$.${label}[${i}]`;
      if (d.conflict) { defProblems.push(p); violations.push(violation('DEFINITION_NOT_SOURCE_LANG', p, d.conflict)); }
      if (d.value == null || !String(d.value).trim()) {
        defProblems.push(p);
        violations.push(violation('DEFINITION_MISSING', p, `缺本语言义项定义 definitionLang（${lang}）：评测标识符无本语言真值锚`));
        return;
      }
      const sc = checkSourceLanguageScript(definitionCoreText(d.value, lang), lang, { kind: 'definitionLang', declaredTag: e.definitionLanguage ?? null, strictLatinTag: opts.strictLatinTag });
      for (const m of sc.errors) { defProblems.push(p); violations.push(violation('DEFINITION_NOT_SOURCE_LANG', `${p}.definitionLang`, m)); }
      for (const m of sc.warnings) warnings.push(`${p} ${m}`);
      for (const field of ['text', 'surface']) {
        if (typeof e[field] !== 'string' || !e[field]) continue;
        const s2 = checkSourceLanguageScript(e[field], lang, { kind: field });
        for (const m of s2.errors) violations.push(violation('TEXT_NOT_SOURCE_LANG', `${p}.${field}`, m));
      }
    });
  };
  goldDefCheck(gold?.entries, 'gold.entries');
  const normCand = candidates ? normalizeLangCandidates(candidates) : null;
  (normCand?.entries ?? []).forEach((e, i) => {
    (e.senses ?? []).forEach((s, j) => {
      const p = `$.candidates.entries[${i}].senses[${j}]`;
      const d = readDefinitionLang(s, lang);
      if (d.conflict) { defProblems.push(p); violations.push(violation('DEFINITION_NOT_SOURCE_LANG', p, d.conflict)); }
      if (d.value == null || !String(d.value).trim()) {
        defProblems.push(p); violations.push(violation('DEFINITION_MISSING', p, '候选义项缺本语言定义 definitionLang'));
        return;
      }
      const sc = checkSourceLanguageScript(definitionCoreText(d.value, lang), lang, { kind: 'definitionLang', declaredTag: s.definitionLanguage ?? null, strictLatinTag: opts.strictLatinTag });
      for (const m of sc.errors) { defProblems.push(p); violations.push(violation('DEFINITION_NOT_SOURCE_LANG', `${p}.definitionLang`, m)); }
      for (const m of sc.warnings) warnings.push(`${p} ${m}`);
    });
  });
  checks.definitionSourceLang = { passed: defProblems.length === 0, problems: defProblems.length };

  // ── 不变量②+④：conceptId 归属本语言独立 ID 空间 + 跨语言碰撞
  const idProblems = [];
  const usedIds = collectLangIds(lang, { gold, candidates, concepts });
  for (const id of usedIds) {
    const r = inLangIdSpace(id, lang, idSpaceOpts);
    if (!r.ok) {
      idProblems.push(id);
      violations.push(violation('CROSS_LANG_ID', '$.conceptId', r.reason, { id }));
    } else if (r.legacy) {
      warnings.push(`conceptId ${JSON.stringify(id)}：${r.reason}`);
    }
    const owners = registry.get(id);
    if (owners && owners.size > 1) {
      idProblems.push(id);
      violations.push(violation('ID_SPACE_COLLISION', '$.conceptId', `ID ${JSON.stringify(id)} 被多语言占用 [${[...owners].join(', ')}]：独立 ID 空间必须隔离，不提前共享`, { id, owners: [...owners] }));
    } else if (owners && owners.size === 1 && !owners.has(lang)) {
      idProblems.push(id);
      violations.push(violation('CROSS_LANG_ID', '$.conceptId', `ID ${JSON.stringify(id)} 注册为语言 ${[...owners][0]} 所有，${lang} 不得复用`, { id }));
    }
    const parsed = parseConceptId(id);
    if (parsed.kind === 'namespaced' && parsed.lang !== lang) {
      // inLangIdSpace 已报，这里不重复
    }
  }
  // 概念表引用完整性（若提供）：gold/候选引用的 ID 必须存在于本语言概念表
  if (Array.isArray(concepts) && concepts.length) {
    const conceptIds = new Set(concepts.map((c) => c?.id));
    for (const c of concepts) {
      const r = inLangIdSpace(c?.id, lang, idSpaceOpts);
      if (!r.ok) violations.push(violation('CROSS_LANG_ID', '$.concepts.id', r.reason, { id: c?.id }));
    }
    for (const e of gold?.entries ?? []) {
      if (e?.conceptId == null) continue;
      if (!conceptIds.has(e.conceptId)) violations.push(violation('ID_NOT_IN_LANG_CONCEPTS', '$.gold.entries.conceptId', `conceptId ${JSON.stringify(e.conceptId)} 不在本语言概念表（引用完整性）`));
    }
  }
  checks.idSpaceIsolation = { passed: idProblems.length === 0, problems: idProblems.length, idsChecked: usedIds.size };

  // ── 不变量①-b：映射轨迹无枢轴依赖
  const traceProblems = [];
  if (!mappingTrace) {
    const msg = `缺 mappingTrace：无法机械证明映射路径无枢轴（启用前门禁须 requireTrace=true 并提供轨迹）`;
    if (opts.requireTrace) { traceProblems.push('missing'); violations.push(violation('TRACE_MISSING', '$.mappingTrace', msg)); }
    else warnings.push(msg);
  } else {
    const t = mappingTrace;
    const tp = '$.mappingTrace';
    if (t.lang != null && t.lang !== lang) { traceProblems.push('lang'); violations.push(violation('PIVOT_TRACE_LANG', `${tp}.lang`, `轨迹语言 ${t.lang} ≠ ${lang}`)); }
    if (t.anchorLanguage != null && t.anchorLanguage !== lang) {
      traceProblems.push('anchor');
      violations.push(violation('PIVOT_ANCHOR', `${tp}.anchorLanguage`, `锚点语言 ${t.anchorLanguage} ≠ ${lang}：语言本身就是锚点，禁任何枢轴语言`));
    }
    if (t.pivot != null && t.pivot !== false) {
      traceProblems.push('pivot');
      violations.push(violation('PIVOT_ANCHOR', `${tp}.pivot`, `显式枢轴 ${JSON.stringify(t.pivot)}：禁止 源语言→他语言→迪文 中介流程`));
    }
    if (t.idSpace != null && t.idSpace !== lang) {
      traceProblems.push('idSpace');
      violations.push(violation('ID_SPACE_NOT_ISOLATED', `${tp}.idSpace`, `轨迹声明 ID 空间 ${t.idSpace} ≠ ${lang}（独立 ID 空间隔离）`));
    }
    if (typeof t.mode === 'string' && FORBIDDEN_MODES.includes(t.mode)) {
      if (t.mode === 'legacy' && lang === 'en') {
        warnings.push(`${tp}.mode='legacy'：英语自身 lemma 匹配不构成枢轴，但旧 legacy 路径含跨语言共享ID/英文裁判遗留，须迁移到 en-independent（待审旧实现）`);
      } else {
        traceProblems.push('mode');
        violations.push(violation('PIVOT_MODE', `${tp}.mode`, `映射模式 ${t.mode} 属枢轴/英文 lemma 查表路径（${lang} 须走本语言独立模式）`));
      }
    }
    if (t.via != null || (t.bridgeLanguage != null && t.bridgeLanguage !== lang)) {
      traceProblems.push('via');
      violations.push(violation('PIVOT_TRACE_STEP', `${tp}.via`, `中介语言声明 ${JSON.stringify(t.via ?? t.bridgeLanguage)}：禁止`));
    }
    const steps = Array.isArray(t.steps) ? t.steps : [];
    if (!steps.length) warnings.push(`${tp}.steps 为空：轨迹无步骤留痕，无法逐点核对无枢轴`);
    steps.forEach((s, i) => {
      const sp = `${tp}.steps[${i}]`;
      if (!s || typeof s !== 'object') { traceProblems.push(sp); violations.push(violation('PIVOT_TRACE_STEP', sp, '轨迹步骤须为对象')); return; }
      if (s.lang != null && s.lang !== lang && s.lang !== MACHINE_LAYER) {
        traceProblems.push(sp);
        violations.push(violation('PIVOT_TRACE_STEP', `${sp}.lang`, `步骤语言 ${s.lang} ∉ {${lang}, ${MACHINE_LAYER}}：映射路径经他语言中介`));
      }
      if (s.kind != null && !ALLOWED_TRACE_KINDS.includes(s.kind)) {
        traceProblems.push(sp);
        violations.push(violation('PIVOT_TRACE_STEP', `${sp}.kind`, `非法步骤类别 ${s.kind}（允许 ${ALLOWED_TRACE_KINDS.join('/')}；翻译中介不在其中）`));
      }
      for (const field of ['inputs', 'reads', 'fields']) {
        const arr = Array.isArray(s[field]) ? s[field] : [];
        for (const name of arr) {
          if (typeof name !== 'string') continue;
          if (/^lemma_?en$/i.test(name) || FORBIDDEN_DECISION_BASIS.includes(name)) {
            traceProblems.push(sp);
            violations.push(violation('PIVOT_INPUT', `${sp}.${field}`, `步骤读取他语言裁判字段/依据 ${name}（不变量①：不读 lemma_en 作语义裁判）`));
          }
          const f = foreignAnchorKey(name, lang);
          if (f) {
            traceProblems.push(sp);
            violations.push(violation('PIVOT_INPUT', `${sp}.${field}`, `步骤读取他语言锚 ${name}（${f.foreignLang}）`));
          }
        }
      }
      if (s.matchedOn != null) {
        const mo = String(s.matchedOn);
        if (/^lemma_?en$/i.test(mo) || mo === 'en' || mo === 'translation' || foreignAnchorKey(mo, lang)) {
          traceProblems.push(sp);
          violations.push(violation('PIVOT_MATCH_BASIS', `${sp}.matchedOn`, `匹配依据 ${mo} 属他语言裁判（须本语言 definitionLang/surface/坐标）`));
        }
      }
      if (s.decisionBasis != null) {
        const bases = Array.isArray(s.decisionBasis) ? s.decisionBasis : [s.decisionBasis];
        for (const b of bases) {
          if (FORBIDDEN_DECISION_BASIS.includes(b) || !ALLOWED_DECISION_BASIS.includes(b)) {
            traceProblems.push(sp);
            violations.push(violation('PIVOT_DECISION_BASIS', `${sp}.decisionBasis`, `裁定依据 ${JSON.stringify(b)} 非法（允许：${ALLOWED_DECISION_BASIS.join('/')}）`));
          }
        }
      }
      if (s.outputConceptId != null) {
        const r = inLangIdSpace(s.outputConceptId, lang, idSpaceOpts);
        if (!r.ok) { traceProblems.push(sp); violations.push(violation('CROSS_LANG_ID', `${sp}.outputConceptId`, r.reason, { id: s.outputConceptId })); }
        else if (r.legacy) warnings.push(`${sp}.outputConceptId ${r.reason}`);
        const owners = registry.get(s.outputConceptId);
        if (owners && (owners.size > 1 || !owners.has(lang))) {
          traceProblems.push(sp);
          violations.push(violation('ID_SPACE_COLLISION', `${sp}.outputConceptId`, `轨迹输出 ID ${JSON.stringify(s.outputConceptId)} 被多语言占用或属他语言`, { owners: owners ? [...owners] : [] }));
        }
      }
      if (s.equivalentTo != null || s.sharedWith != null) {
        traceProblems.push(sp);
        violations.push(violation('PREMERGE_SHARED_ID', sp, `独立映射阶段不得声明跨语言等同/共享（${JSON.stringify(s.equivalentTo ?? s.sharedWith)}）：合并是后置 overlay，须过 post-merge-gate`));
      }
    });
    for (const [i, ev] of (Array.isArray(t.evaluations) ? t.evaluations : []).entries()) {
      const ep = `${tp}.evaluations[${i}]`;
      if (ev?.basis != null && !ALLOWED_DECISION_BASIS.includes(ev.basis)) {
        traceProblems.push(ep);
        violations.push(violation('PIVOT_EVAL_BASIS', `${ep}.basis`, `评测真值依据 ${JSON.stringify(ev.basis)} 非法：评测可用稳定标识符，但须追溯本语言义项定义，不能把英文词当真值裁判`));
      }
      if (ev?.truthFrom != null && ev.truthFrom !== lang && ev.truthFrom !== MACHINE_LAYER) {
        traceProblems.push(ep);
        violations.push(violation('PIVOT_EVAL_BASIS', `${ep}.truthFrom`, `评测真值来自 ${ev.truthFrom}（须 ${lang} 自身义项定义）`));
      }
    }
  }
  checks.traceNoPivot = { passed: traceProblems.length === 0, problems: traceProblems.length };

  // ── 评测标识符可追溯本语言义项定义（gold.sense_key → 候选 definitionLang）
  let traceability = { passed: true, checked: 0 };
  if (gold && normCand) {
    const idx = new Map();
    for (const e of normCand.entries ?? []) {
      const m = new Map();
      for (const s of e.senses ?? []) m.set(s.sense_key, s);
      idx.set(e.surface, m);
    }
    let bad = 0;
    let checked = 0;
    for (const [i, e] of (gold.entries ?? []).entries()) {
      const s = idx.get(e?.surface)?.get(e?.sense_key);
      if (!s) {
        bad += 1;
        violations.push(violation('EVAL_ID_UNTRACEABLE', `$.gold.entries[${i}]`, `sense_key ${e?.surface}/${e?.sense_key} 无本语言候选义项定义可追溯（稳定标识符不得脱离本语言定义）`));
        continue;
      }
      checked += 1;
      const d = readDefinitionLang(s, lang);
      if (d.value == null || !String(d.value).trim()) {
        bad += 1;
        violations.push(violation('EVAL_ID_UNTRACEABLE', `$.gold.entries[${i}]`, `候选义项缺本语言定义，标识符无真值锚`));
      }
    }
    traceability = { passed: bad === 0, checked, problems: bad };
  }
  checks.evalTraceability = traceability;

  // ── 结构 schema（汇总为单条违规，明细进 warnings 便于定位）
  let goldValid = null;
  let candValid = null;
  if (gold) {
    const v = validateLangGold(gold, { ...opts, idMode: opts.idMode, bands: opts.bands, otherLangIds: input.otherLangIds ?? null, crossCheck: false });
    goldValid = v.valid;
    if (!v.valid) {
      violations.push(violation('GOLD_SCHEMA_INVALID', '$.gold', `本语言 gold 结构校验失败 ${v.errors.length} 项`, { errors: v.errors.slice(0, 40) }));
      for (const e of v.errors.slice(0, 40)) warnings.push(`gold: ${e}`);
    }
    for (const w of v.warnings) warnings.push(`gold: ${w}`);
    if (gold.frozen === true) {
      const sig = verifyLangGoldSignature(gold);
      if (!sig.valid) violations.push(violation('FROZEN_SIGNATURE_DRIFT', '$.gold.signature', `冻结 gold 签名不符（防篡改留痕）：expected=${sig.expected} actual=${sig.actual}`));
    }
  }
  if (candidates) {
    const v = validateLangCandidates(candidates, { ...opts, idMode: opts.idMode, bands: opts.bands, otherLangIds: input.otherLangIds ?? null });
    candValid = v.valid;
    if (!v.valid) {
      violations.push(violation('CANDIDATES_SCHEMA_INVALID', '$.candidates', `本语言候选结构校验失败 ${v.errors.length} 项`, { errors: v.errors.slice(0, 40) }));
      for (const e of v.errors.slice(0, 40)) warnings.push(`candidates: ${e}`);
    }
    for (const w of v.warnings) warnings.push(`candidates: ${w}`);
  }
  checks.schema = { passed: goldValid !== false && candValid !== false, gold: goldValid, candidates: candValid };

  return {
    passed: violations.length === 0,
    violations,
    warnings: dedupeWarnings(warnings),
    checks,
    lang,
    active: ACTIVE_LANGUAGES.includes(lang),
    semanticApproval: false,
    requiresHumanReview: true,
    invariants: {
      noLemmaEnAdjudication: checks.pivotFields.passed && checks.traceNoPivot.passed,
      noCrossLangConceptIdReuse: checks.idSpaceIsolation.passed,
      definitionInSourceLanguage: checks.definitionSourceLang.passed,
      idSpaceIsolation: checks.idSpaceIsolation.passed && checks.traceNoPivot.passed,
    },
  };
}

/** 门禁式断言：不通过则抛错（供 CI / 启用前门禁调用）。 */
export function assertLanguageIndependence(lang, input = {}) {
  const r = auditLanguageIndependence(lang, input);
  if (!r.passed) {
    const err = new Error(`语言独立性审计失败（${lang}）：${r.violations.length} 项违规\n` + r.violations.slice(0, 20).map((v) => `  - [${v.code}] ${v.path}: ${v.message}`).join('\n'));
    err.audit = r;
    throw err;
  }
  return r;
}

/** 批量审计（每语言独立；跨语言 ID 注册表统一构建以检测碰撞）。 */
export function auditAllLanguages(packages = [], opts = {}) {
  const idRegistry = buildIdRegistry(packages);
  const results = packages.map((p) => ({
    lang: p.lang,
    ...auditLanguageIndependence(p.lang, { ...p, idRegistry, opts: { ...opts, ...(p.opts ?? {}) } }),
  }));
  return {
    passed: results.every((r) => r.passed),
    languages: results.length,
    idRegistrySize: idRegistry.size,
    collisions: [...idRegistry.entries()].filter(([, s]) => s.size > 1).map(([id, s]) => ({ id, langs: [...s] })),
    results,
    semanticApproval: false,
  };
}

// ---------------------------------------------------------------------------
// CLI（只读；供启用前门禁 + 回归）
//   node tmp/goal-work/lang-framework/no-pivot-harness.js --lang ja \
//     --gold path.json --candidates path.json --trace path.json --concepts path.json \
//     [--id-mode namespaced|band|legacy-compat] [--require-trace] [--strict-latin-tag]
// ---------------------------------------------------------------------------
function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }

function parseArgs(argv) {
  const out = { opts: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--lang') out.lang = next();
    else if (a === '--gold') out.gold = readJson(next());
    else if (a === '--candidates') out.candidates = readJson(next());
    else if (a === '--trace') out.mappingTrace = readJson(next());
    else if (a === '--concepts') out.concepts = readJson(next());
    else if (a === '--id-mode') out.opts.idMode = next();
    else if (a === '--bands') out.opts.bands = readJson(next());
    else if (a === '--require-trace') out.opts.requireTrace = true;
    else if (a === '--strict-latin-tag') out.opts.strictLatinTag = true;
    else if (a === '--registry') out.idRegistry = readJson(next());
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.lang) {
    console.log('用法: node no-pivot-harness.js --lang <lang> [--gold f] [--candidates f] [--trace f] [--concepts f] [--id-mode m] [--require-trace] [--strict-latin-tag] [--registry f]');
    console.log(`登记语言(${KNOWN_LANGUAGES.length}): ${KNOWN_LANGUAGES.join(' ')}；当前活跃: ${ACTIVE_LANGUAGES.join(' ')}`);
    console.log(`示例（本语言独立ID）: ${langConceptId('ja', '000001')}`);
    process.exit(args.help ? 0 : 2);
  }
  const r = auditLanguageIndependence(args.lang, args);
  console.log(JSON.stringify({
    lang: r.lang, passed: r.passed, invariants: r.invariants, checks: r.checks,
    violations: r.violations, warningCount: r.warnings.length, warnings: r.warnings.slice(0, 20),
    semanticApproval: false, requiresHumanReview: true,
  }, null, 2));
  process.exit(r.passed ? 0 : 1);
}