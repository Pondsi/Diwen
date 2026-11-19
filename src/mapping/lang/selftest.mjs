// 全27语言独立映射框架 —— 自检（DRAFT，零网络/零模型/只读 data/）
// 运行：node tmp/goal-work/lang-framework/selftest.mjs
// 目的：证明 schema/无枢轴 harness/后置合并门禁是**真实可运行**的机械断言，不是空壳。
// 纪律：不写盘、不改 src/ data/ tests/；semanticApproval 恒 false。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KNOWN_LANGUAGES, ACTIVE_LANGUAGES, LANG_GOLD_FORMAT, LANG_CANDIDATES_FORMAT,
  validateLangGold, validateLangCandidates, crossCheckGoldCandidates, normalizeLangCandidates,
  langGoldSignature, verifyLangGoldSignature, langConceptId, parseConceptId, inLangIdSpace,
  checkIdBandPlan, checkSourceLanguageScript, langSemanticKeyOf, isStructuralCondition,
  scanForbiddenKeys, readDefinitionLang, checkCoordinate, frameworkSummary,
} from './lang-data-schema.js';
import {
  auditLanguageIndependence, assertLanguageIndependence, auditAllLanguages, buildIdRegistry, collectLangIds,
} from './no-pivot-harness.js';
import {
  canProposeMerge, proposeMergeCandidates, normalizeLangsStatus, senseInventoryFromCandidates,
  checkM1, checkM2Bijection, checkM3, checkM4, checkT0, structuralIdentity,
  buildMergeOverlay, unmergeOverlay, verifyMergeReversibility, typedLinkFor,
} from './post-merge-gate.js';
import { krippendorffAlphaNominal, agreementVerdict } from '../../../scripts/qa/ita-alpha.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const readJ = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

let passed = 0;
const ok = (name, fn) => { fn(); passed += 1; console.log(`  ok ${passed} - ${name}`); };
const codesOf = (r) => (r.violations ?? []).map((v) => v.code);
const hasCode = (r, code) => codesOf(r).includes(code);
const errHas = (r, sub) => (r.errors ?? []).some((e) => String(e).includes(sub));

// ---------------------------------------------------------------------------
// 夹具：ja / ko 两侧**各自独立**构造（无翻译中介、无共享ID、无 lemma_en）
// ---------------------------------------------------------------------------
const JA_DEF = '無色透明の液体。水素と酸素からなる化合物。';
const KO_DEF = '무색 투명한 액체. 수소와 산소로 이루어진 화합물.';
const SOURCES = { ja: '日本語辞書（本言語）', ko: '한국어 사전(본 언어)', de: 'Duden: deutsches Wörterbuch', en: 'Oxford English Dictionary', zh: '现代汉语词典（本语言）' };
const CONTEXTS = { ja: '水を飲む。', ko: '물을 마시다.', de: 'Ich trinke Wasser.', en: 'I drink water.', zh: '喝水。' };

const mkSide = (lang, over = {}) => ({
  surface: lang === 'ja' ? '水' : '물',
  sense_key: 'water-h2o',
  conceptId: langConceptId(lang, '000001'),
  verbatim: false,
  definitionLang: lang === 'ja' ? JA_DEF : KO_DEF,
  definitionLanguage: lang,
  semanticConditions: ['SOMETHING', 'EXIST', 'feat:liquid', 'feat:h2o', 'T:Object'],
  field: 'naturalKind',
  bfo_type: 'MaterialEntity',
  nsm: ['SOMETHING', 'EXIST'],
  place: [{ role: 'T', type: 'Object' }],
  s3b: 3,
  grammaticalRoles: ['T', 'N'],
  collocations: lang === 'ja' ? ['水を飲む', '水が流れる'] : ['물을 마시다', '물이 흐르다'],
  collocationConstraints: ['feat:transitive-object', 'role:T-required'],
  scope: lang === 'ja' ? '自然kind核心義（H2O）' : '자연물 핵심 의미(H2O)',
  scopeConditions: ['feat:natural-kind', 'feat:core-sense'],
  counterexamples: lang === 'ja' ? ['水に流す（慣用義）は別の義項'] : ['관용 표현은 다른 의미 항목'],
  emic: false,
  evidence: { source: SOURCES[lang] ?? `${lang} native dictionary`, context: CONTEXTS[lang] ?? 'native context' },
  ...over,
});

const mkGold = (lang, entries) => ({
  format: LANG_GOLD_FORMAT, sourceLanguage: lang, independentGold: true, semanticApproval: false, entries,
});
const mkEntry = (lang, over = {}) => {
  const s = mkSide(lang);
  const text = CONTEXTS[lang] ?? 'native sentence';
  const surface = s.surface;
  return {
    id: `${lang}-g0001`, text, surface, sense_key: s.sense_key,
    definitionLang: s.definitionLang, definitionLanguage: lang,
    span: [0, surface.length], conceptId: s.conceptId, verbatim: false,
    domain: 'natural-kind', polysemyDegree: 2,
    evidence: { ...s.evidence, counterexample: s.counterexamples },
    ...over,
  };
};
const mkCandidates = (lang, over = {}) => ({
  format: LANG_CANDIDATES_FORMAT, sourceLanguage: lang, independentGold: true, semanticApproval: false,
  entries: [{ surface: lang === 'ja' ? '水' : '물', senses: [mkSide(lang), mkSide(lang, { sense_key: 'water-idiom', conceptId: null, verbatim: true, definitionLang: lang === 'ja' ? '慣用的な用法。' : '관용적 용법.' })] }],
  ...over,
});
const mkTrace = (lang, over = {}) => ({
  lang, mode: `${lang}-independent`, anchorLanguage: lang, pivot: null, idSpace: lang,
  steps: [
    { kind: 'segment', lang, inputs: ['text'], reads: ['text'], decisionBasis: 'source-language-grammar' },
    { kind: 'sense-induction', lang, inputs: ['surface', 'definitionLang'], reads: ['definitionLang', 'semanticConditions'], decisionBasis: 'source-language-definition' },
    { kind: 'coordinate', lang: 'diwen', inputs: ['semanticConditions', 'field', 'bfo_type', 'nsm', 'place'], matchedOn: 'coordinate', decisionBasis: 'diwen-coordinate', outputConceptId: langConceptId(lang, '000001') },
    { kind: 'review', lang, inputs: ['evidence'], decisionBasis: 'native-speaker-review' },
  ],
  evaluations: [{ id: `${lang}-g0001`, sense_key: 'water-h2o', basis: 'source-language-definition', truthFrom: lang }],
  ...over,
});

console.log('== A. schema / 校验器 ==');

ok('框架登记 27 语言，当前活跃仅 zh/zh-TW', () => {
  assert.equal(KNOWN_LANGUAGES.length, 27);
  assert.deepEqual([...ACTIVE_LANGUAGES], ['zh', 'zh-TW']);
  assert.equal(frameworkSummary().semanticApproval, false);
});

ok('ja 独立 gold + 候选通过校验（命名空间ID/本语言定义/证据齐全）', () => {
  const gold = mkGold('ja', [mkEntry('ja')]);
  const cand = mkCandidates('ja');
  const vg = validateLangGold(gold, { candidates: cand });
  assert.equal(vg.valid, true, JSON.stringify(vg.errors));
  assert.equal(vg.semanticApproval, false);
  assert.equal(vg.requiresHumanReview, true);
  const vc = validateLangCandidates(cand);
  assert.equal(vc.valid, true, JSON.stringify(vc.errors));
  assert.equal(vc.stats.senses, 2);
  assert.equal(vc.stats.verbatim, 1);
});

ok('ko 独立 gold 通过（非汉语不要求 pinyin；definitionLang 必需）', () => {
  const gold = mkGold('ko', [mkEntry('ko')]);
  const v = validateLangGold(gold, { candidates: mkCandidates('ko') });
  assert.equal(v.valid, true, JSON.stringify(v.errors));
  assert.equal(v.warnings.some((w) => w.includes('pinyin')), false);
});

ok('缺本语言定义 → 报错（definitionLang 必需，不可用英文释义替代）', () => {
  const e = mkEntry('ja'); delete e.definitionLang;
  const v = validateLangGold(mkGold('ja', [e]));
  assert.equal(v.valid, false);
  assert.ok(errHas(v, 'definitionLang 缺失'));
});

ok('lemma_en / definitionEn 裁判字段 → 报错（不变量①）', () => {
  const e = mkEntry('ja', { lemma_en: 'water' });
  const v = validateLangGold(mkGold('ja', [e]));
  assert.equal(v.valid, false);
  assert.ok(errHas(v, '禁用枢轴字段'));
  const e2 = mkEntry('ja', { definitionEn: 'a clear liquid' });
  assert.equal(validateLangGold(mkGold('ja', [e2])).valid, false);
  assert.equal(scanForbiddenKeys({ a: { b: [{ lemma_en: 'x' }] } }, 'ja').length, 1);
});

ok('非汉语包出现 definitionZh → 报错（中文不得作中介）；汉语别名合法', () => {
  const e = mkEntry('ja', { definitionZh: '无色透明的液体。' });
  const v = validateLangGold(mkGold('ja', [e]));
  assert.equal(v.valid, false);
  assert.ok(errHas(v, 'definitionZh'), JSON.stringify(v.errors));
  assert.ok(hasCode(auditLanguageIndependence('ja', { gold: mkGold('ja', [e]) }), 'PIVOT_FIELD'));
  const zhBoth = { ...mkEntry('zh'), text: '喝水。', surface: '水', span: [1, 2], conceptId: langConceptId('zh', '000001'), id: 'zh-g0001', definitionLang: '无色透明的液体。', definitionZh: '粮食磨成的粉。' };
  assert.ok(errHas(validateLangGold(mkGold('zh', [zhBoth])), '内容不一致'));
  const zhEntry = { ...mkEntry('zh'), text: '喝水。', surface: '水', span: [1, 2], definitionZh: '无色透明的液体。', conceptId: langConceptId('zh', '000001'), id: 'zh-g0001' };
  delete zhEntry.definitionLang;
  const vz = validateLangGold(mkGold('zh', [zhEntry]));
  assert.equal(vz.valid, true, JSON.stringify(vz.errors));
  assert.equal(readDefinitionLang(zhEntry, 'zh').field, 'definitionZh');
});

ok('定义为他语言文本 → 报错（ja 定义写成英文/韩文）', () => {
  const en = mkEntry('ja', { definitionLang: 'a clear transparent liquid made of hydrogen and oxygen' });
  assert.equal(validateLangGold(mkGold('ja', [en])).valid, false);
  const ko = mkEntry('ja', { definitionLang: '무색 투명한 액체' });
  const v = validateLangGold(mkGold('ja', [ko]));
  assert.equal(v.valid, false);
  assert.ok(errHas(v, '混入 Hangul'));
});

ok('拉丁字母语言：脚本检查必要非充分（告警/strict 报错）', () => {
  const de = mkEntry('de', { text: 'Ich trinke Wasser.', surface: 'Wasser', span: [11, 17], definitionLang: 'eine klare Flüssigkeit', definitionLanguage: undefined, conceptId: langConceptId('de', '000001'), id: 'de-g0001' });
  const v = validateLangGold(mkGold('de', [de]));
  assert.equal(v.valid, true, JSON.stringify(v.errors));
  assert.ok(v.warnings.some((w) => w.includes('拉丁字母文字')));
  const strict = validateLangGold(mkGold('de', [de]), { strictLatinTag: true });
  assert.equal(strict.valid, false);
  const wrongTag = validateLangGold(mkGold('de', [{ ...de, definitionLanguage: 'en' }]));
  assert.equal(wrongTag.valid, false);
  assert.ok(errHas(wrongTag, '声明语言 en ≠ sourceLanguage de'));
});

ok('span ↔ surface 一致 / verbatim↔conceptId（公理④）', () => {
  const bad = mkEntry('ja', { span: [0, 2] });
  assert.ok(errHas(validateLangGold(mkGold('ja', [bad])), 'surface 须等于 text.slice(span)'));
  const vb = mkEntry('ja', { verbatim: true, conceptId: langConceptId('ja', '000001') });
  assert.ok(errHas(validateLangGold(mkGold('ja', [vb])), 'verbatim=true 时 conceptId 须为 null'));
  const vn = mkEntry('ja', { verbatim: false, conceptId: null });
  assert.ok(errHas(validateLangGold(mkGold('ja', [vn])), 'conceptId 不得为 null'));
});

ok('独立ID空间：跨语言命名空间/裸数字ID 报错，legacy-compat 降级告警', () => {
  const cross = mkEntry('ja', { conceptId: langConceptId('ko', '000001') });
  const v = validateLangGold(mkGold('ja', [cross]));
  assert.equal(v.valid, false);
  assert.ok(errHas(v, '命名空间 ko ≠ sourceLanguage ja'));
  const bare = mkEntry('ja', { conceptId: 958 });
  assert.equal(validateLangGold(mkGold('ja', [bare])).valid, false);
  const legacy = validateLangGold(mkGold('ja', [bare]), { idMode: 'legacy-compat' });
  assert.equal(legacy.valid, true, JSON.stringify(legacy.errors));
  assert.equal(legacy.stats.legacyIds, 1);
  assert.ok(legacy.warnings.some((w) => w.includes('待审旧实现')));
  assert.equal(inLangIdSpace(958, 'ja', { idMode: 'band', bands: { ja: [700000, 700999] } }).ok, false);
  assert.equal(inLangIdSpace(700001, 'ja', { idMode: 'band', bands: { ja: [700000, 700999] } }).ok, true);
  assert.equal(inLangIdSpace(958, 'ja', { otherLangIds: new Map([[958, 'zh']]) }).ok, false);
  assert.deepEqual(parseConceptId('zh-TW:0001'), { kind: 'namespaced', lang: 'zh-TW', local: '0001', raw: 'zh-TW:0001' });
});

ok('ID段方案互斥校验（不侵占基础共享区）', () => {
  const good = checkIdBandPlan({ ja: [700000, 700999], ko: [701000, 701999] });
  assert.equal(good.valid, true, JSON.stringify(good.errors));
  const overlap = checkIdBandPlan({ ja: [700000, 701500], ko: [701000, 701999] });
  assert.equal(overlap.valid, false);
  assert.ok(overlap.errors.some((e) => e.includes('重叠')));
  const base = checkIdBandPlan({ ja: [100, 999] });
  assert.equal(base.valid, false);
  assert.ok(base.errors.some((e) => e.includes('基础共享区')));
});

ok('冻结签名：与主线 holdout 同算法（真实 holdout 签名逐字节复算）', () => {
  const ho = readJ('data/zh-sense-gold-holdout.json');
  assert.equal(ho.frozen, true);
  assert.equal(langGoldSignature(ho.entries), ho.signature, '框架签名算法须与 scripts/qa/gold-holdout.mjs 一致');
  const pkg = mkGold('ja', [mkEntry('ja')]);
  pkg.frozen = true; pkg.splitMethod = 'stratified-by-surface-proportional-lcg'; pkg.splitSeed = 1;
  pkg.signature = langGoldSignature(pkg.entries);
  assert.equal(verifyLangGoldSignature(pkg).valid, true);
  assert.equal(validateLangGold(pkg).valid, true);
  const tampered = { ...pkg, entries: [{ ...pkg.entries[0], domain: 'tampered' }] };
  assert.equal(verifyLangGoldSignature(tampered).valid, false);
  assert.ok(errHas(validateLangGold(tampered), '签名不符'));
});

ok('gold↔候选交叉核对：标识符可追溯本语言定义 + conceptId 一致', () => {
  const gold = mkGold('ja', [mkEntry('ja')]);
  const cand = mkCandidates('ja');
  assert.equal(crossCheckGoldCandidates(gold, cand).errors.length, 0);
  const drift = mkGold('ja', [mkEntry('ja', { conceptId: langConceptId('ja', '000002') })]);
  assert.ok(crossCheckGoldCandidates(drift, cand).errors.some((e) => e.includes('conceptId 与本语言候选不一致')));
  const unknown = mkGold('ja', [mkEntry('ja', { sense_key: 'no-such-sense' })]);
  assert.ok(crossCheckGoldCandidates(unknown, cand).errors.some((e) => e.includes('不在本语言候选索引')));
  const crossLang = crossCheckGoldCandidates(gold, mkCandidates('ko'));
  assert.ok(crossLang.errors.some((e) => e.includes('禁跨语言对照裁定')));
});

ok('真实 zh 数据只读复核：兼容归一 + 如实报迁移缺口（不冒充已迁移）', () => {
  const cand = readJ('data/zh-sense-candidates.json');
  const norm = normalizeLangCandidates(cand);
  assert.equal(norm.entries[0].senses[0].conceptId, cand.entries[0].senses[0].concept);
  assert.ok(norm.entries[0].senses[0].definitionLang);
  const vc = validateLangCandidates(cand, { idMode: 'legacy-compat' });
  assert.equal(vc.stats.senses, 1024);
  assert.equal(vc.valid, false, '现存 zh 候选未满足新规范：如实报缺口');
  assert.ok(errHas(vc, 'independentGold 须为 true'));
  const gloss = vc.errors.filter((e) => e.includes('外文括注'));
  assert.equal(gloss.length, 3, JSON.stringify(gloss));
  assert.ok(vc.warnings.some((w) => w.includes('旧中文候选格式')));
  assert.ok(vc.warnings.some((w) => w.includes('待审旧实现')));
  // 缺口修掉后应通过（证明校验器不是恒拒）：独立标记 + 去英文括注
  const fixed = structuredClone(norm);
  fixed.format = LANG_CANDIDATES_FORMAT;
  fixed.independentGold = true;
  for (const e of fixed.entries) for (const s of e.senses) {
    const strip = (t) => String(t ?? '').replace(/\s*\[[^\]]*\]/g, '');
    s.definitionLang = strip(s.definitionLang);
    if (s.definitionZh != null) s.definitionZh = strip(s.definitionZh);
  }
  const vf = validateLangCandidates(fixed, { idMode: 'legacy-compat' });
  assert.equal(vf.valid, true, JSON.stringify(vf.errors.slice(0, 6)));
  const gold = readJ('data/zh-sense-gold-draft.json');
  const vg = validateLangGold(gold, { idMode: 'legacy-compat' });
  assert.equal(vg.valid, false, '现存 zh gold 尚未含 definitionLang/evidence：框架如实报迁移缺口');
  assert.ok(errHas(vg, 'definitionLang 缺失'));
  assert.ok(errHas(vg, 'evidence'));
  assert.equal(vg.stats.legacyIds, gold.entries.filter((e) => e.conceptId != null).length);
});

console.log('== B. 无枢轴 harness（四条不变量机械断言）==');

ok('干净 ja 包 + 轨迹 → passed（四不变量全绿）', () => {
  const r = auditLanguageIndependence('ja', { gold: mkGold('ja', [mkEntry('ja')]), candidates: mkCandidates('ja'), mappingTrace: mkTrace('ja'), concepts: [{ ...mkSide('ja'), id: langConceptId('ja', '000001') }], opts: { requireTrace: true } });
  assert.equal(r.passed, true, JSON.stringify(r.violations));
  assert.deepEqual(r.invariants, { noLemmaEnAdjudication: true, noCrossLangConceptIdReuse: true, definitionInSourceLanguage: true, idSpaceIsolation: true });
  assert.equal(r.semanticApproval, false);
  assertLanguageIndependence('ja', { gold: mkGold('ja', [mkEntry('ja')]), mappingTrace: mkTrace('ja'), opts: { requireTrace: true } });
});

ok('不变量①：lemma_en 裁判 / legacy 模式 / 翻译依据 / 英文锚点 → 违规', () => {
  const base = { gold: mkGold('ja', [mkEntry('ja')]), candidates: mkCandidates('ja') };
  const legacy = auditLanguageIndependence('ja', { ...base, mappingTrace: mkTrace('ja', { mode: 'legacy' }), opts: { requireTrace: true } });
  assert.equal(legacy.passed, false); assert.ok(hasCode(legacy, 'PIVOT_MODE'));
  const anchor = auditLanguageIndependence('ja', { ...base, mappingTrace: mkTrace('ja', { anchorLanguage: 'en' }) });
  assert.ok(hasCode(anchor, 'PIVOT_ANCHOR'));
  const pivot = auditLanguageIndependence('ja', { ...base, mappingTrace: mkTrace('ja', { pivot: 'en' }) });
  assert.ok(hasCode(pivot, 'PIVOT_ANCHOR'));
  const matched = auditLanguageIndependence('ja', { ...base, mappingTrace: mkTrace('ja', { steps: [{ kind: 'coordinate', lang: 'ja', matchedOn: 'lemma_en', decisionBasis: 'source-language-definition' }] }) });
  assert.ok(hasCode(matched, 'PIVOT_MATCH_BASIS'));
  const basis = auditLanguageIndependence('ja', { ...base, mappingTrace: mkTrace('ja', { steps: [{ kind: 'definition', lang: 'ja', decisionBasis: 'translation' }] }) });
  assert.ok(hasCode(basis, 'PIVOT_DECISION_BASIS'));
  const reads = auditLanguageIndependence('ja', { ...base, mappingTrace: mkTrace('ja', { steps: [{ kind: 'definition', lang: 'ja', reads: ['lemma_en', 'definitionZh'], decisionBasis: 'source-language-definition' }] }) });
  assert.ok(hasCode(reads, 'PIVOT_INPUT'));
  const evalBasis = auditLanguageIndependence('ja', { ...base, mappingTrace: mkTrace('ja', { evaluations: [{ basis: 'lemma_en', truthFrom: 'en' }] }) });
  assert.ok(hasCode(evalBasis, 'PIVOT_EVAL_BASIS'));
  const field = auditLanguageIndependence('ja', { gold: mkGold('ja', [mkEntry('ja', { lemma_en: 'water' })]), mappingTrace: mkTrace('ja') });
  assert.ok(hasCode(field, 'PIVOT_FIELD'));
});

ok('不变量①：轨迹经他语言中介步骤 / 翻译步骤 → 违规', () => {
  const via = auditLanguageIndependence('ja', { mappingTrace: mkTrace('ja', { steps: [{ kind: 'definition', lang: 'en', decisionBasis: 'source-language-definition' }] }) });
  assert.ok(hasCode(via, 'PIVOT_TRACE_STEP'));
  const translate = auditLanguageIndependence('ja', { mappingTrace: mkTrace('ja', { steps: [{ kind: 'translate', lang: 'ja', decisionBasis: 'source-language-definition' }] }) });
  assert.ok(hasCode(translate, 'PIVOT_TRACE_STEP'));
  const machine = auditLanguageIndependence('ja', { mappingTrace: mkTrace('ja'), opts: { requireTrace: true } });
  assert.equal(machine.passed, true, 'diwen 机器坐标层步骤语言中立，不算中介');
});

ok('不变量②④：跨语言 conceptId 复用 / ID 注册表碰撞 / pre-merge 等同声明 → 违规', () => {
  const cross = auditLanguageIndependence('ja', { gold: mkGold('ja', [mkEntry('ja', { conceptId: langConceptId('ko', '000001') })]), mappingTrace: mkTrace('ja') });
  assert.ok(hasCode(cross, 'CROSS_LANG_ID'));
  const jaPkg = { lang: 'ja', gold: mkGold('ja', [mkEntry('ja', { conceptId: 958 })]) };
  const zhPkg = { lang: 'zh', gold: mkGold('zh', [{ ...mkEntry('zh'), text: '喝水。', surface: '水', span: [1, 2], conceptId: 958, id: 'zh-g0001', definitionLang: '无色透明的液体。' }]) };
  const reg = buildIdRegistry([jaPkg, zhPkg]);
  assert.deepEqual([...reg.get(958)], ['ja', 'zh']);
  const collide = auditLanguageIndependence('ja', { ...jaPkg, idRegistry: reg, opts: { idMode: 'legacy-compat' } });
  assert.ok(hasCode(collide, 'ID_SPACE_COLLISION'));
  const shared = auditLanguageIndependence('ja', { mappingTrace: mkTrace('ja', { steps: [{ kind: 'coordinate', lang: 'ja', decisionBasis: 'diwen-coordinate', equivalentTo: 'ko:000001' }] }) });
  assert.ok(hasCode(shared, 'PREMERGE_SHARED_ID'));
  const idSpace = auditLanguageIndependence('ja', { mappingTrace: mkTrace('ja', { idSpace: 'shared' }) });
  assert.ok(hasCode(idSpace, 'ID_SPACE_NOT_ISOLATED'));
  assert.equal(collectLangIds('ja', { gold: mkGold('ja', [mkEntry('ja')]) }).size, 1);
});

ok('不变量③：定义非本语言 / 缺定义 / 评测标识符不可追溯 → 违规', () => {
  const enDef = auditLanguageIndependence('ja', { gold: mkGold('ja', [mkEntry('ja', { definitionLang: 'clear liquid' })]) });
  assert.ok(hasCode(enDef, 'DEFINITION_NOT_SOURCE_LANG'));
  const noDef = mkEntry('ja'); delete noDef.definitionLang;
  assert.ok(hasCode(auditLanguageIndependence('ja', { gold: mkGold('ja', [noDef]) }), 'DEFINITION_MISSING'));
  const untraceable = auditLanguageIndependence('ja', { gold: mkGold('ja', [mkEntry('ja', { sense_key: 'ghost' })]), candidates: mkCandidates('ja') });
  assert.ok(hasCode(untraceable, 'EVAL_ID_UNTRACEABLE'));
});

ok('启用前门禁：requireTrace 缺轨迹 → 违规；批量审计 + 断言抛错', () => {
  const noTrace = auditLanguageIndependence('ja', { gold: mkGold('ja', [mkEntry('ja')]), opts: { requireTrace: true } });
  assert.ok(hasCode(noTrace, 'TRACE_MISSING'));
  assert.throws(() => assertLanguageIndependence('ja', { mappingTrace: mkTrace('ja', { mode: 'legacy' }), opts: { requireTrace: true } }), /语言独立性审计失败/);
  const all = auditAllLanguages([
    { lang: 'ja', gold: mkGold('ja', [mkEntry('ja')]), candidates: mkCandidates('ja'), mappingTrace: mkTrace('ja'), opts: { requireTrace: true } },
    { lang: 'ko', gold: mkGold('ko', [mkEntry('ko')]), candidates: mkCandidates('ko'), mappingTrace: mkTrace('ko'), opts: { requireTrace: true } },
  ]);
  assert.equal(all.passed, true, JSON.stringify(all.results.map((r) => r.violations)));
  assert.equal(all.collisions.length, 0);
  assert.equal(all.languages, 2);
});

ok('英语只是普通语言：en 独立包同样受门禁（无规范名特权）', () => {
  const enEntry = mkEntry('en', { text: 'I drink water.', surface: 'water', span: [8, 13], definitionLang: 'a clear transparent liquid', definitionLanguage: 'en', conceptId: langConceptId('en', '000001'), id: 'en-g0001' });
  const r = auditLanguageIndependence('en', { gold: mkGold('en', [enEntry]), mappingTrace: mkTrace('en'), opts: { requireTrace: true, strictLatinTag: true } });
  assert.equal(r.passed, true, JSON.stringify(r.violations));
  const legacyEn = auditLanguageIndependence('en', { gold: mkGold('en', [enEntry]), mappingTrace: mkTrace('en', { mode: 'legacy' }) });
  assert.equal(legacyEn.passed, true, 'en 自身 lemma 不构成枢轴，但留待审告警');
  assert.ok(legacyEn.warnings.some((w) => w.includes('待审旧实现')));
});

console.log('== C. 后置合并门禁 ==');

const fullStatus = () => Object.fromEntries(KNOWN_LANGUAGES.map((l) => [l, { status: 'mapped', independencePassed: true, goldTraceable: true, goldSignature: 'sig-' + l }]));

ok('前置：只中文 mapped 其他 paused → 恒 blocked（暂停≠完成）', () => {
  const cur = { zh: { status: 'mapped', independencePassed: true, goldTraceable: true }, 'zh-TW': { status: 'mapping' } };
  const g = canProposeMerge(cur);
  assert.equal(g.allowed, false);
  assert.equal(g.requiredCount, 27);
  assert.ok(g.blockers.some((b) => b.code === 'PAUSED_NOT_COMPLETE' || b.code === 'STATUS_MISSING'));
  assert.ok(g.blockers.some((b) => b.lang === 'zh-TW' && b.code === 'NOT_MAPPED'));
  const paused = canProposeMerge({ ...fullStatus(), ja: 'paused' });
  assert.equal(paused.allowed, false);
  assert.ok(paused.blockers.some((b) => b.code === 'PAUSED_NOT_COMPLETE'));
  assert.equal(canProposeMerge(fullStatus()).allowed, true);
  assert.equal(canProposeMerge(fullStatus()).mergeRateTarget, null);
});

ok('前置：mapped 但独立性审计/gold 可追溯缺失 → blocked', () => {
  const s = fullStatus(); s.ja = { status: 'mapped', independencePassed: false, goldTraceable: true };
  const g = canProposeMerge(s);
  assert.equal(g.allowed, false);
  assert.ok(g.blockers.some((b) => b.code === 'INDEPENDENCE_UNVERIFIED'));
  const s2 = fullStatus(); s2.ko = { status: 'mapped', independencePassed: true, goldTraceable: false };
  assert.ok(canProposeMerge(s2).blockers.some((b) => b.code === 'GOLD_NOT_TRACEABLE'));
  assert.deepEqual(normalizeLangsStatus([{ lang: 'ja', status: 'mapped' }])[0].status, 'mapped');
});

ok('前置：缩小范围须主人显式授权', () => {
  const narrow = canProposeMerge({ ja: { status: 'mapped', independencePassed: true, goldTraceable: true }, ko: { status: 'mapped', independencePassed: true, goldTraceable: true } }, { scope: ['ja', 'ko'] });
  assert.equal(narrow.allowed, false);
  assert.ok(narrow.blockers.some((b) => b.code === 'SCOPE_NARROWED_UNAUTHORIZED'));
  const auth = canProposeMerge({ ja: { status: 'mapped', independencePassed: true, goldTraceable: true }, ko: { status: 'mapped', independencePassed: true, goldTraceable: true } }, { scope: ['ja', 'ko'], ownerAuthorization: true });
  assert.equal(auth.allowed, true);
  assert.equal(auth.requiresOwnerAuthorization, false);
});

const gateOk = () => canProposeMerge(fullStatus());
const indOk = { ja: { passed: true }, ko: { passed: true } };
const pairOk = () => ({ level: 'sense', basis: 'structural-coordinate-identity', a: mkSide('ja'), b: mkSide('ko') });

ok('门禁未过 → 全部 pending（不默认合并）', () => {
  const r = proposeMergeCandidates('ja', 'ko', [pairOk()], { gate: canProposeMerge({ zh: 'mapped' }) });
  assert.equal(r.blocked, true);
  assert.equal(r.mergeable.length, 0);
  assert.equal(r.pending.length, 1);
  assert.deepEqual(r.pending[0].codes, ['PRECONDITION_UNMET']);
  const noGate = proposeMergeCandidates('ja', 'ko', [pairOk()], {});
  assert.equal(noGate.blocked, true);
  assert.deepEqual(noGate.pending[0].codes, ['PRECONDITION_UNVERIFIED']);
  const noInd = proposeMergeCandidates('ja', 'ko', [pairOk()], { gate: gateOk() });
  assert.deepEqual(noInd.pending[0].codes, ['INDEPENDENCE_AUDIT_MISSING']);
  const same = proposeMergeCandidates('ja', 'ja', [pairOk()], { gate: gateOk(), independence: indOk });
  assert.equal(same.blocked, true);
});

ok('判据1-4 全过 + M1–M4 → mergeable（结构恒等，可逆 overlay）', () => {
  const r = proposeMergeCandidates('ja', 'ko', [pairOk()], { gate: gateOk(), independence: indOk });
  assert.equal(r.blocked, false);
  assert.equal(r.summary.mergeable, 1, JSON.stringify(r.pending));
  assert.equal(r.summary.pending, 0);
  const m = r.mergeable[0];
  assert.equal(m.basis, 'structural-coordinate-identity');
  assert.equal(m.proof.M2.ok, true);
  assert.equal(m.proof.M3.ok, true);
  assert.equal(m.proof.M4.ok, true);
  assert.equal(m.coordinateKey, langSemanticKeyOf(mkSide('ja')).key);
  assert.equal(m.overlay.pivot, false);
  assert.equal(m.overlay.sources.length, 2);
  assert.equal(m.reversibility.valid, true);
  assert.equal(m.overlay.unmerge.languageEntriesDeleted, 0);
  assert.equal(r.mergeRateTarget, null);
  assert.equal(r.policy.thresholdForbidden, true);
});

ok('可逆追溯：unmerge 往返还原两侧原义项（加法式，零删除）', () => {
  const overlay = buildMergeOverlay(pairOk(), langSemanticKeyOf(mkSide('ja')).key, { langA: 'ja', langB: 'ko' });
  assert.equal(verifyMergeReversibility(overlay).valid, true);
  const un = unmergeOverlay(overlay);
  assert.equal(un.ok, true);
  assert.equal(un.overlayRemoved, overlay.overlayId);
  assert.deepEqual(un.restored.map((x) => x.conceptId), ['ja:000001', 'ko:000001']);
  assert.equal(un.restored[0].definitionLang, JA_DEF);
  assert.equal(un.restored[1].definitionLang, KO_DEF);
  assert.equal(un.languageEntriesDeleted, 0);
  const again = buildMergeOverlay(pairOk(), langSemanticKeyOf(mkSide('ja')).key, { langA: 'ja', langB: 'ko' });
  assert.equal(again.overlayId, overlay.overlayId, 'overlayId 确定性派生（无时间戳）');
  const broken = { ...overlay, sources: [overlay.sources[0]] };
  assert.equal(verifyMergeReversibility(broken).valid, false);
});

ok('判据2/3：坐标不恒等 → independent + T2 类型化链接（不共享ID）', () => {
  const p = pairOk(); p.b = mkSide('ko', { nsm: ['SOMETHING', 'FEEL'] });
  const r = proposeMergeCandidates('ja', 'ko', [p], { gate: gateOk(), independence: indOk });
  assert.equal(r.summary.independent, 1);
  assert.equal(r.mergeable.length, 0);
  assert.deepEqual(r.independent[0].codes, ['COORDINATE_DIFF']);
  assert.equal(r.independent[0].link.sharedId, false);
  assert.ok(['overlaps', 'broader', 'narrower'].includes(r.independent[0].link.type));
  assert.ok(r.independent[0].diff.some((d) => d.component === 'nsm'));
  const fieldDiff = pairOk(); fieldDiff.b = mkSide('ko', { field: 'artifact' });
  assert.equal(proposeMergeCandidates('ja', 'ko', [fieldDiff], { gate: gateOk(), independence: indOk }).summary.independent, 1);
});

ok('T0 硬红线：emic / 假朋友 / 不对称多义 → independent（禁合并）', () => {
  const emic = pairOk(); emic.a = mkSide('ja', { surface: '面子', sense_key: 'face-social', emic: true });
  const r1 = proposeMergeCandidates('ja', 'ko', [emic], { gate: gateOk(), independence: indOk });
  assert.equal(r1.summary.independent, 1);
  assert.ok(r1.independent[0].codes.includes('T0_EMIC'));
  assert.equal(r1.independent[0].link.type, 'culture-note');
  const ff = pairOk(); ff.a = mkSide('ja', { falseFriend: true });
  assert.ok(proposeMergeCandidates('ja', 'ko', [ff], { gate: gateOk(), independence: indOk }).independent[0].codes.includes('T0_FALSE_FRIEND'));
  const word = pairOk(); word.level = 'word'; word.a = mkSide('ja', { senseCount: 3, residualSenses: ['water-idiom'] }); word.b = mkSide('ko', { senseCount: 2 });
  const r3 = proposeMergeCandidates('ja', 'ko', [word], { gate: gateOk(), independence: indOk });
  assert.equal(r3.summary.independent, 1);
  assert.ok(r3.independent[0].codes.includes('T0_ASYMMETRIC_POLYSEMY'));
  assert.equal(checkT0({ a: { emic: true }, b: {} }).forbidden, true);
});

ok('无证据 → pending（反例/适用范围/角色/emic/结构条件缺失）', () => {
  const noCounter = pairOk(); noCounter.a = mkSide('ja', { counterexamples: [] });
  const r = proposeMergeCandidates('ja', 'ko', [noCounter], { gate: gateOk(), independence: indOk });
  assert.equal(r.summary.pending, 1);
  assert.ok(r.pending[0].codes.includes('COUNTEREXAMPLE_MISSING'));
  assert.equal(r.mergeable.length, 0);
  const noEmic = pairOk(); delete noEmic.b.emic;
  assert.ok(proposeMergeCandidates('ja', 'ko', [noEmic], { gate: gateOk(), independence: indOk }).pending[0].codes.includes('EMIC_UNAUDITED'));
  const noScope = pairOk(); noScope.a = mkSide('ja', { scope: '' });
  assert.ok(proposeMergeCandidates('ja', 'ko', [noScope], { gate: gateOk(), independence: indOk }).pending[0].codes.includes('SCOPE_MISSING'));
  const textOnly = pairOk(); textOnly.a = mkSide('ja', { semanticConditions: undefined });
  const rt = proposeMergeCandidates('ja', 'ko', [textOnly], { gate: gateOk(), independence: indOk });
  assert.ok(rt.pending[0].codes.includes('CONDITIONS_NOT_STRUCTURAL'));
  const nl = pairOk(); nl.b = mkSide('ko', { semanticConditions: ['무색 투명한 액체'] });
  assert.ok(proposeMergeCandidates('ja', 'ko', [nl], { gate: gateOk(), independence: indOk }).pending[0].codes.includes('CONDITIONS_NOT_STRUCTURAL'));
});

ok('禁译词相同/拼写相似/旧ID相同/阈值/模型投票作为合并依据', () => {
  for (const basis of ['translation-match', 'spelling-similarity', 'legacy-id-equality', 'model-vote', 'shared-english-label']) {
    const p = pairOk(); p.basis = basis;
    const r = proposeMergeCandidates('ja', 'ko', [p], { gate: gateOk(), independence: indOk });
    assert.equal(r.summary.pending, 1, basis);
    assert.deepEqual(r.pending[0].codes, ['FORBIDDEN_BASIS']);
  }
  const th = pairOk(); th.similarityScore = 0.97;
  assert.deepEqual(proposeMergeCandidates('ja', 'ko', [th], { gate: gateOk(), independence: indOk }).pending[0].codes, ['THRESHOLD_FORBIDDEN']);
  const dissent = pairOk(); dissent.modelVotes = [{ family: 'f1', verdict: 'MERGEABLE' }, { family: 'f2', verdict: 'MERGEABLE' }, { family: 'f3', verdict: 'PARTIAL' }];
  const rd = proposeMergeCandidates('ja', 'ko', [dissent], { gate: gateOk(), independence: indOk });
  assert.deepEqual(rd.pending[0].codes, ['MODEL_DISSENT']);
  const small = pairOk(); small.modelVotes = [{ family: 'f1', verdict: 'MERGEABLE' }, { family: 'f2', verdict: 'MERGEABLE' }];
  assert.deepEqual(proposeMergeCandidates('ja', 'ko', [small], { gate: gateOk(), independence: indOk }).pending[0].codes, ['MODEL_PANEL_TOO_SMALL']);
  const unanim = pairOk(); unanim.modelVotes = [{ family: 'f1', verdict: 'MERGEABLE' }, { family: 'f2', verdict: 'MERGEABLE' }, { family: 'f3', verdict: 'MERGEABLE' }];
  const ru = proposeMergeCandidates('ja', 'ko', [unanim], { gate: gateOk(), independence: indOk });
  assert.equal(ru.summary.mergeable, 1, '全票只是过滤器；证书仍是结构恒等');
  assert.equal(ru.mergeable[0].modelVotes.role, 'filter-not-certificate');
});

ok('M1/M2 词级双射：基数对等 + 逐点恒等 + 单射满射', () => {
  const sensesA = [mkSide('ja'), mkSide('ja', { sense_key: 'water-idiom', semanticConditions: ['SAY', 'feat:idiom'], nsm: ['SAY'], place: [{ role: 'C', type: 'Process' }], s3b: 7 })];
  const sensesB = [mkSide('ko'), mkSide('ko', { sense_key: 'water-idiom', semanticConditions: ['SAY', 'feat:idiom'], nsm: ['SAY'], place: [{ role: 'C', type: 'Process' }], s3b: 7 })];
  const bij = checkM2Bijection(sensesA, sensesB);
  assert.equal(bij.ok, true, JSON.stringify(bij.failures));
  assert.equal(bij.beta.length, 2);
  assert.equal(checkM1(2, 2, 'word').pass, true);
  assert.equal(checkM1(2, 3, 'word').pass, false);
  const broken = checkM2Bijection(sensesA, [sensesB[0], mkSide('ko', { sense_key: 'other', nsm: ['FEEL'] })]);
  assert.equal(broken.ok, false);
  assert.ok(broken.failures.some((f) => f.code === 'M2_NO_IMAGE'));
  const word = pairOk(); word.level = 'word'; word.sensesA = sensesA; word.sensesB = sensesB;
  word.a = mkSide('ja', { senseCount: 2 }); word.b = mkSide('ko', { senseCount: 2 });
  const rw = proposeMergeCandidates('ja', 'ko', [word], { gate: gateOk(), independence: indOk });
  assert.equal(rw.summary.mergeable, 1, JSON.stringify(rw.pending) + JSON.stringify(rw.independent));
  assert.equal(rw.mergeable[0].proof.M1.pass, true);
  assert.equal(rw.mergeable[0].proof.M2.beta.length, 2);
  const asym = { ...word, sensesB: [sensesB[0]] }; asym.b = mkSide('ko', { senseCount: 1 });
  assert.equal(proposeMergeCandidates('ja', 'ko', [asym], { gate: gateOk(), independence: indOk }).summary.independent, 1);
});

ok('M3/M4：文化残留 / S3b 不一致 / 角色冲突 / 搭配限制未证明', () => {
  assert.equal(checkM3(mkSide('ja'), mkSide('ko', { emic: true })).ok, false);
  assert.equal(checkM3(mkSide('ja'), mkSide('ko', { cultureResidue: true })).failures[0].code, 'M3_CULTURE_RESIDUE');
  assert.equal(checkM4(mkSide('ja'), mkSide('ko', { s3b: 9 })).failures[0].code, 'M4_S3B_DIFF');
  assert.equal(checkM4(mkSide('ja'), mkSide('ko', { grammaticalRoles: ['C'] })).failures[0].code, 'M4_ROLES_DIFF');
  const noConstraints = checkM4(mkSide('ja', { collocationConstraints: undefined }), mkSide('ko'));
  assert.ok(noConstraints.missing.some((m) => m.code === 'M4_COLLOCATION_CONSTRAINTS_MISSING'));
  const diffConstraints = checkM4(mkSide('ja'), mkSide('ko', { collocationConstraints: ['feat:intransitive'] }));
  assert.ok(diffConstraints.missing.some((m) => m.code === 'M4_COLLOCATION_UNPROVEN'));
  const proven = checkM4(mkSide('ja'), mkSide('ko', { collocationConstraints: ['feat:intransitive'] }), { collocationCompatibility: { compatible: true, evidence: '两侧本语言搭配限制均允许及物/不及物交替，反例已枚举' } });
  assert.equal(proven.ok, true);
  const p = pairOk(); p.b = mkSide('ko', { s3b: 9 });
  const r = proposeMergeCandidates('ja', 'ko', [p], { gate: gateOk(), independence: indOk });
  assert.equal(r.summary.independent, 1);
  assert.ok(r.independent[0].codes.includes('M4_S3B_DIFF'));
});

ok('结构键：不含 surface/lemma_en/旧ID；同语言内可去重，跨语言须结构 token', () => {
  const a = langSemanticKeyOf(mkSide('ja'));
  const b = langSemanticKeyOf(mkSide('ko'));
  assert.equal(a.structural, true);
  assert.equal(a.key, b.key, '两侧独立归纳的结构坐标恒等');
  assert.equal(a.key.includes('水'), false);
  assert.equal(a.key.includes('물'), false);
  assert.equal(a.key.includes('ja:000001'), false);
  const spelling = langSemanticKeyOf(mkSide('ko', { surface: ' totally-different-spelling ' }));
  assert.equal(spelling.key, b.key, '拼写不参与坐标键（禁拼写相似合并）');
  assert.equal(isStructuralCondition('SOMETHING'), true);
  assert.equal(isStructuralCondition('T:Object'), true);
  assert.equal(isStructuralCondition('feat:liquid'), true);
  assert.equal(isStructuralCondition('무색 액체'), false);
  assert.equal(langSemanticKeyOf({ definitionLang: JA_DEF }).structural, false);
  assert.equal(checkCoordinate(mkSide('ja')).valid, true);
  assert.equal(checkCoordinate(mkSide('ja', { bfo_type: 'NotABfoNode' })).valid, false);
  assert.equal(checkCoordinate(mkSide('ja', { nsm: ['NOT_A_PRIMITIVE'] })).valid, false);
  assert.equal(typedLinkFor([{ component: 'nsm' }]).sharedId, false);
});

ok('义项清单从本语言候选独立取（M1 基数不经他语言）', () => {
  const inv = senseInventoryFromCandidates(mkCandidates('ja'));
  assert.equal(inv.lang, 'ja');
  assert.equal(inv.inventory.get('水').length, 2);
  const p = pairOk(); p.level = 'word'; p.a = mkSide('ja', { senseCount: undefined }); p.b = mkSide('ko', { senseCount: undefined });
  p.sensesA = inv.inventory.get('水'); p.sensesB = senseInventoryFromCandidates(mkCandidates('ko')).inventory.get('물');
  const r = proposeMergeCandidates('ja', 'ko', [p], { gate: gateOk(), independence: indOk, candidatesA: mkCandidates('ja'), candidatesB: mkCandidates('ko') });
  assert.equal(r.mergeable.length + r.independent.length + r.pending.length, 1);
});

console.log('== D. 复用主线语言无关门禁（ITA α / holdout 签名）==');

ok('Krippendorff α 门禁语言无关：ja 本语言义项键标注可直接复用', () => {
  const annotations = [['water-h2o', 'water-h2o', 'water-h2o'], ['water-h2o', 'water-idiom', 'water-h2o'], ['water-idiom', 'water-idiom', 'water-idiom'], ['water-h2o', 'water-h2o', null]];
  const a = krippendorffAlphaNominal(annotations);
  assert.ok(a.alpha > 0.6, JSON.stringify(a));
  const verdict = agreementVerdict(a.alpha);
  assert.equal(verdict.semanticApproval, false, 'α 一致 ≠ 语义正确');
  assert.ok(['publishable', 'tentative', 'review'].includes(verdict.verdict));
  const perfect = krippendorffAlphaNominal([['s1', 's1'], ['s2', 's2']]);
  assert.equal(agreementVerdict(perfect.alpha).verdict, 'publishable');
  const low = krippendorffAlphaNominal([['s1', 's2'], ['s2', 's1'], ['s1', 's2'], ['s2', 's1']]);
  assert.equal(agreementVerdict(low.alpha).publishable, false);
});

ok('α 不得充当合并证书（结构验证才是证书）', () => {
  const p = pairOk(); p.basis = 'model-vote'; p.alpha = 0.95;
  const r = proposeMergeCandidates('ja', 'ko', [p], { gate: gateOk(), independence: indOk });
  assert.equal(r.summary.mergeable, 0);
  assert.deepEqual(r.pending[0].codes, ['FORBIDDEN_BASIS']);
});

ok('字符集/定义工具边界：空文本、纯符号、未知语言', () => {
  assert.equal(checkSourceLanguageScript('', 'ja').ok, false);
  assert.equal(checkSourceLanguageScript('12345', 'ja').ok, true);
  assert.equal(checkSourceLanguageScript('물', 'unknown-lang').ok, false);
  assert.equal(checkSourceLanguageScript(JA_DEF, 'ja').ok, true);
  assert.equal(checkSourceLanguageScript(KO_DEF, 'ko').ok, true);
});

console.log(JSON.stringify({
  passed, total: passed,
  role: '全27语言独立映射框架 draft 自检：schema/无枢轴四不变量/后置合并四判据+M1–M4/可逆overlay/ITA α 与 holdout 签名复用',
  readOnly: true, semanticApproval: false, requiresHumanReview: true,
  note: '框架就绪供之后启用；本自检不做任何实际语言映射，不改 src/ data/ tests/',
}, null, 2));