// 后置合并门禁（DRAFT）—— 跨语言概念合并的**后置 overlay** 门禁
//
// 规范：docs/LANGUAGE-INDEPENDENT-MAPPING.md §四（四判据 + 无证据→不合并/待审）
//       docs/CONCEPT-MERGE-DECISION.md（定理1 M1∧M2∧M3∧M4；T0 禁/T1 可/T2 链接；恒等≡非阈值；
//       统计不可认证→结构验证；模型投票只是过滤器不是证书；加法式可逆、永不删除语言特有词条）
//
// 门禁次序（不可跳步）：
//   ① canProposeMerge：所有 active/在范围语言独立映射 status==='mapped' + 独立性审计通过 + gold 可追溯
//      （暂停 ≠ 完成；当前只中文活跃，故本门禁在可见未来恒 blocked —— 这是规范要求的正确行为）
//   ② proposeMergeCandidates：逐对按四判据 + M1–M4 **结构验证**；禁译词相同/拼写相似/模型投票/旧坐标相同/阈值
//   ③ 输出 mergeable / independent / pending；无证据 → pending（默认不合并）；合并须可逆追溯
//
// 纪律：本模块只提出**候选与证明结构**，不写盘、不改 data/、不执行合并；semanticApproval 恒 false。
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  KNOWN_LANGUAGES, ACTIVE_LANGUAGES, profileOf, canonicalJson, langConceptId,
  scanForbiddenKeys, readDefinitionLang, checkSourceLanguageScript, inLangIdSpace, definitionCoreText,
  langSemanticKeyOf, structuralConditionsOf, checkCoordinate, normalizeCondition,
  normalizeLangCandidates, dedupeWarnings,
} from './lang-data-schema.js';
import { scanForeignAnchors } from './no-pivot-harness.js';

/** 语言独立映射状态机（'mapped' 是唯一满足合并前置的状态）。 */
export const LANG_STATUSES = Object.freeze(['not-started', 'mapping', 'review', 'mapped', 'paused', 'blocked']);

/** 禁止作为合并依据的理由（docs §四.2 / CONCEPT-MERGE-DECISION §4.2）。 */
export const FORBIDDEN_MERGE_BASIS = Object.freeze([
  'translation-match', 'translation', 'shared-english-label', 'lemma_en', 'spelling-similarity',
  'model-vote', 'legacy-id-equality', 'old-coordinate-equality', 'threshold-similarity', 'similarity-score',
  'embedding-similarity', 'frequency', 'compression-quota',
]);

/** 唯一合法的合并依据：独立构造的坐标逐点恒等（结构验证）。 */
export const ALLOWED_MERGE_BASIS = Object.freeze(['structural-coordinate-identity']);

/** T2 类型化链接（不共享 ID；大多数对的归宿）。 */
export const LINK_TYPES = Object.freeze(['equivalent-sense', 'broader', 'narrower', 'overlaps', 'culture-note', 'false-friend']);

// ---------------------------------------------------------------------------
// 1. 前置门禁：所有语言独立映射完成后才允许提出合并候选
// ---------------------------------------------------------------------------

/** 归一状态输入：数组 [{lang,status,...}] 或对象 {lang: status|{status,...}}。 */
export function normalizeLangsStatus(input) {
  const out = [];
  const push = (lang, v) => {
    const o = typeof v === 'string' ? { status: v } : (v ?? {});
    out.push({
      lang,
      status: o.status ?? 'not-started',
      active: o.active !== undefined ? o.active === true : ACTIVE_LANGUAGES.includes(lang),
      independencePassed: o.independencePassed === true,
      goldTraceable: o.goldTraceable === true,
      goldSignature: o.goldSignature ?? null,
      note: o.note ?? null,
    });
  };
  if (Array.isArray(input)) {
    for (const it of input) if (it?.lang) push(it.lang, it);
  } else if (input && typeof input === 'object') {
    for (const [lang, v] of Object.entries(input)) push(lang, v);
  }
  return out;
}

/**
 * 是否允许提出跨语言合并候选（公理⑤前置）。
 *
 * 规则：范围内**每一**语言 status==='mapped'，且独立性审计通过（independencePassed）+ gold 可追溯（goldTraceable）。
 *   - 'paused' 不满足前置（暂停 ≠ 完成；不得借"其他语言暂停"解锁合并）
 *   - 缺状态登记的语言 → blocker（未登记不等于完成）
 *   - 范围默认全 27 语言；缩小范围须主人显式授权（ownerAuthorization=true），否则 allowed=false
 *
 * @param {Array|Object} allLangsStatus
 * @param {{scope?:string[], ownerAuthorization?:boolean}} opts
 * @returns {{allowed:boolean, blockers:object[], warnings:string[], reason:string, scope:string[], statusByLang:object, mappedCount:number, requiredCount:number, requiresOwnerAuthorization:boolean, semanticApproval:false, mergeRateTarget:null}}
 */
export function canProposeMerge(allLangsStatus, opts = {}) {
  const rows = normalizeLangsStatus(allLangsStatus);
  const byLang = new Map(rows.map((r) => [r.lang, r]));
  const scope = [...new Set(opts.scope ?? KNOWN_LANGUAGES)];
  const blockers = [];
  const warnings = [];
  const narrowed = scope.length < KNOWN_LANGUAGES.length || scope.some((l) => !KNOWN_LANGUAGES.includes(l));
  if (narrowed) warnings.push(`合并范围被缩小到 ${scope.length} 语言（默认全 ${KNOWN_LANGUAGES.length}）：须主人显式授权，且不构成"全部语言独立映射完成"的证明`);
  for (const lang of scope) {
    const r = byLang.get(lang);
    if (!r) { blockers.push({ lang, code: 'STATUS_MISSING', message: `语言 ${lang} 无独立映射状态登记（未登记 ≠ 完成）` }); continue; }
    if (!LANG_STATUSES.includes(r.status)) blockers.push({ lang, code: 'STATUS_INVALID', message: `非法状态 ${JSON.stringify(r.status)}（允许 ${LANG_STATUSES.join('/')}）` });
    if (r.status !== 'mapped') {
      blockers.push({
        lang, code: r.status === 'paused' ? 'PAUSED_NOT_COMPLETE' : 'NOT_MAPPED',
        message: r.status === 'paused'
          ? `语言 ${lang} 暂停中：暂停 ≠ 独立映射完成，不满足公理⑤前置`
          : `语言 ${lang} 独立映射未完成（status=${r.status}，须 'mapped'）`,
      });
      continue;
    }
    if (!r.independencePassed) blockers.push({ lang, code: 'INDEPENDENCE_UNVERIFIED', message: `语言 ${lang} 未通过无枢轴独立性审计（no-pivot-harness auditLanguageIndependence）` });
    if (!r.goldTraceable) blockers.push({ lang, code: 'GOLD_NOT_TRACEABLE', message: `语言 ${lang} gold 不可追溯本语言义项定义/来源（须 goldTraceable=true + 签名留痕）` });
    if (!r.goldSignature) warnings.push(`语言 ${lang} 缺 goldSignature（建议冻结签名留痕，防篡改）`);
  }
  const mappedCount = scope.filter((l) => byLang.get(l)?.status === 'mapped').length;
  const requiresOwnerAuthorization = narrowed && opts.ownerAuthorization !== true;
  if (requiresOwnerAuthorization) blockers.push({ lang: '*', code: 'SCOPE_NARROWED_UNAUTHORIZED', message: '缩小合并范围须主人显式授权（opts.ownerAuthorization=true）；默认范围=全27语言' });
  const allowed = blockers.length === 0;
  return {
    allowed,
    blockers,
    warnings: dedupeWarnings(warnings),
    reason: allowed
      ? `全部 ${scope.length} 语言独立映射完成且独立性审计通过：可提出跨语言合并候选（后置 overlay，非枢轴）`
      : `前置未满足（${blockers.length} 项）：禁止提出跨语言合并候选；当前只做中文，其他语言暂停 → 恒 blocked 是规范要求的正确行为`,
    scope,
    activeLanguages: rows.filter((r) => r.active).map((r) => r.lang),
    statusByLang: Object.fromEntries(rows.map((r) => [r.lang, r.status])),
    mappedCount,
    requiredCount: scope.length,
    requiresOwnerAuthorization,
    semanticApproval: false,
    mergeRateTarget: null,
  };
}

// ---------------------------------------------------------------------------
// 2. 义项清单（M1 基数 / M2 双射用；从本语言候选表独立取，不经他语言）
// ---------------------------------------------------------------------------

/** 从本语言候选表取 surface → senses（含结构坐标键），用于 M1 基数对等与 M2 双射构造。 */
export function senseInventoryFromCandidates(pkg) {
  const norm = normalizeLangCandidates(pkg ?? {});
  const inv = new Map();
  for (const e of norm.entries ?? []) inv.set(e.surface, e.senses ?? []);
  return { lang: norm.sourceLanguage ?? null, inventory: inv };
}

function senseCountOf(side, inventory) {
  if (Number.isInteger(side?.senseCount)) return side.senseCount;
  if (inventory instanceof Map && typeof side?.surface === 'string') {
    const arr = inventory.get(side.surface);
    if (Array.isArray(arr)) return arr.length;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 3. 判据1：双方独立且可追溯的定义/用例（不借助对方语言完成自身映射）
// ---------------------------------------------------------------------------

/**
 * 校验一侧义项的独立性与证据完整性。
 * @returns {{violations:object[], missing:object[], ok:boolean}}
 *   violations = 独立性硬违规（跨语言ID/他语言裁判字段/定义非本语言）→ 不得合并
 *   missing = 证据不足（反例/适用范围/角色/结构条件/emic 审计缺失）→ pending
 */
export function checkSideIndependence(side, lang, opts = {}) {
  const violations = [];
  const missing = [];
  const s = side ?? {};
  const add = (arr, code, message) => arr.push({ code, message, lang });

  for (const h of scanForbiddenKeys(s, lang, '$.side')) add(violations, 'PIVOT_FIELD', `禁用枢轴字段 ${h.path}（${h.key}）`);
  for (const h of scanForeignAnchors(s, lang, '$.side')) add(violations, 'FOREIGN_ANCHOR', `他语言锚字段 ${h.path}（${h.foreignLang}）`);

  const d = readDefinitionLang(s, lang);
  if (d.conflict) add(violations, 'DEFINITION_NOT_SOURCE_LANG', d.conflict);
  if (d.value == null || !String(d.value).trim()) add(missing, 'DEFINITION_MISSING', `缺本语言义项定义 definitionLang（${lang}）`);
  else {
    const sc = checkSourceLanguageScript(definitionCoreText(d.value, lang), lang, { kind: 'definitionLang', declaredTag: s.definitionLanguage ?? null });
    for (const m of sc.errors) add(violations, 'DEFINITION_NOT_SOURCE_LANG', m);
  }
  if (typeof s.surface !== 'string' || !s.surface) add(missing, 'SURFACE_MISSING', '缺本语言词形 surface');
  if (typeof s.sense_key !== 'string' || !s.sense_key) add(missing, 'SENSE_KEY_MISSING', '缺本语言义项键 sense_key');

  const idr = inLangIdSpace(s.conceptId ?? null, lang, { idMode: opts.idMode, bands: opts.bands, otherLangIds: opts.otherLangIds ?? null });
  if (!idr.ok) add(violations, 'CROSS_LANG_ID', idr.reason);
  if (s.conceptId == null) add(missing, 'CONCEPT_ID_MISSING', '未映射义项（conceptId=null）不得进入合并候选');

  const ev = s.evidence ?? {};
  if (typeof ev.source !== 'string' || !ev.source.trim()) add(missing, 'EVIDENCE_SOURCE_MISSING', '缺本语言来源（辞书/语料/母语者），不可追溯');
  if (typeof ev.context !== 'string' || !ev.context.trim()) add(missing, 'EVIDENCE_CONTEXT_MISSING', '缺本语言用例/上下文');
  if (!Array.isArray(s.counterexamples) || s.counterexamples.length === 0) add(missing, 'COUNTEREXAMPLE_MISSING', '缺反例枚举（判据2/M3 文化残留审计必需）');
  if (typeof s.scope !== 'string' || !s.scope.trim()) add(missing, 'SCOPE_MISSING', '缺适用范围声明（判据2）');
  if (!Array.isArray(s.grammaticalRoles) || s.grammaticalRoles.length === 0) add(missing, 'ROLES_MISSING', '缺语法角色（判据2/M4）');
  else {
    const bad = s.grammaticalRoles.filter((r) => !/^[CLSTVXMKN]$/.test(String(r)));
    if (bad.length) add(violations, 'ROLES_INVALID', `语法角色须为语言中立机器角色码 C/L/S/T/V/X/M/N/K（非法: ${JSON.stringify(bad.slice(0, 4))}）`);
  }
  const hasColloc = (Array.isArray(s.collocations) && s.collocations.length > 0) || (Array.isArray(s.collocationConstraints) && s.collocationConstraints.length > 0);
  if (!hasColloc) add(missing, 'COLLOCATION_MISSING', '缺搭配证据（本语言搭配实例或语言中立搭配限制，判据2/M4）');
  if (typeof s.emic !== 'boolean') add(missing, 'EMIC_UNAUDITED', '缺文化特有义（emic）审计结论：须显式 true/false，未知→待审');

  const st = structuralConditionsOf(s);
  if (!st.structural) {
    add(missing, 'CONDITIONS_NOT_STRUCTURAL', st.basis === 'none'
      ? '缺语义条件（semanticConditions）：无法构造语言中立结构坐标'
      : `语义条件非语言中立结构 token（rejected=${JSON.stringify(st.rejected.slice(0, 4))}）：自然语言定义文本不可跨语言字面对照（那会变成翻译裁判）`);
  }
  const coord = checkCoordinate(s, '$.side');
  for (const m of coord.errors) add(violations, 'COORDINATE_INVALID', m);

  return { violations, missing, ok: violations.length === 0 && missing.length === 0 };
}

// ---------------------------------------------------------------------------
// 4. T0 硬红线 + 结构坐标恒等（M2）+ M1/M3/M4
// ---------------------------------------------------------------------------

/** T0 禁止合并（硬红线）：emic / 不对称多义 / 假朋友 / 习语语域绑定且 S3b 不同 / 证据不足。 */
export function checkT0(pair, counts = {}) {
  const a = pair?.a ?? {};
  const b = pair?.b ?? {};
  const level = pair?.level ?? 'sense';
  const reasons = [];
  if (a.emic === true || b.emic === true) reasons.push({ code: 'T0_EMIC', message: '文化构成（emic）义项：存在译词不构成例外', link: 'culture-note' });
  if (a.falseFriend === true || b.falseFriend === true) reasons.push({ code: 'T0_FALSE_FRIEND', message: '跨语言假朋友（拼写/译词相似但语义不同）', link: 'false-friend' });
  if (level === 'word') {
    const ra = Array.isArray(a.residualSenses) ? a.residualSenses.length : 0;
    const rb = Array.isArray(b.residualSenses) ? b.residualSenses.length : 0;
    if (ra > 0 || rb > 0) reasons.push({ code: 'T0_ASYMMETRIC_POLYSEMY', message: `不对称多义词对（剩余义 A=${ra} B=${rb}）：词级禁止合并，只义项级/链接`, link: 'overlaps' });
    if (counts.a != null && counts.b != null && counts.a !== counts.b) reasons.push({ code: 'T0_CARDINALITY', message: `词级义项基数不等（${counts.a} ≠ ${counts.b}）：M1 鸽笼→有损`, link: 'overlaps' });
  }
  const idiom = a.idiom === true || b.idiom === true || a.registerBound === true || b.registerBound === true;
  if (idiom && a.s3b != null && b.s3b != null && a.s3b !== b.s3b) reasons.push({ code: 'T0_IDIOM_REGISTER', message: '习语/谚语/制度典故/语域绑定且 S3b 不同', link: 'culture-note' });
  return { forbidden: reasons.length > 0, reasons, link: reasons[0]?.link ?? 'overlaps' };
}

/** 结构坐标恒等（M2 的义项级条件）：逐点核对，禁阈值相似度。 */
export function structuralIdentity(a, b) {
  const ka = langSemanticKeyOf(a);
  const kb = langSemanticKeyOf(b);
  if (!ka.key || !kb.key) return { identical: false, structural: false, reason: 'KEY_MISSING', ka, kb, diff: [] };
  if (!ka.structural || !kb.structural) return { identical: false, structural: false, reason: 'CONDITIONS_NOT_STRUCTURAL', ka, kb, diff: [] };
  const diff = [];
  const ca = ka.components;
  const cb = kb.components;
  const setDiff = (x, y) => ({ onlyA: x.filter((t) => !y.includes(t)), onlyB: y.filter((t) => !x.includes(t)) });
  const cd = setDiff(ca.conditions, cb.conditions);
  if (cd.onlyA.length || cd.onlyB.length) diff.push({ component: 'semanticConditions', ...cd });
  if (ca.field !== cb.field) diff.push({ component: 'field', a: ca.field, b: cb.field });
  if (ca.bfo_type !== cb.bfo_type) diff.push({ component: 'bfo_type', a: ca.bfo_type, b: cb.bfo_type });
  const nd = setDiff(ca.nsm, cb.nsm);
  if (nd.onlyA.length || nd.onlyB.length) diff.push({ component: 'nsm', ...nd });
  if (ca.place !== cb.place) diff.push({ component: 'place', a: ca.place, b: cb.place });
  return { identical: ka.key === kb.key, structural: true, reason: ka.key === kb.key ? null : 'COORDINATE_DIFF', ka, kb, diff };
}

/** M1 基数对等（词级必需；义项级只记录）。 */
export function checkM1(countA, countB, level) {
  if (countA == null || countB == null) return { required: level === 'word', pass: null, countA, countB, reason: 'COUNT_UNKNOWN' };
  const pass = countA === countB;
  return { required: level === 'word', pass: level === 'word' ? pass : true, countA, countB, reason: pass ? null : 'CARDINALITY_MISMATCH' };
}

/**
 * M2 坐标双射（词级）：构造 β:S_A→S_B 并逐点核对 Φ_A(s)=Φ_B(β(s))，验证单射+满射。
 * 禁阈值：只接受结构键**恒等**；任一侧无结构键/找不到恒等象/一对多 → 失败。
 */
export function checkM2Bijection(sensesA, sensesB) {
  const failures = [];
  if (!Array.isArray(sensesA) || !Array.isArray(sensesB)) return { ok: false, beta: [], failures: [{ code: 'INVENTORY_MISSING', message: '缺两侧义项清单（无法构造双射）' }] };
  if (sensesA.length !== sensesB.length) failures.push({ code: 'M1_CARDINALITY', message: `义项数不等 ${sensesA.length} ≠ ${sensesB.length}` });
  const keysA = sensesA.map((s) => langSemanticKeyOf(s));
  const keysB = sensesB.map((s) => langSemanticKeyOf(s));
  keysA.forEach((k, i) => { if (!k.structural) failures.push({ code: 'M2_A_NOT_STRUCTURAL', message: `A[${i}] ${sensesA[i]?.sense_key} 无语言中立结构坐标` }); });
  keysB.forEach((k, i) => { if (!k.structural) failures.push({ code: 'M2_B_NOT_STRUCTURAL', message: `B[${i}] ${sensesB[i]?.sense_key} 无语言中立结构坐标` }); });
  const byKeyB = new Map();
  keysB.forEach((k, i) => {
    if (!k.key) return;
    if (byKeyB.has(k.key)) failures.push({ code: 'M2_B_NOT_INJECTIVE', message: `B 侧坐标键重复（${sensesB[i]?.sense_key}）：双射不成立` });
    else byKeyB.set(k.key, i);
  });
  const used = new Set();
  const beta = [];
  keysA.forEach((k, i) => {
    if (!k.key) return;
    const j = byKeyB.get(k.key);
    if (j === undefined) { failures.push({ code: 'M2_NO_IMAGE', message: `A[${i}] ${sensesA[i]?.sense_key} 在 B 侧无恒等象（坐标不等）` }); return; }
    if (used.has(j)) { failures.push({ code: 'M2_NOT_INJECTIVE', message: `A[${i}] 与已有映射共用 B[${j}]：非单射` }); return; }
    used.add(j);
    beta.push({ a: sensesA[i]?.sense_key, b: sensesB[j]?.sense_key, coordinateKey: k.key });
  });
  if (used.size !== sensesB.length && sensesA.length === sensesB.length) failures.push({ code: 'M2_NOT_SURJECTIVE', message: 'B 侧存在未被映射的义项（非满射）' });
  return { ok: failures.length === 0, beta, failures };
}

/** M3 无文化特有义：双方 emic===false + 反例可枚举 + 无文化残留声明。 */
export function checkM3(a, b) {
  const failures = [];
  const missing = [];
  for (const [tag, s] of [['A', a], ['B', b]]) {
    if (s?.emic === true) failures.push({ code: 'M3_EMIC', message: `${tag} 侧存在文化特有义（emic）：共享网格无坐标` });
    else if (typeof s?.emic !== 'boolean') missing.push({ code: 'M3_EMIC_UNAUDITED', message: `${tag} 侧 emic 审计缺失` });
    if (s?.cultureResidue === true) failures.push({ code: 'M3_CULTURE_RESIDUE', message: `${tag} 侧声明文化残留：语言绑定，不可共享坐标` });
    if (!Array.isArray(s?.counterexamples) || s.counterexamples.length === 0) missing.push({ code: 'M3_COUNTEREXAMPLE_MISSING', message: `${tag} 侧反例未枚举（无法排除文化残留）` });
  }
  return { ok: failures.length === 0 && missing.length === 0, failures, missing };
}

const normSet = (arr) => [...new Set((Array.isArray(arr) ? arr : []).map((x) => normalizeCondition(x)).filter(Boolean))].sort();

/**
 * M4 构式兼容：S3b 投影一致 + 语法角色（语言中立角色码）不冲突 + 搭配**限制**兼容。
 * 搭配实例（collocations）是本语言证据，跨语言字面必然不同 → 不作字面比较；
 *   比较的是 collocationConstraints（语言中立结构 token）；不同则须显式兼容性证据，否则待审。
 * scopeConditions（可选，语言中立适用范围 token）若两侧都给出则逐点核对；未给出只记 scopeCompared=false。
 */
export function checkM4(a, b, pair = {}) {
  const failures = [];
  const missing = [];
  const s3bA = a?.s3b ?? null;
  const s3bB = b?.s3b ?? null;
  if (s3bA == null || s3bB == null) missing.push({ code: 'M4_S3B_MISSING', message: 'S3b 投影缺失（无法核对构式兼容）' });
  else if (s3bA !== s3bB) failures.push({ code: 'M4_S3B_DIFF', message: `S3b 投影不一致（${JSON.stringify(s3bA)} ≠ ${JSON.stringify(s3bB)}）` });
  const ra = normSet(a?.grammaticalRoles);
  const rb = normSet(b?.grammaticalRoles);
  if (!ra.length || !rb.length) missing.push({ code: 'M4_ROLES_MISSING', message: '语法角色缺失' });
  else if (ra.join('|') !== rb.join('|')) failures.push({ code: 'M4_ROLES_DIFF', message: `语法角色集合不同（A=${ra.join(',')} B=${rb.join(',')}）` });
  const ca = normSet(a?.collocationConstraints);
  const cb = normSet(b?.collocationConstraints);
  let collocationCompared = false;
  if (!ca.length || !cb.length) {
    missing.push({ code: 'M4_COLLOCATION_CONSTRAINTS_MISSING', message: '缺语言中立搭配限制 collocationConstraints（本语言搭配实例不可跨语言字面对照）' });
  } else {
    collocationCompared = true;
    if (ca.join('|') !== cb.join('|')) {
      const comp = pair?.collocationCompatibility;
      if (!(comp?.compatible === true && typeof comp?.evidence === 'string' && comp.evidence.trim())) {
        missing.push({ code: 'M4_COLLOCATION_UNPROVEN', message: `搭配限制不同且无显式兼容性证据（A=${ca.join(',')} B=${cb.join(',')}）` });
      }
    }
  }
  const sa = normSet(a?.scopeConditions);
  const sb = normSet(b?.scopeConditions);
  let scopeCompared = false;
  if (sa.length && sb.length) {
    scopeCompared = true;
    if (sa.join('|') !== sb.join('|')) failures.push({ code: 'M4_SCOPE_DIFF', message: `适用范围结构条件不同（A=${sa.join(',')} B=${sb.join(',')}）` });
  }
  return { ok: failures.length === 0 && missing.length === 0, failures, missing, collocationCompared, scopeCompared };
}

/** 由结构差异推 T2 类型化链接（不共享 ID；方向不可机械判定时用 overlaps）。 */
export function typedLinkFor(diff = [], t0 = null) {
  if (t0?.forbidden) return { type: t0.link, note: t0.reasons.map((r) => r.code).join(','), sharedId: false };
  const comps = new Set(diff.map((d) => d.component));
  if (comps.has('field') || comps.has('bfo_type')) return { type: 'overlaps', note: '语义场/BFO 类型不同：部分重叠，类型化链接不共享ID', sharedId: false };
  if (comps.has('semanticConditions') || comps.has('nsm')) return { type: 'overlaps', note: '语义条件/NSM 原语束不同：有意义差异，保持独立', sharedId: false };
  if (comps.has('place')) return { type: 'overlaps', note: '论元结构（place）不同：构式不兼容', sharedId: false };
  return { type: 'overlaps', note: '未证明坐标恒等', sharedId: false };
}

// ---------------------------------------------------------------------------
// 5. 可逆 overlay（加法式；永不删除语言特有词条）
// ---------------------------------------------------------------------------

function sourceRef(side, lang) {
  const s = side ?? {};
  return {
    lang,
    surface: s.surface ?? null,
    sense_key: s.sense_key ?? null,
    conceptId: s.conceptId ?? null,
    definitionLang: readDefinitionLang(s, lang).value ?? null,
    semanticConditions: normSet(s.semanticConditions),
    field: s.field ?? null,
    bfo_type: s.bfo_type ?? null,
    nsm: normSet(s.nsm),
    place: Array.isArray(s.place) ? s.place.map((p) => ({ role: p?.role ?? null, type: p?.type ?? null })) : [],
    s3b: s.s3b ?? null,
    grammaticalRoles: normSet(s.grammaticalRoles),
    collocations: normSet(s.collocations),
    collocationConstraints: normSet(s.collocationConstraints),
    scope: s.scope ?? null,
    scopeConditions: normSet(s.scopeConditions),
    counterexamples: Array.isArray(s.counterexamples) ? [...s.counterexamples] : [],
    emic: s.emic ?? null,
    evidence: s.evidence ? { source: s.evidence.source ?? null, context: s.evidence.context ?? null } : null,
  };
}

/**
 * 构造派生 overlay 节点（共享坐标 = 两侧独立映射的象；非枢轴、可逆、保留来源）。
 * overlayId 由 canonicalJson 确定性派生（无时间戳，可复现）。
 */
export function buildMergeOverlay(pair, coordinateKey, opts = {}) {
  const langA = opts.langA;
  const langB = opts.langB;
  const a = sourceRef(pair?.a, langA);
  const b = sourceRef(pair?.b, langB);
  const level = pair?.level ?? 'sense';
  const payload = { coordinateKey, level, a: { lang: a.lang, conceptId: a.conceptId, sense_key: a.sense_key }, b: { lang: b.lang, conceptId: b.conceptId, sense_key: b.sense_key } };
  const overlayId = `overlay:${createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex').slice(0, 24)}`;
  return {
    overlayId,
    derived: true,
    pivot: false,
    level,
    coordinateKey,
    sources: [a, b],
    links: [{ type: 'equivalent-sense', from: { lang: a.lang, conceptId: a.conceptId, sense_key: a.sense_key }, to: { lang: b.lang, conceptId: b.conceptId, sense_key: b.sense_key }, sharedId: true }],
    reversible: true,
    unmerge: {
      deleteOverlay: overlayId,
      restore: [
        { lang: a.lang, conceptId: a.conceptId, sense_key: a.sense_key, surface: a.surface },
        { lang: b.lang, conceptId: b.conceptId, sense_key: b.sense_key, surface: b.surface },
      ],
      languageEntriesDeleted: 0,
      note: '加法式可逆：unmerge 删 overlay 节点即还原两侧独立义项；永不删除语言特有词条',
    },
    semanticApproval: false,
  };
}

/** 撤销合并（纯函数还原来源指针；不触碰任何语言侧数据）。 */
export function unmergeOverlay(overlay) {
  const sources = overlay?.sources ?? [];
  return {
    ok: Boolean(overlay?.overlayId) && sources.length === 2,
    overlayRemoved: overlay?.overlayId ?? null,
    restored: sources.map((s) => ({ lang: s.lang, conceptId: s.conceptId, sense_key: s.sense_key, surface: s.surface, definitionLang: s.definitionLang })),
    languageEntriesDeleted: 0,
    sources,
  };
}

/** 可逆追溯校验：来源指针完整（语言/原义项/本语言定义/证据）+ unmerge 往返一致。 */
export function verifyMergeReversibility(overlay) {
  const errors = [];
  const sources = overlay?.sources ?? [];
  if (sources.length !== 2) errors.push('overlay.sources 须为两侧来源指针');
  const langs = new Set(sources.map((s) => s.lang));
  if (langs.size !== 2) errors.push('overlay 两侧须为不同语言（跨语言合并）');
  for (const s of sources) {
    for (const k of ['lang', 'surface', 'sense_key', 'conceptId', 'definitionLang']) {
      if (s[k] == null || s[k] === '') errors.push(`来源指针缺 ${k}（不可追溯原义项）`);
    }
    if (!s.evidence?.source) errors.push(`来源 ${s.lang}/${s.sense_key} 缺本语言来源证据`);
  }
  const un = unmergeOverlay(overlay);
  if (!un.ok) errors.push('unmerge 不可执行');
  if (un.languageEntriesDeleted !== 0) errors.push('unmerge 删除了语言特有词条（违反加法式可逆）');
  const roundTrip = un.restored.every((r, i) => r.lang === sources[i].lang && r.conceptId === sources[i].conceptId && r.sense_key === sources[i].sense_key && r.definitionLang === sources[i].definitionLang);
  if (!roundTrip) errors.push('unmerge 往返不一致（来源原义项丢失）');
  if (overlay?.pivot !== false) errors.push('overlay 须声明 pivot=false（派生层非枢轴）');
  return { valid: errors.length === 0, errors, roundTrip };
}

// ---------------------------------------------------------------------------
// 6. 主入口：逐对四判据 + M1–M4 结构验证
// ---------------------------------------------------------------------------

function pairRefs(pair, langA, langB) {
  return {
    level: pair?.level ?? 'sense',
    a: { lang: langA, surface: pair?.a?.surface ?? null, sense_key: pair?.a?.sense_key ?? null, conceptId: pair?.a?.conceptId ?? null },
    b: { lang: langB, surface: pair?.b?.surface ?? null, sense_key: pair?.b?.sense_key ?? null, conceptId: pair?.b?.conceptId ?? null },
  };
}

/**
 * 提出跨语言合并候选（后置；须先过 canProposeMerge）。
 *
 * @param {string} langA 语言A（独立映射已完成）
 * @param {string} langB 语言B（≠ langA）
 * @param {object[]} entries 候选对 [{level:'sense'|'word', a:{...}, b:{...}, basis, modelVotes?, collocationCompatibility?}]
 *   每侧：{surface, sense_key, conceptId, definitionLang, semanticConditions[语言中立结构token],
 *          field, bfo_type, nsm[], place[{role,type}], s3b, grammaticalRoles[], collocations[],
 *          scope, counterexamples[], emic:boolean, evidence:{source,context}, senseCount?, residualSenses?}
 * @param {object} opts
 *   {gate|allLangsStatus（前置门禁，必需）, independence:{[lang]:auditResult|boolean},
 *    candidatesA, candidatesB（M1/M2 义项清单）, idMode, bands, otherLangIds, ownerAuthorization, scope}
 * @returns {{blocked:boolean, gate:object, mergeable:object[], independent:object[], pending:object[], summary:object, semanticApproval:false, mergeRateTarget:null}}
 */
export function proposeMergeCandidates(langA, langB, entries, opts = {}) {
  const gate = opts.gate ?? (opts.allLangsStatus ? canProposeMerge(opts.allLangsStatus, { scope: opts.scope, ownerAuthorization: opts.ownerAuthorization }) : null);
  const refs = (Array.isArray(entries) ? entries : []).map((p) => pairRefs(p, langA, langB));
  const empty = { mergeable: [], independent: [], pending: [], summary: { mergeable: 0, independent: 0, pending: 0, pairs: refs.length }, semanticApproval: false, mergeRateTarget: null, defaultDecision: 'pending' };

  if (langA === langB) {
    return { ...empty, blocked: true, gate: gate ?? null, error: `langA === langB（${langA}）：这不是跨语言合并` };
  }
  if (!gate) {
    return {
      ...empty, blocked: true, gate: null,
      pending: refs.map((r) => ({ ...r, codes: ['PRECONDITION_UNVERIFIED'], neededEvidence: ['allLangsStatus / gate：证明全部语言独立映射完成（公理⑤）'], decision: 'pending' })),
      error: '缺前置门禁证明（opts.gate 或 opts.allLangsStatus）：不得提出合并候选',
    };
  }
  if (!gate.allowed) {
    return {
      ...empty, blocked: true, gate,
      pending: refs.map((r) => ({ ...r, codes: ['PRECONDITION_UNMET'], neededEvidence: gate.blockers.map((b) => `${b.lang}: ${b.message}`), decision: 'pending' })),
      reason: gate.reason,
    };
  }

  // 两侧独立性审计（no-pivot-harness 结果）：未通过/未提供 → 全部 pending
  const ind = opts.independence ?? {};
  const indOk = (lang) => {
    const v = ind[lang];
    if (v === true) return true;
    if (v && typeof v === 'object') return v.passed === true;
    return false;
  };
  if (!indOk(langA) || !indOk(langB)) {
    return {
      ...empty, blocked: true, gate,
      pending: refs.map((r) => ({ ...r, codes: ['INDEPENDENCE_AUDIT_MISSING'], neededEvidence: [`auditLanguageIndependence(${langA}) 与 (${langB}) 须 passed=true`], decision: 'pending' })),
      error: '两侧语言独立性审计未通过/未提供：合并候选不得提出',
    };
  }

  const invA = opts.candidatesA ? senseInventoryFromCandidates(opts.candidatesA).inventory : null;
  const invB = opts.candidatesB ? senseInventoryFromCandidates(opts.candidatesB).inventory : null;
  const idOpts = { idMode: opts.idMode, bands: opts.bands, otherLangIds: opts.otherLangIds ?? null };

  const mergeable = [];
  const independent = [];
  const pending = [];

  (Array.isArray(entries) ? entries : []).forEach((pair, idx) => {
    const r = pairRefs(pair, langA, langB);
    const p = `$.entries[${idx}]`;
    const a = pair?.a ?? {};
    const b = pair?.b ?? {};
    const level = pair?.level ?? 'sense';
    const codes = [];
    const needed = [];

    // 判据1：双方独立可追溯定义/用例
    const sideA = checkSideIndependence(a, langA, idOpts);
    const sideB = checkSideIndependence(b, langB, idOpts);
    const violations = [...sideA.violations.map((v) => ({ ...v, side: 'a' })), ...sideB.violations.map((v) => ({ ...v, side: 'b' }))];
    const missing = [...sideA.missing.map((v) => ({ ...v, side: 'a' })), ...sideB.missing.map((v) => ({ ...v, side: 'b' }))];
    if (violations.length) {
      codes.push(...violations.map((v) => v.code));
      pending.push({ ...r, path: p, codes: [...new Set(codes)], violations, decision: 'pending', reason: '独立性硬违规：须先修复本语言独立映射，不得合并' });
      return;
    }

    // 禁用的合并依据（译词/拼写/模型投票/旧ID/阈值）
    const basis = pair?.basis ?? null;
    if (basis != null && !ALLOWED_MERGE_BASIS.includes(basis)) {
      pending.push({ ...r, path: p, codes: ['FORBIDDEN_BASIS'], decision: 'pending', reason: `合并依据 ${JSON.stringify(basis)} 被禁（${FORBIDDEN_MERGE_BASIS.join('/')}）：相似/可翻译/共享英文词/旧ID相同均不足以证明可合并`, neededEvidence: ['独立构造的坐标逐点恒等（structural-coordinate-identity）'] });
      return;
    }
    if (pair?.similarityScore != null || pair?.threshold != null || pair?.distance != null) {
      pending.push({ ...r, path: p, codes: ['THRESHOLD_FORBIDDEN'], decision: 'pending', reason: '阈值相似度非传递（链式漂移反例）：禁阈值合并，只接受恒等≡', neededEvidence: ['结构验证：双射可构造/坐标逐点核对/反例可枚举'] });
      return;
    }
    // 模型投票只是过滤器不是证书：任何异议 → 待审（不得多数决强通）
    const votes = Array.isArray(pair?.modelVotes) ? pair.modelVotes : [];
    if (votes.length) {
      const dissent = votes.filter((v) => String(v?.verdict ?? '').toUpperCase() !== 'MERGEABLE');
      const families = new Set(votes.map((v) => v?.family).filter(Boolean));
      if (dissent.length) {
        pending.push({ ...r, path: p, codes: ['MODEL_DISSENT'], decision: 'pending', reason: `多模型交叉核查存在异议（${dissent.length}/${votes.length}）：任何异议→待审，不得多数决强通`, dissent });
        return;
      }
      if (families.size < 3) {
        pending.push({ ...r, path: p, codes: ['MODEL_PANEL_TOO_SMALL'], decision: 'pending', reason: `模型家族数 ${families.size} < 3（须 ≥3 不同家族同一严格提示词）`, neededEvidence: ['≥3 家族全票 MERGEABLE（过滤器）+ 结构证明（证书）'] });
        return;
      }
    }

    // T0 硬红线
    const countA = senseCountOf(a, invA);
    const countB = senseCountOf(b, invB);
    const t0 = checkT0(pair, { a: countA, b: countB });
    if (t0.forbidden) {
      independent.push({ ...r, path: p, codes: t0.reasons.map((x) => x.code), decision: 'independent', reason: t0.reasons.map((x) => x.message).join('；'), link: typedLinkFor([], t0), sharedId: false });
      return;
    }

    // 判据2：完整语义条件/适用范围/语法角色/反例对照（证据不足 → pending）
    if (missing.length) {
      pending.push({ ...r, path: p, codes: [...new Set(missing.map((m) => m.code))], decision: 'pending', missing, neededEvidence: missing.map((m) => `${m.side}/${m.lang}: ${m.message}`), reason: '无足够证据 → 不合并/待审（默认不合并）' });
      return;
    }

    // 判据3：证明可合并才合并 —— M2 坐标恒等（结构验证，禁阈值）
    const ident = structuralIdentity(a, b);
    if (!ident.structural) {
      pending.push({ ...r, path: p, codes: ['CONDITIONS_NOT_STRUCTURAL'], decision: 'pending', reason: `无法构造语言中立结构坐标（${ident.reason}）：自然语言定义文本不可跨语言字面对照`, neededEvidence: ['两侧各自从本语言定义独立归纳结构语义条件（NSM/BFO/role:type/feat:）'] });
      return;
    }
    if (!ident.identical) {
      independent.push({ ...r, path: p, codes: ['COORDINATE_DIFF'], decision: 'independent', reason: '坐标不恒等：部分重叠/有意义差异保持独立，不以笼统概念吞掉差别', diff: ident.diff, link: typedLinkFor(ident.diff), sharedId: false });
      return;
    }

    const m1 = checkM1(countA, countB, level);
    const m3 = checkM3(a, b);
    const m4 = checkM4(a, b, pair);
    let m2 = { ok: true, beta: [{ a: a.sense_key, b: b.sense_key, coordinateKey: ident.ka.key }], failures: [] };
    if (level === 'word') {
      const sensesA = Array.isArray(pair?.sensesA) ? pair.sensesA : (invA?.get(a.surface) ?? null);
      const sensesB = Array.isArray(pair?.sensesB) ? pair.sensesB : (invB?.get(b.surface) ?? null);
      m2 = checkM2Bijection(sensesA, sensesB);
      if (m1.pass !== true) m2.ok = false;
    }
    const proof = { M1: m1, M2: { ok: m2.ok, beta: m2.beta, failures: m2.failures, coordinateKey: ident.ka.key }, M3: m3, M4: m4 };

    const hardFail = [];
    if (level === 'word' && m1.pass === false) hardFail.push({ code: 'M1_CARDINALITY', message: `词级义项基数不等（${countA} ≠ ${countB}）` });
    if (!m2.ok) hardFail.push(...m2.failures.map((f) => ({ code: f.code, message: f.message })));
    hardFail.push(...m3.failures.map((f) => ({ code: f.code, message: f.message })));
    hardFail.push(...m4.failures.map((f) => ({ code: f.code, message: f.message })));
    const softMissing = [...m3.missing, ...m4.missing];
    if (level === 'word' && m1.pass === null) softMissing.push({ code: 'M1_COUNT_UNKNOWN', message: '词级合并须两侧义项基数（senseCount 或本语言候选清单）' });

    if (hardFail.length) {
      // 已证明存在有意义差异 → independent（T2 链接）；证据缺口 → pending
      const link = m3.failures.some((f) => f.code === 'M3_EMIC') ? { type: 'culture-note', note: 'M3 文化残留', sharedId: false } : typedLinkFor(ident.diff);
      independent.push({ ...r, path: p, codes: hardFail.map((f) => f.code), decision: 'independent', reason: hardFail.map((f) => f.message).join('；'), proof, link, sharedId: false });
      return;
    }
    if (softMissing.length) {
      pending.push({ ...r, path: p, codes: softMissing.map((f) => f.code), decision: 'pending', proof, missing: softMissing, neededEvidence: softMissing.map((f) => f.message), reason: '结构恒等成立但 M3/M4 证据不足 → 待审（不默认合并）' });
      return;
    }

    // 判据4：保留来源、原义项与可逆追溯
    const overlay = buildMergeOverlay(pair, ident.ka.key, { langA, langB });
    const rev = verifyMergeReversibility(overlay);
    if (!rev.valid) {
      pending.push({ ...r, path: p, codes: ['REVERSIBILITY_FAILED'], decision: 'pending', reason: `可逆追溯校验失败：${rev.errors.join('；')}`, proof });
      return;
    }
    mergeable.push({
      ...r, path: p, decision: 'mergeable', level,
      coordinateKey: ident.ka.key,
      proof,
      basis: 'structural-coordinate-identity',
      modelVotes: votes.length ? { families: [...new Set(votes.map((v) => v.family))], unanimous: true, role: 'filter-not-certificate' } : null,
      overlay,
      reversibility: rev,
      counts: { a: countA, b: countB },
      note: 'T1 义项级共享坐标（派生 overlay，非枢轴）；主线串行写入，永不删除语言特有词条',
    });
  });

  return {
    blocked: false,
    gate,
    mergeable,
    independent,
    pending,
    summary: { pairs: refs.length, mergeable: mergeable.length, independent: independent.length, pending: pending.length },
    semanticApproval: false,
    requiresHumanReview: true,
    mergeRateTarget: null,
    defaultDecision: 'pending',
    policy: { unit: 'sense', thresholdForbidden: true, modelVoteIsFilter: true, reversible: true, t0: 'forbidden', t2: 'typed-link-no-shared-id' },
  };
}

// ---------------------------------------------------------------------------
// CLI（只读；主线串行集成后可作 CI 门禁）
//   node post-merge-gate.js --status langs-status.json [--scope zh,ja]
//   node post-merge-gate.js --proposals proposals.json   # {langA,langB,entries,allLangsStatus,independence,...}
// ---------------------------------------------------------------------------
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const get = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : null; };
  const readJ = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const statusFile = get('--status');
  const proposalsFile = get('--proposals');
  if (!statusFile && !proposalsFile) {
    console.log('用法: node post-merge-gate.js --status <langs-status.json> [--scope zh,ja] | --proposals <proposals.json>');
    console.log(`登记语言(${KNOWN_LANGUAGES.length}): ${KNOWN_LANGUAGES.join(' ')}；当前活跃: ${ACTIVE_LANGUAGES.join(' ')}`);
    console.log(`状态机: ${LANG_STATUSES.join(' / ')}（只有 mapped 满足前置；paused ≠ 完成）`);
    process.exit(2);
  }
  if (statusFile && !proposalsFile) {
    const scope = get('--scope') ? get('--scope').split(',') : undefined;
    const gate = canProposeMerge(readJ(statusFile), { scope });
    console.log(JSON.stringify(gate, null, 2));
    process.exit(gate.allowed ? 0 : 1);
  }
  const props = readJ(proposalsFile);
  const out = proposeMergeCandidates(props.langA, props.langB, props.entries ?? [], props);
  console.log(JSON.stringify({ blocked: out.blocked, gate: out.gate ? { allowed: out.gate.allowed, reason: out.gate.reason, blockerCount: out.gate.blockers.length } : null, summary: out.summary, mergeable: out.mergeable, independent: out.independent, pending: out.pending, semanticApproval: false }, null, 2));
  process.exit(out.blocked ? 1 : 0);
}

export { langConceptId, profileOf };