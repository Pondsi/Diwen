# 全27语言独立映射框架（就绪，待启用）

状态：**框架已实现并集成 `src/mapping/lang/`，除 zh 外全部语言运行时暂停**。本框架不构成恢复其他语言映射工作的授权（[LANGUAGE-INDEPENDENT-MAPPING.md](LANGUAGE-INDEPENDENT-MAPPING.md) §二）；它只是把「随时可启用」的骨架、校验、门禁备好。未做任何实际语言映射数据，未创建 `data/lang/*`。

## 一、硬规则（结构强制，非约定）

依据 [LANGUAGE-INDEPENDENT-MAPPING.md](LANGUAGE-INDEPENDENT-MAPPING.md)：

- **I1 无英文裁判**：active 语言映射路径不得读 `lemma_en` 作语义真值。资产格式层 `assertNoPivotFields` 拒绝 `lemma_en/en/english/pivot/translation/goldLemmas/sharedConceptId/...` 任一字段（整份拒，不静默忽略）。gold 真值＝义项级 `conceptId(lang-local)+sense_key+verbatim`，非 lemma 查表。
- **I2 无跨语言 ID 复用**：非 zh 语言只产 `"<lang>:<数字>"` 字符串 ID（`isLangLocalId`）；数字基础 ID 空间 `[0,699051)` 归 zh（`BASE_ID_SPACE_OWNER`）。合成表层包值全为 lang-local，基础 ID 结构上无法进入结果。历史 27 表层包降为 **morphology-only**（`legacySurfaceForms` 只取键、丢弃共享 ID，`sharedIdsReturned:0`，不删文件）。
- **I3 无枢轴中介**：禁「源语言→英文→迪文」。形态层 `MORPH_IRREGULAR`（英语自身不规则表 went→go）由 `englishIrregularHit` 护栏拦截：非 en 语言命中该表派生词干即拒绝、落 verbatim。
- **I4 合并后置 + 不能合并是常态**：`crossLanguageMergeGate()` 默认 `open:false`；全 27 语言 `recordIndependentCompletion`（须本语言 goldPath+reviewedBy+definitionsTraceable+semanticApproval:true，且不得 viaOtherLanguage）后才开。开后 `proposeCrossLanguageMerge` 无完整证据→「不合并/待审」；有证据也只产**可逆 overlay**（`independentIdsPreserved:true`），不改独立 ID。
- **公理④ verbatim 保真**：无概念/护栏拒绝/选义 verbatim 的内容如实保留原文切片，不就近吞并。
- **暂停即拒**：`assertLanguageActive` 抛「语言暂停，需显式启用」；`enableLanguage` gate 不过抛「启用被拒」，不半启用、不回退共享 ID。

## 二、模块（`src/mapping/lang/`）

| 文件 | 职责 | 关键导出 |
|---|---|---|
| `lang-registry.js` | 27 语言注册表（纯数据+守卫，无 fs） | `LANG_CODES`(27) `LANG_REGISTRY` `getLangConfig` `listLanguages` `morphologyOptions` `assertRegistryInvariants` `BASE_ID_SPACE_OWNER` `MORPH_LAYERS` |
| `independent-mapping.js` | 独立映射/评测/invariant/后置合并门禁 | `mapLanguage` `evaluateLanguage` `loadLangConcepts` `loadLangCandidates` `loadLangGold` `isLangLocalId` `makeLocalId` `legacySurfaceForms` `auditMappingInvariant` `assertMappingInvariant` `crossLanguageMergeGate` `assertMergeAllowed` `proposeCrossLanguageMerge` `recordIndependentCompletion` |
| `enable-switch.js` | 启用开关+gate+持久化+resolveMode 扩展 | `enableLanguage` `disableLanguage` `isLanguageActive` `activeLanguages` `checkEnableGate` `gateReport` `resolveModeWithLanguages` |

公开 API 已从 `src/index.js` 导出（`import { mapLanguage, enableLanguage, LANG_CODES, ... } from 'diwen'`）。

27 语言：ar cs da de en eo es fa fr hi hu id it ja ko nb nl pl pt ru sv th tr uk vi zh zh-TW。形态层逐语言对齐 `src/lexicon/surfaces.js`（拉丁/西里尔/天城文剥尾、turkishStems/caseStems/slavicVerbStems、cjkStems(kana/hangul)、泰文最长前缀、cliticHit(ar/fa opt-in)、27 语言 particles 语法词包）。

## 三、启用某语言的步骤（之后随时）

1. **备齐三件独立资产**（本语言证据，不借英文/他语言），存 `data/lang/<lang>/`（或 `DIWEN_LANG_DIR`/inline opts）：
   - `concepts.json`（`diwen-lang-concepts/1`）：`{sourceLanguage:<lang>, anchor:'self', independent:true, entries:[{localId:'<lang>:<seq>', surface:本语言词形, definition:本语言释义, source:可追溯证据, forms:[屈折形]}]}`。
   - `sense-candidates.json`（`diwen-lang-sense-candidates/1`）：`{sourceLanguage, anchor:'self', entries:[{surface, senses:[{sense_key, concept:'<lang>:<seq>'|null, definition:本语言释义, source}]}]}`。
   - `sense-gold.json`（`diwen-lang-sense-gold/1`）：`{sourceLanguage, anchor:'self', independentGold:true, semanticApproval:false, entries:[{id, text:原句, surface, span, sense_key, conceptId:'<lang>:<seq>'|null, verbatim, domain}]}`。
2. **启用**：`enableLanguage('<lang>', {concepts, candidates, gold})`（或从磁盘加载）。`checkEnableGate` 校验三件套齐备+格式/sourceLanguage/anchor/independent 合法+候选词形⊆概念表+concept/conceptId 不悬空+无英文裁判字段+ID 全 lang-local。gate 不过→拒绝。
3. **映射**：`await mapLanguage(text, '<lang>', opts)` → `{lang, anchor:'self', idSpace:'lang-local', status, ids:[lang-local], spans, uncovered, coverage, invariant}`。选义默认本语言候选表序 MFS 基线；准确率靠本语言证据+模型裁决（`opts.resolveSense(ctx)` 注入），不借英文。
4. **评测**：`await evaluateLanguage('<lang>', opts)` → `{precision, recall, f1, exactRate, independentEvaluation:true, englishJudge:false, byDomain}`（真值取 lang-local gold，非 lemma 查表）。
5. **登记完成**（供后置合并）：`recordIndependentCompletion('<lang>', {goldPath, reviewedBy, definitionsTraceable:true, semanticApproval:true})`。须人工语义批准。

## 四、与生产路径的衔接（零回归）

- `resolveMode`（`src/mapping/index.js`）只加白名单分支：`undefined→zh`、`zh→zh`、`legacy→legacy`、`isLanguageActive(lang)→lang`、其余抛 RangeError。当前 `activeLanguages()===['zh']`，故现行为逐字不变。
- zh 委托：`mapLanguage(text,'zh',opts)` 只透传 mapChinese 认识的 opts 白名单，返回 `{lang:'zh', delegate:'mapChinese', idSpace:'base-zh', ...mapChinese结果}`，审计断言 `mechanical.lang∈{zh,mixed}`（buildMatchers 只注册 lemma_zh）。
- **独立语言不得走 lemma_zh 匹配器**：`mapText`/`matchSpans` 同步 API 对独立语言 mode 应分流到 `mapLanguage`（async），否则会拿中文词形配外文。启用独立语言时主线须完成此分流（当前无独立语言 active，未触发）。
- `disableLanguage` 只关开关，不删任何词表/表层包/gold。

## 五、ID 空间与分区

- 基础 `[0,699051)`：zh（lemma_zh 锚）。私有 `[699051,1048576)`：私有迪文包系统，本框架不占用。
- 独立语言：字符串 lang-local `"<lang>:<seq>"`，不占数字码位、不参与 s3a/s3b 字形、不新增基础概念。
- 后置合并若获批：只建可逆 overlay（lang-local↔基础 ID），保留各语言来源与原义项。将来若分配数字码位须另做有证据设计，不得直接复用基础 ID。

## 六、lemma_en 待迁移项（启用独立语言时逐项脱离）

`namespace.js` 去重、`lemmaIndex`、`export.js` yaml/owl 标签、`drs.js`/`l3.js` 谓词名 fallback、`pinyin-guard.js` senseKey fallback、`compose/engine.js` 组合词拼接——详见 [round182/lang-integration-notes.md](round182/lang-integration-notes.md) §4 逐项脱离方案。框架侧已全程不读 lemma_en（独立语言用 localId/surface/sense_key）。

## 七、验收

`tests/lang-framework.mjs`（standalone，35 断言）：注册表 27/invariant/默认 active=['zh']/暂停拒/zh 委托零回归/lang-local ID 隔离/数字基础 ID 对他语言非法/启用 gate 缺资产拒/forbidden 枢轴字段拒/他语言 ID 拒/eo 启用→映射 lang-local ID/evaluateLanguage independentEvaluation/英语不规则护栏/历史表层包 morphology-only(0 共享 ID)/合并门禁锁死/disable 不删数据/resolveMode 一致。全量回归 720/0+57/57 零回归。

## 八、明确未完成 / 不做

- 未做任何实际语言映射数据；其他语言维持暂停。
- 所有输出 `semanticApproval:false`（机器规范通过≠语义正确≠人工批准）。
- 形态层缺口（注册表 notes）：id/vi 派生词缀层、th 分词/词边界、eo/hu 专用层、ar/fa semitic 语义验收——启用前须补本语言证据。
- 选义默认只是 MFS 基线；生产准确率须本语言证据+模型裁决。