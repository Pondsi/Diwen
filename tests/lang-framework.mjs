// 全27语言独立映射框架验收（standalone）。硬规则 docs/LANGUAGE-INDEPENDENT-MAPPING.md。
// 覆盖：注册表27/默认active=['zh']/暂停拒/zh委托零回归/lang-local ID隔离/启用gate/无枢轴/合并门禁锁/resolveMode一致。
import assert from 'node:assert';
import { LANG_CODES, listLanguages, assertRegistryInvariants, getLangConfig, BASE_ID_SPACE_OWNER } from '../src/mapping/lang/lang-registry.js';
import { mapLanguage, isLangLocalId, loadLangConcepts, crossLanguageMergeGate, assertMergeAllowed, proposeCrossLanguageMerge, legacySurfaceForms, evaluateLanguage, resetCompletionRegistry } from '../src/mapping/lang/independent-mapping.js';
import { enableLanguage, disableLanguage, isLanguageActive, activeLanguages, resetLangSwitch, checkEnableGate } from '../src/mapping/lang/enable-switch.js';
import { resolveMode } from '../src/mapping/index.js';

let pass = 0; const ok = (n, f) => { f(); pass++; console.log('PASS', n); };

// 合成 eo 独立资产（inline，不触碰仓库 data/）。
const eoConcepts = { format: 'diwen-lang-concepts/1', sourceLanguage: 'eo', anchor: 'self', independent: true, semanticApproval: false,
  entries: [{ localId: 'eo:1', surface: 'akvo', definition: 'Likva substanco, H2O.', source: 'eo-test', forms: ['akvon'] },
            { localId: 'eo:2', surface: 'lumo', definition: 'Videbla energio.', source: 'eo-test' }] };
const eoCandidates = { format: 'diwen-lang-sense-candidates/1', sourceLanguage: 'eo', anchor: 'self', semanticApproval: false,
  entries: [{ surface: 'akvo', senses: [{ sense_key: 'water', concept: 'eo:1', definition: 'H2O.', source: 'eo-test' }] },
            { surface: 'lumo', senses: [{ sense_key: 'light', concept: 'eo:2', definition: 'Lumo.', source: 'eo-test' }] }] };
const eoGold = { format: 'diwen-lang-sense-gold/1', sourceLanguage: 'eo', anchor: 'self', independentGold: true, semanticApproval: false,
  entries: [{ id: 'e1', text: 'akvo', surface: 'akvo', span: [0, 4], sense_key: 'water', conceptId: 'eo:1', verbatim: false, domain: 'test' }] };
const eoOpts = { concepts: eoConcepts, candidates: eoCandidates, gold: eoGold };

ok('注册表27语言', () => assert.strictEqual(LANG_CODES.length, 27));
ok('注册表invariant', () => assertRegistryInvariants());
ok('每语言anchor=self', () => { for (const c of LANG_CODES) assert.strictEqual(getLangConfig(c).anchor, 'self'); });
ok('基础ID空间归zh', () => assert.strictEqual(BASE_ID_SPACE_OWNER, 'zh'));
ok('默认生效active=[zh]', () => assert.deepStrictEqual(activeLanguages(), ['zh']));
ok('ja默认暂停', () => assert.strictEqual(isLanguageActive('ja'), false));
ok('resolveMode undefined→zh', () => assert.strictEqual(resolveMode({}), 'zh'));
ok('resolveMode zh→zh', () => assert.strictEqual(resolveMode({ lang: 'zh' }), 'zh'));
ok('resolveMode legacy→legacy', () => assert.strictEqual(resolveMode({ lang: 'legacy' }), 'legacy'));
ok('resolveMode null→throw', () => assert.throws(() => resolveMode({ lang: null }), RangeError));
ok('resolveMode ja暂停→throw', () => assert.throws(() => resolveMode({ lang: 'ja' }), RangeError));

await (async () => {
  ok('ja mapLanguage暂停拒', () => assert.rejects(() => mapLanguage('水', 'ja'), /暂停/));
  const zh = await mapLanguage('他打开了门', 'zh', { model: 'off' });
  ok('zh委托mapChinese契约非空', () => assert.ok(zh.contract && zh.contract.words.length > 0));
  ok('zh机械层mode=zh(无英文裁判)', () => assert.ok(zh.mechanical && (zh.mechanical.lang === 'zh' || zh.mechanical.lang === 'mixed')));
  ok('zh idSpace=base-zh', () => assert.strictEqual(zh.idSpace, 'base-zh'));
})();

ok('lang-local ID判定', () => { assert.strictEqual(isLangLocalId('eo:1', 'eo'), true); assert.strictEqual(isLangLocalId(965, 'eo'), false); assert.strictEqual(isLangLocalId('ja:1', 'eo'), false); });
ok('数字基础ID对他语言非法', () => assert.strictEqual(isLangLocalId('965', 'eo'), false));
ok('启用gate缺资产拒', () => assert.throws(() => enableLanguage('de'), /启用被拒/));
ok('forbidden枢轴字段拒(lemma_en)', () => { const bad = { ...eoConcepts, entries: [{ ...eoConcepts.entries[0], lemma_en: 'water' }] }; assert.throws(() => loadLangConcepts('eo', { concepts: bad }), /禁止字段|lemma_en/); });
ok('他语言ID概念表拒', () => { const bad = { ...eoConcepts, entries: [{ ...eoConcepts.entries[0], localId: 'ja:1' }] }; assert.throws(() => loadLangConcepts('eo', { concepts: bad }), /localId/); });

// 正路径：备齐资产启用 eo → 映射 lang-local ID。
const en = enableLanguage('eo', eoOpts);
ok('eo启用成功(gate过)', () => assert.strictEqual(en.active, true));
ok('eo启用后active', () => assert.strictEqual(isLanguageActive('eo'), true));
const eoRes = await mapLanguage('akvo kaj lumo', 'eo', eoOpts);
ok('eo映射产lang-local ID', () => assert.ok(eoRes.ids.every((id) => isLangLocalId(id, 'eo'))));
ok('eo映射无数字基础ID', () => assert.ok(!eoRes.ids.some((id) => typeof id === 'number')));
ok('eo idSpace=lang-local', () => assert.strictEqual(eoRes.idSpace, 'lang-local'));
ok('eo invariant审计过', () => assert.strictEqual(eoRes.invariant.noCrossLanguageIdReuse, true));
const eoEval = await evaluateLanguage('eo', eoOpts);
ok('eo评测independentEvaluation', () => assert.strictEqual(eoEval.independentEvaluation, true));
ok('eo评测无英文裁判', () => assert.strictEqual(eoEval.englishJudge, false));
disableLanguage('eo');
ok('disable不删数据(资产仍可加载)', () => assert.ok(loadLangConcepts('eo', eoOpts).entries.length === 2));
ok('disable后eo暂停', () => assert.strictEqual(isLanguageActive('eo'), false));

ok('历史表层包morphology-only(0共享ID)', () => { const f = legacySurfaceForms('de'); assert.strictEqual(f.sharedIdsReturned, 0); assert.strictEqual(f.idSpaceDiscarded, true); assert.ok(f.size > 0); });
ok('合并门禁默认锁死', () => assert.strictEqual(crossLanguageMergeGate().open, false));
ok('assertMergeAllowed锁抛', () => assert.throws(() => assertMergeAllowed(), /门禁未开/));
ok('proposeMerge门禁锁抛', () => assert.throws(() => proposeCrossLanguageMerge('eo', 'ja', {}), /门禁未开/));
resetCompletionRegistry(); resetLangSwitch();
ok('reset后active=[zh]', () => assert.deepStrictEqual(activeLanguages(), ['zh']));

console.log(`\nlang-framework: 通过 ${pass}/${pass}`);