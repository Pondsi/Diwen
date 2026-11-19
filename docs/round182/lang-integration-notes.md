# 全27语言独立映射框架 — 串行集成说明（draft）

位置：`tmp/goal-work/lang-framework/`（本 draft 不改 `src/` `data/` `tests/`）。
依据：[docs/LANGUAGE-INDEPENDENT-MAPPING.md](../../../docs/LANGUAGE-INDEPENDENT-MAPPING.md) 硬规则①–⑥。
状态：**框架就绪，未做任何实际语言映射**；除 zh 外全部语言运行时暂停（zh-TW 声明 active 但 gate 未过 → 暂停）。

## 0. 交付物

| 文件 | 职责 | 关键导出 |
|---|---|---|
| `lang-registry.js` | 27语言注册表（纯数据+守卫，无 fs） | `LANG_REGISTRY` `LANG_CODES` `getLangConfig` `listLanguages` `morphologyOptions` `assertRegistryInvariants` `BASE_ID_SPACE_OWNER` `MORPH_LAYERS` |
| `independent-mapping.js` | 独立映射/评测/invariant/后置合并门禁 | `mapLanguage` `loadLangConcepts` `loadLangCandidates` `loadLangGold` `evaluateLanguage` `auditMappingInvariant` `assertMappingInvariant` `legacySurfaceForms` `englishIrregularHit` `buildLangPack` `isLangLocalId` `crossLanguageMergeGate` `proposeCrossLanguageMerge` `recordIndependentCompletion` |
| `enable-switch.js` | 启用开关 + gate + 持久化 + resolveMode 扩展 | `enableLanguage` `disableLanguage` `isLanguageActive` `assertLanguageActive` `checkEnableGate` `gateReport` `activeLanguages` `resolveModeWithLanguages` `langConfigPath` `loadLangConfig` `saveLangConfig` `hydrateFromConfig` `currentConfig` `resetLangSwitch` |
| `integration-notes.md` | 本文件 | — |

建议落点：`src/mapping/lang/`（与映射层同域）。import 重写表：

| draft 写法 | 落点 `src/mapping/lang/` | 落点 `src/langs/` |
|---|---|---|
| `../../../src/data-dir.js` | `../../data-dir.js` | `../../data-dir.js` |
| `../../../src/lexicon/surfaces.js` | `../../lexicon/surfaces.js` | `../lexicon/surfaces.js` |
| `../../../src/mapping/pipeline.js` | `../pipeline.js` | `../mapping/pipeline.js` |
| `./lang-registry.js` 等同目录 | 不变 | 不变 |

`enable-switch.js ↔ independent-mapping.js` 是**函数级**循环引用（ESM live binding，顶层无互调，已实跑验证）。
若主线偏好无环：把三个 loader + `legacySurfaceForms` 抽到 `lang-assets.js`，两侧各单向依赖即可。

## 1. 核心 invariant 与实现点

| invariant | 实现（结构强制，非约定） |
|---|---|
| I1 active 语言路径不得读 `lemma_en` 作语义裁判 | 非 zh：词形/ID 全部来自本语言 `concepts.json`+`sense-candidates.json`，资产格式层 `assertNoPivotFields` 拒绝 `lemma_en/en/english/pivot/translation/goldLemmas/...` 任一字段（整份拒，不静默忽略）；gold 真值＝`conceptId(lang-local)+sense_key+verbatim`，`evaluateLanguage` 不做 lemma 查表。zh：委托 `mapChinese`，审计断言 `mechanical.lang ∈ {zh,mixed}`（即 `buildMatchers` 只注册 `lemma_zh`，`src/mapping/index.js:167-168`），并断言每个 span 有 `lemma_zh` 锚；若机械层跑 `legacy` 英文模式，`auditMappingInvariant` 直接判失败。 |
| I2 不得复用其他语言ID | 非 zh 语言只产出 `"<lang>:<数字>"` 字符串ID（`isLangLocalId`）；数字基础ID空间归 `BASE_ID_SPACE_OWNER='zh'`。合成表层包 `buildLangPack` 的值全是 lang-local ID，`matchSurfaces` 对ID类型无假设（Map/Set 透传），故**基础ID结构上无法进入结果**。历史27表层包只经 `legacySurfaceForms` 取**键**（词形），值（水/water/水皆→965 的旧枢轴共享ID）一律丢弃，`sharedIdsReturned:0`。审计对 `ids`/`spans[].localId` 逐个校验，数字或他语言前缀即抛。 |
| I3 无「源语言→英文→迪文」中介 | 除 I1 的字段拒绝外，形态层里的 `MORPH_IRREGULAR`（英语自身不规则表 went→go）被 `englishIrregularHit` 护栏拦截：非 en 语言若命中由该表派生的词干，拒绝该命中、如实落 `uncovered(detail:'english-irregular-blocked')`，并记入 `morphology.blockedEnglishIrregular`。en 自身可用（那是 en 的本语言证据）。 |
| I4 合并后置 + 不能合并是常态 | `crossLanguageMergeGate()` 默认 `open:false`；全27语言 `recordIndependentCompletion`（须本语言 goldPath + reviewedBy + definitionsTraceable + semanticApproval:true，且不得 viaOtherLanguage）后才开。开后 `proposeCrossLanguageMerge` 无完整证据 → `decision:'不合并/待审'`；有证据也只产出**可逆 overlay 建议**（`independentIdsPreserved:true`、`semanticApproval:false`），不改任何独立ID。 |
| 公理④ verbatim 保真 | 无概念/护栏拒绝/选义 verbatim 的内容如实保留原文切片，`uncovered[].surface === text.slice(start,end)`，不就近吞并。 |
| 暂停即拒 | `assertLanguageActive` 抛 `语言暂停，需显式启用：<lang>`；`enableLanguage` gate 不过抛 `启用被拒`，不半启用、不回退共享ID。 |

## 2. 与 `src/mapping/index.js` 的串行集成

### 2.1 `resolveMode`（:127-133）只加白名单分支

```js
import { isLanguageActive } from './lang/enable-switch.js';

export function resolveMode(opts = {}) {
  const lang = opts.lang;
  if (lang === undefined) return DEFAULT_LANG;   // 单点默认值仍在本文件（决策⑥）
  if (lang === 'zh') return 'zh';                // 现行为逐字不变
  if (lang === 'legacy') return 'legacy';        // 历史显式 opt-in 不变
  if (isLanguageActive(lang)) return lang;       // 新增：已启用的独立语言
  throw new RangeError('lang 仅支持 zh / legacy / 已启用独立语言；其他语言实施暂停');
}
```

等价写法：`return resolveModeWithLanguages(opts, DEFAULT_LANG);`（draft 已实现同样三分支 + 白名单）。
`null` 仍落 RangeError（不被静默转 zh），与现契约一致。

### 2.2 必须同时分流，否则违 I2

`resolveMode` 放行独立语言后，`buildMatchers`/`matchSpans` 仍只有 `lemma_zh`（+legacy 的 `lemma_en`）匹配器。
**不得**让独立语言文本走这条路径（会拿中文词形配外文，且可能触碰基础ID）。集成时二选一：

- 保守（推荐先行）：`mapText`/`matchSpans`/`matchRoots` 在 `mode !== 'zh' && mode !== 'legacy'` 时抛
  `RangeError('独立语言请用 mapLanguage(text, lang)（async）')`，同步 API 零回归；
- 或新增 async 入口 `mapTextAsync(text, lex, opts)`：独立语言转 `mapLanguage`，zh/legacy 转现 `mapText`。

`buildMatchers` 对独立语言**不注册任何 lemma**（尤其不得注册 `lemma_en`）；其词形来自本语言概念表合成 pack。
`evaluateMapping`（:395-467）在独立语言 mode 下转 `evaluateLanguage(lang, opts)`，不得走 `lemmaIndex`。

### 2.3 zh 零回归

`mapLanguage(text,'zh',opts)` 只透传 `mapChinese` 认识的 opts 白名单（model/transport/providers/lex/candidates/
minRoots/minCoverage/segmentZh/votes/enhance/decisionModel/threshold/perDomain/maxRetries/maxInvalidRate），
框架自有键（dir/concepts/gold/resolveSense）不下渗；返回 `{lang:'zh',delegate:'mapChinese',idSpace:'base-zh',...mapChinese结果}`。
已实跑：`mapLanguage('他打开了门','zh',{model:'off'})` 产出契约 words 非空、`mechanical.lang==='zh'`。

## 3. 与 `src/lexicon/surfaces.js` 形态层衔接

- 衔接点：`morphologyOptions(lang)` → `matchSurfaces(text, lang, {pack, morph, semitic, particles, particleDir, segmentZh:false})`。
  `pack` 由 `buildLangPack` 从**本语言独立概念表**合成（`format:'diwen-surface/1'`、`script` 取注册表、值＝lang-local ID）。
  同形多义按表序首义占位（确定性），歧义交选义层（`opts.resolveSense`，默认本语言候选表序 MFS），
  选义结果受 `validateLangSenseChoice` 值域约束（禁发明、禁基础ID、verbatim 须有 null 通道）。
- 直接复用（零改动）：拉丁/西里尔/天城文剥尾 + 反向词干索引 + 前缀唯一归属（`PREFIX_MIN`）、
  `turkishStems`/`caseStems`/`slavicVerbStems`/`latinInflectStems`/`devanagariStems`、`cjkStems`(kana/hangul)、
  泰文最长前缀、`cliticHit`(ar/fa)、`semitic.js` opt-in、27语言 `particles` 语法词包（不承载概念ID，安全）、
  大小写精确表（de Arm/arm、vi Ông/ông）、省音 `ELISION_HEADS`、变音折叠（只作正字法候选）。
- 注册表已按语言标注层与开关：`id`/`vi` 关闭通用剥尾（孤立语）；`ar`/`fa` `morph:false` + `semitic` 默认关
  （实验性误判已取证：wife→pair、波斯动词→名词/形容词）；`th` 无分词器（词边界证据待补）；
  `eo`/`hu` 无专用层（暂用通用拉丁剥尾/匈牙利格段，须本语言证据复核）。
- 建议主线改 `surfaces.js` 三处（draft 侧已用护栏/注册表绕过，未改 src）：
  1. `MORPH_IRREGULAR` 加 lang 门（仅 en 生效），替代 draft 的 `englishIrregularHit` 事后拦截；
  2. `matchSurfaces` 的中文分词分支由 `lang==='zh'||'zh-TW'` 硬判改为注册表 `segmentZh`（zh-TW 须独立证据）；
  3. 阿拉伯语粗糙 `prefixIndex` 保持 opt-in，不默认开。
- **历史资产保留（硬规则⑥）**：`data/surfaces/*.json`（含 `.bak-*`）与 `data/particles/*.json` 全部保留，
  定位改为 morphology-only；`legacySurfaceForms` 只读键与脚本元数据用于形态/覆盖诊断，不返回值、不删文件、不改 data。

## 4. `lemma_en` 待迁移项在本框架下如何彻底脱离

| 现状（实读核实） | 脱离方案 | draft 侧对应物 |
|---|---|---|
| `src/lexicon/index.js:111-112` `lemma_en` 已非必需（round173），`lemma_zh` 必需锚 | 无需改；gate 只校验 `lemma_zh` 锚 | `checkZhGate` 断言 roots 全有 `lemma_zh`（或 demoted），`lemmaEnRequired:false` |
| `src/lexicon/namespace.js:33/39/41/43` 按 `lemma_en` 去重/查重 | 唯一性判定改「语言内义项键」：基础/私有沿用 `semanticKeyOf`（lemma_zh+field+bfo+nsm+place）范式；独立语言用 `localId` + `surface` + `sense_key`。`lemma_en` 降为可选技术标识，不参与唯一性 | `loadLangConcepts` 的 `localId` 唯一性、`loadLangCandidates` 的 `sense_key` 唯一性（全程不读 `lemma_en`） |
| `src/mapping/index.js:383-390` `lemmaIndex` 同时登记 `lemma_en` | 拆 `lemmaIndexZh`（只 `lemma_zh`）；独立语言用 `loadLangConcepts().bySurface/byLocalId`；legacy 若保留则显式 opt-in 并标 historical | `evaluateLanguage` 不用 `lemmaIndex`，真值取 lang-local gold |
| `src/mapping/index.js:463` `goldProvenance:'legacy-lemma-lookup'`、`independentChineseEvaluation:false` | zh 评测迁 `src/mapping/sense-gold.js scoreSenseLevel`（义项级中文 gold）；独立语言用 `evaluateLanguage` | 报告固定 `goldProvenance:'lang-independent-sense-gold'`、`independentEvaluation:true`、`englishJudge:false`、`goldSemanticApproval` 透传 |
| `src/lexicon/export.js:15/47` yaml `lemma_en`、owl `rdfs:label xml:lang="en"` | 按语言输出标签：zh 用 `lemma_zh`；独立语言用其 `concepts.surface/definition`，`xml:lang` 为该语言码；`lemma_en` 缺省不输出空标签 | 独立语言资产自带 `surface/definition/source`，可直接供导出 |
| `src/validate/drs.js:389`、`src/validate/l3.js:205` 谓词名 fallback `lemma_en` | 谓词名改不透明标识（`localId`/坐标）或本语言 lemma，取消英文 fallback | 框架 spans 只带 `localId`/`senseKey`，不带 `lemma_en` |
| `src/validate/pinyin-guard.js:107/168` `senseKey` fallback `lemma_en` | 用候选表 `sense_key`（已有），独立语言用其自身 `sense_key` | 资产格式强制 `sense_key` 存在且唯一 |
| `src/compose/engine.js:94` 组合词 `lemma_en` 拼接 | 组合标识改 `localId`/坐标，自然语言标签按语言各自生成 | 同上 |
| `src/lexicon/private-package.js:203/248/349-353/484/493/533-538` `lemma_en` 撞基础/共存登记 | 私有包属基础+私有分区（zh 锚），`lemma_en` 可留作可选技术标识，但唯一性判定迁语义键；**独立语言资产不进私有分区**（避免与私有包ID冲突），另立 `data/lang/<lang>/` | `langDataDir` 与私有目录分离；pristine 重算范式（`computeMergedPrivate` 纯函数）可作独立语言资产合并的参照 |

## 5. ID 空间与分区

- 基础 `[0,699051)`：历史归属 zh（`lemma_zh` 锚）。只有 zh 路径可产出数字基础ID。
- 私有 `[699051,1048576)`：归私有迪文包系统（`src/core/codespace-policy.js`、`private-package.js`），本框架**不占用**。
- 独立语言：字符串 lang-local 空间 `"<lang>:<seq>"`，不占数字码位、不参与 `s3a/s3b` 字形坐标、不新增基础概念。
- 后置合并若获批准：只建**可逆 overlay**（lang-local ↔ 基础ID）并保留各语言来源与原义项；不改独立ID、不删来源。
  将来若要给独立语言分配数字码位，须另做有证据设计（docs §三），不得直接复用基础ID。

## 6. 开关、gate 与持久化

- 默认：注册表除 `zh`/`zh-TW` 外全 `paused`；启动时只对声明 active 者跑 gate → 当前生效 `activeLanguages() === ['zh']`。
- `zh-TW`：声明 active，但缺独立简繁义项资产 → gate 拒 → 运行时暂停（简繁字形对应≠义项相同，docs §二）。
  绝不回退共享ID表层包；历史 zh-TW 表层路径不受本框架影响。
- gate 内容（`checkEnableGate`）：概念表 + 候选 + gold 三件套齐备且格式/`sourceLanguage`/`anchor:'self'`/`independent` 合法；
  候选词形 ⊆ 概念表词形、候选 `concept` 与 gold `conceptId` 不悬空；无英文裁判字段；ID 全为 lang-local。
  历史表层包缺失**不阻断**（只作 morphology-only 诊断）。
- 持久化（draft 接口，位置主线定）：`opts.path > DIWEN_LANG_CONFIG > ~/.diwen/lang-config.json`；
  备选 `repoLangConfigPath()` = `data/lang-config.json`（若选此路径须走 data/ 主线串行写）。
  格式 `diwen-lang-config/1`，只存白名单（`enabled`/`paused`），**不含任何语义映射数据**。
  `hydrateFromConfig` 以配置为权威白名单并逐项重跑 gate，不过者记 `skipped`；未列出的语言（含 zh）视为暂停。
- `disableLanguage` 只关开关，不删除任何词表/表层包/gold（已实跑验证文件仍在）。

## 7. 向后兼容 / 零回归清单

1. 不改 `src/` `data/` `tests/`；本 draft 全部在 `tmp/goal-work/lang-framework/`。
2. zh 生产路径（`mapText`/`mapChinese`/`matchSpans`/jieba 边界/复合词守卫/降级态）逐字不变。
3. `legacy` 英文模式仍为显式 opt-in 的历史路径，不纳入本框架、不删。
4. 27语言表层包 + 语法词包 + 全部 `.bak-*` 保留为 morphology-only 资产。
5. `resolveMode` 的 `undefined/zh/legacy/null` 行为与现实现一致（已逐项对比实跑）。
6. 主线建议新增 `tests/lang-framework.mjs`（本 draft 不写 tests）：注册表 invariant、默认 active=['zh']、
   暂停抛错、gate 拒/过、合成 pack 无数字ID、英语不规则护栏、跨语言ID拒、资产禁止字段拒、
   gold 评测 `independentEvaluation:true`、合并门禁锁、`resolveMode` 一致性、持久化 hydrate、disable 不删数据。

## 8. 明确未完成 / 不做

- **未做**任何实际语言映射数据；未创建 `data/lang/*`；其他语言维持暂停（本框架不构成恢复授权）。
- 所有输出 `semanticApproval:false`；机械规范通过 ≠ 语义正确 ≠ 人工批准。
- 形态层缺口已列注册表 notes：`id`/`vi` 派生词缀层、`th` 分词/词边界、`eo`/`hu` 专用层、`ar`/`fa` semitic 语义验收。
- 选义默认只是本语言候选表序 MFS 基线；准确率须靠本语言证据 + 模型裁决（`opts.resolveSense` 注入），不借英文。

## 9. 验证记录（draft 阶段实跑）

- `node --check lang-registry.js independent-mapping.js enable-switch.js` → 三文件全通过。
- 冒烟脚本（临时 `_smoke.mjs`，验证后已删除；合成资产写系统临时目录并清理，未触碰仓库 data/）全绿，覆盖：
  注册表27语言 invariant、`listLanguages({status:'active'})=['zh','zh-TW']`、默认生效 `['zh']`、
  zh-TW gate 拒、zh 委托 `mapChinese` 契约非空、`de` 暂停抛「语言暂停，需显式启用」、`enableLanguage('de')` 被拒、
  独立资产齐备后 `eo` 启用→映射 `ids=['eo:1','eo:2']`/coverage=1/STRUCTURED、屈折形 `akvon` 经形态层归并、
  `went→go` 英语中介被护栏拦截并落 verbatim、选义值域禁发明、`evaluateLanguage` f1=1 且 `englishJudge:false`、
  数字ID/他语言ID/`lemma_en` 字段/枢轴 anchor 全被拒、`legacySurfaceForms('de')` 返回 3069 词形且 0 个ID、
  合并门禁默认锁死→全27登记后开→无证据仍「不合并/待审」、`resolveModeWithLanguages` 与 src `resolveMode` 逐项一致、
  配置保存/读取/hydrate/disable 不删数据。
- 复跑方式：主线按 §7.6 建 `tests/lang-framework.mjs`（断言清单同上），或在 draft 目录重建等价冒烟脚本。

## 10. 与同目录 sibling draft 的关系（主线串行裁决，本 draft 未改它们）

集成时本目录另有三份并行 draft（自洽，只互相 import + 只读引用 src，与本 draft 无交叉 import，故互不破坏）：
`lang-data-schema.js`（per-language schema/校验/ID 命名空间）、`no-pivot-harness.js`（无枢轴轨迹审计）、
`post-merge-gate.js`（后置合并 M1–M4 结构门禁）。它们与本 draft 职责互补但有重叠，主线须串行裁决以下分歧：

| 分歧点 | 本 draft | sibling draft | 建议 |
|---|---|---|---|
| 资产 format | `diwen-lang-concepts/1` + `diwen-lang-sense-candidates/1` + `diwen-lang-sense-gold/1` | `diwen-lang-candidates/1` + `diwen-lang-gold/1` | 择一为准（建议沿用 zh 侧 `sense-` 命名习惯），另一侧改常量即可 |
| lang-local ID 局部段 | 只允许数字 `"<lang>:<seq>"`（不透明、无自然语言特权） | `"<lang>:<local>"`，local 允许字母数字 `._-` | 取交集：默认数字段；若需助记键，须证明不构成英文语义权威 |
| 语言注册 | `LANG_REGISTRY`/`getLangConfig`/`morphologyOptions`（含形态层与开关状态） | `KNOWN_LANGUAGES`/`ACTIVE_LANGUAGES`/`profileOf` | 以注册表为单点，sibling 的 profile 改为从注册表派生，避免两处语言清单漂移 |
| invariant 审计 | `auditMappingInvariant`（结果级：ID 空间 + 禁止字段 + zh 模式证明） | `scanForeignAnchors` 等（轨迹级：inputs/reads/decisionBasis/definitionLang） | 两者串联：轨迹审计做启用前门禁，结果审计做每次映射出口断言 |
| 合并门禁 | `crossLanguageMergeGate`/`proposeCrossLanguageMerge`（全27完成 + 证据不足→不合并/待审） | `post-merge-gate.js`（status==='mapped' + M1–M4 结构验证 + 可逆 overlay） | 以 sibling 的 M1–M4 结构判据为裁决核心，本 draft 的「全27完成」锁作为其前置次序① |
| 启用开关/持久化 | `enable-switch.js`（gate + `~/.diwen/lang-config.json` draft） | 无对应物 | 直接用本 draft；sibling 的 `ACTIVE_LANGUAGES` 常量改为读开关，避免硬编码白名单 |

裁决前不要交叉 import 两套 format/ID 校验，否则会出现「一侧通过另一侧拒绝」的半迁移状态。