# 全27语言独立映射框架 —— schema 设计说明（DRAFT）

状态：**框架就绪，供之后启用**。本目录只是 draft，主线之后串行集成；不改 `src/` `data/` `tests/`，不做任何实际语言映射（当前仍只做中文）。
规范依据：[各语言独立映射与后置合并规范](../../../docs/LANGUAGE-INDEPENDENT-MAPPING.md)、[迪文跨语言概念合并决定](../../../docs/CONCEPT-MERGE-DECISION.md)。
纪律：全部模块只做**机械结构校验/门禁**，`semanticApproval` 恒 `false`、`requiresHumanReview` 恒 `true`；结构通过 ≠ 语义正确。

## 1. 文件与运行

| 文件 | 作用 |
| --- | --- |
| `lang-data-schema.js` | per-language 独立数据 schema（声明式，被校验引擎真实执行）+ `validateLangGold` / `validateLangCandidates` + ID 空间/签名/字符集/结构坐标键工具 |
| `no-pivot-harness.js` | 无枢轴校验 harness：`auditLanguageIndependence(lang,{gold,candidates,mappingTrace,concepts,idRegistry,opts})` → `{passed,violations[],checks,invariants}`；`assertLanguageIndependence` 抛错式门禁；`auditAllLanguages` 批量；CLI |
| `post-merge-gate.js` | 后置合并门禁：`canProposeMerge(allLangsStatus)`、`proposeMergeCandidates(langA,langB,entries,opts)` → `{mergeable,independent,pending}`；M1–M4 结构验证、T0 红线、可逆 overlay；CLI |
| `selftest.mjs` | 38 项自检（零网络/零模型/只读 `data/`），证明上述均为可运行断言而非空壳 |

```bash
node --check tmp/goal-work/lang-framework/lang-data-schema.js   # 三个 .js 同样通过
node tmp/goal-work/lang-framework/selftest.mjs                  # 38/38
node tmp/goal-work/lang-framework/no-pivot-harness.js --lang ja --gold g.json --candidates c.json --trace t.json --require-trace
node tmp/goal-work/lang-framework/post-merge-gate.js --status langs-status.json
```

只读复用主线（不复制枚举、不漂移算法）：`src/core/constants.js`（BFO/NSM）、`src/core/rootcode.js` + `codespace-policy.js`（ID 分区）、`src/lexicon/private-package.js`（`canonicalJson`、`semanticKeyOf` 参照）、`src/validate/pinyin-guard.js`（`isValidPinyin`）、`scripts/qa/ita-alpha.mjs`（α）。

> 目录共存说明：本目录另有并行草稿 `lang-registry.js` / `independent-mapping.js` / `enable-switch.js` / `integration-notes.md`（非本草稿产出，未触碰）。上表 5 个文件自成一体、互不依赖它们；语言登记（27 码、zh/zh-TW active）两侧一致，主线集成时择一为准即可。

## 2. schema 设计 rationale

- **一包一语言**：`sourceLanguage` 单值，包级与逐条声明必须一致；`independentGold:true` 是硬断言。混合语言包 = 枢轴温床，直接拒。
- **真值锚 = `definitionLang`（本语言义项定义，必需）**。`sense_key` 降级为**稳定技术标识**（拉丁字母合法，pattern `^[a-z][a-z0-9_.-]{0,63}$`），语义权威不在键名的英文字面；评测标识符必须能追溯到本语言候选义项定义（`crossCheckGoldCandidates` / `EVAL_ID_UNTRACEABLE`）。
- **`definitionZh` → `definitionLang`**：中文（zh/zh-TW）可继续填 `definitionZh`（别名，二者并存须内容一致）；**非汉语包出现 `definitionZh` 即违规**（中文不得作中介）。`definitionEn`/`lemma_en`/`glossEn`/`pivot*`/`sharedConceptId`/`crossLangId` 等一律禁用（深度扫描）。
- **去 pinyin 强制**：拼音只对汉语可选；非汉语出现拼音只告警（罗马化是技术标注，不是语义锚）。
- **`evidence:{source,context,counterexample}`**：`source`/`context` 必需（本语言辞书/语料/用例），`counterexample` 在 gold 阶段缺失→告警、在合并门禁缺失→`pending`（判据2/M3 反例审计必需）。`evidence.reviewLanguage` 若声明须 === `sourceLanguage`。
- **`span` 与 `surface`**：沿用主线 UTF-16 code unit 口径（`text.slice(span)===surface`），与 `validateSenseGold` 一致，避免评测口径漂移。
- **`verbatim` ↔ `conceptId`（公理④）**：`verbatim:true` → `conceptId:null`（正确拒答）；`verbatim:false` → `conceptId` 非空且 ∈ 本语言独立 ID 空间。候选侧 `conceptId:null` 允许存在（未映射候选保持独立，不硬套最近概念）。
- **冻结留痕**：`frozen:true` 必须带 `signature`，重算不符即报错（见 §6）。
- **声明式 schema 是载荷**：`langGoldSchema` / `langCandidatesSchema` 由 `checkSchema` 引擎执行（type/const/enum/required/pattern/minItems/fields/items），语言相关部分（定义别名、字符集、ID 归属）由语言感知层补充——避免"schema 只是文档"。

## 3. 与中文现有范式的差异

| 维度 | 现有中文范式（实读） | 本框架 |
| --- | --- | --- |
| format | `diwen-zh-sense-gold/1`、`diwen-zh-sense-candidates/1` | `diwen-lang-gold/1`、`diwen-lang-candidates/1`（旧候选 format 兼容读入 + 告警） |
| 义项定义 | 候选有 `definitionZh`；**gold 无定义字段**（2889 条全缺） | `definitionLang` 在 gold 与候选**都必需**（中文可用 `definitionZh` 别名） |
| 概念字段名 | 候选用 `concept`，gold 用 `conceptId` | 统一 `conceptId`；`concept` 作 deprecated 别名归一（`normalizeLangCandidates`，不改原对象） |
| 概念ID | 裸数字，指向共享基础库（gold 682 个不同 ID） | 本语言独立 ID 空间（§4）；裸数字默认拒，`idMode:'legacy-compat'` 显式降级为**告警**（待审旧实现，不合法化） |
| 拼音 | 候选逐义项 `pinyin`（汉语必需护栏 R1–R7） | 非汉语不要求；汉语可选，护栏仍由主线 `pinyin-guard` 承担 |
| 证据 | gold 无 `evidence`；候选有 `source`/`example` | gold `evidence{source,context,counterexample}` 必需（反例合并阶段必需） |
| `independentGold` | gold `true`；**候选 `false`** | 两者都断言 `true`（候选 `false` 属迁移缺口） |
| 锚字段 | `roots.json` 仍 `lemma_zh` 必需、`lemma_en` 可选 | per-language 包内禁 `lemma_en`/他语言 `lemma_xx`/`definitionXx`/`gloss_xx`；机器坐标层（`field/bfo_type/nsm/place/s3b`）语言中立 |
| 多义度 | `polysemyDegree`（gold） | 保留 + 候选 `senseCount`/`residualSenses` 供 M1 基数对等 |

## 4. 独立 ID 空间方案建议（主线定）

- **推荐：命名空间式 `<lang>:<local>`**（如 `ja:000001`、`zh-TW:000001`）。优点：自解释归属、天然互斥、无需全局分配器、跨语言复用可机械判定（前缀 ≠ `sourceLanguage` 即违规）。`langConceptId()` / `parseConceptId()` / `inLangIdSpace()` 已实现。
- **备选：每语言独立数字段**（`idMode:'band'` + `bands:{ja:[lo,hi],…}`）。`checkIdBandPlan()` 校验：段互斥、落在 `ROOT_SPACE`、**不侵占基础共享区 `[0,CUSTOM_START)`**（除非显式 `allowBase` 且留痕）。缺点：需主线集中分配与扩容迁移。
- **基础 ID（现存 3317 个共享概念，`data/roots.json`）只作后置合并候选**：不提前分配给任何语言、不暗示语义等同。现存 zh 数据用 `legacy-compat` 读入并逐条告警，迁移逐项审查、保留备份（不机械删除历史成果）。
- **跨语言隔离断言**：`buildIdRegistry(packages)` → `Map<id,Set<lang>>`；同一 ID 被 >1 语言占用 → `ID_SPACE_COLLISION`；轨迹 `idSpace` 声明须 === `lang`；独立阶段禁 `equivalentTo`/`sharedWith`（`PREMERGE_SHARED_ID`）。
- **zh 与 zh-TW 是两个独立空间**：简繁字形对应 ≠ 义项同一（docs §二），不共享 ID。

## 5. 无枢轴 invariant 如何机械断言

| 不变量 | 机械检查 | 违规码 |
| --- | --- | --- |
| ① 不读 `lemma_en` 作语义裁判 | 全树扫描禁用字段（gold/候选/轨迹/概念表）+ 他语言锚 `lemma_xx`/`definitionXx`/`gloss_xx`；轨迹 `mode`（禁 `legacy`/`pivot`/`translated`）、`anchorLanguage`/`pivot`/`via` 逐值判定、每步 `lang ∈ {本语言, diwen}`、`kind` 白名单（无 `translate`）、`inputs/reads/fields`、`matchedOn`、`decisionBasis` 白名单（禁 `translation`/`lemma_en`/`model-vote`/`legacy-id`…）、`evaluations.basis/truthFrom` | `PIVOT_FIELD` `FOREIGN_ANCHOR_FIELD` `PIVOT_MODE` `PIVOT_ANCHOR` `PIVOT_TRACE_STEP` `PIVOT_INPUT` `PIVOT_MATCH_BASIS` `PIVOT_DECISION_BASIS` `PIVOT_EVAL_BASIS` |
| ② 不复用其他语言 `conceptId` | `inLangIdSpace`（命名空间前缀/段归属）+ `otherLangIds` + 注册表归属 + 轨迹 `outputConceptId` + 概念表引用完整性 | `CROSS_LANG_ID` `ID_NOT_IN_LANG_CONCEPTS` |
| ③ gold/候选 definition 为本语言 | `definitionLang` 必需（中文别名）；字符集家族占比（本语言 ≥50%，外来自然语言脚本 >2% 报错，拉丁技术串容忍 35%）；`definitionLanguage` 声明一致；外文括注检测（拼音/机器坐标标注豁免）；`text`/`surface` 同检查；来源字符串外文脚本检查 | `DEFINITION_MISSING` `DEFINITION_NOT_SOURCE_LANG` `TEXT_NOT_SOURCE_LANG` |
| ④ 独立 ID 空间隔离 | 注册表碰撞 + `idSpace` 声明 + 禁 pre-merge 等同/共享链接 | `ID_SPACE_COLLISION` `ID_SPACE_NOT_ISOLATED` `PREMERGE_SHARED_ID` |
| 附加 | 评测标识符可追溯（gold `sense_key` → 本语言候选定义）、`requireTrace` 启用前门禁、冻结签名防篡改、结构 schema 汇总 | `EVAL_ID_UNTRACEABLE` `TRACE_MISSING` `FROZEN_SIGNATURE_DRIFT` `GOLD_SCHEMA_INVALID` `CANDIDATES_SCHEMA_INVALID` |

`auditLanguageIndependence` 返回 `invariants` 四个布尔 + `checks` 分项 + `violations[]`（含 path/message/evidence），可直接作 CI 门禁与回归。英语 `en` 走同一套检查（`mode:'legacy'` 对 en 只告警：英语自身 lemma 不构成枢轴，但旧路径含共享 ID 遗留，须迁移）。

## 6. 后置合并门禁：四判据 + M1–M4 的实现

**前置（`canProposeMerge`）**：默认范围 = 全 27 语言；每语言 `status==='mapped'` **且** `independencePassed` **且** `goldTraceable`。`paused` 不满足（暂停 ≠ 完成，不得借"其他语言暂停"解锁）；缺登记 = blocker；缩小范围须 `ownerAuthorization:true`。当前只中文活跃 → **恒 blocked 是规范要求的正确行为**。无合并率目标（`mergeRateTarget:null`）。

| docs §四 判据 | 实现 |
| --- | --- |
| 1 双方独立可追溯定义/用例 | `checkSideIndependence`：本语言定义 + 字符集 + 独立 ID + 无枢轴字段 + `evidence.source/context`；两侧 `auditLanguageIndependence` 须 `passed`（否则整批 `pending`） |
| 2 对照完整语义条件/适用范围/语法角色/反例 | 必需 `semanticConditions`（语言中立结构 token）、`scope`、`grammaticalRoles`（C/L/S/T/V/X/M/N/K）、`counterexamples`、`collocationConstraints`；缺任一 → `pending`。禁 `basis ∈ {translation-match, spelling-similarity, model-vote, legacy-id-equality, …}`、禁 `similarityScore/threshold/distance`（恒等≡ 是等价关系，阈值非传递） |
| 3 证明可合并才合并 | `structuralIdentity`（`langSemanticKeyOf` 全同：语义条件 + `field` + `bfo_type` + `nsm` 集合 + `place` 有序 `role:type`）；**M1** `checkM1` 基数对等（词级必需）；**M2** `checkM2Bijection` 构造 β 并逐点核对恒等 + 单射/满射；**M3** `checkM3` `emic:false` + 无文化残留 + 反例可枚举；**M4** `checkM4` S3b 投影一致 + 角色集合一致 + 搭配限制一致（或显式兼容性证据）。T0 红线（emic/假朋友/不对称多义/习语语域且 S3b 不同）→ `independent` + 类型化链接；模型投票 ≥3 家族全票只是**过滤器**，任何异议 → `pending` |
| 4 保留来源原义项可逆追溯 | `buildMergeOverlay`：`overlayId` 由 `canonicalJson` 确定性派生，`sources[2]` 完整快照（语言/词形/义项键/本语言定义/结构条件/坐标/证据）+ `links` + `unmerge.restore`；`verifyMergeReversibility` 校验往返一致、`languageEntriesDeleted===0`、`pivot:false` |
| 5 无证据 → 不合并/待审 | 默认 `pending`（`defaultDecision:'pending'`）；坐标不恒等/有意义差异 → `independent` + T2 链接（`overlaps`/`culture-note`/`false-friend`，`sharedId:false`） |

**结构坐标键的关键设计**：跨语言可比的不是自然语言定义文本（那会变成翻译裁判），而是各语言**从自身定义独立归纳**的语言中立结构 token（NSM 原语 / BFO 节点 / `role:type` / `feat:<tag>`，`isStructuralCondition` 判定）。只有 `definitionLang` 文本时 `basis='definition-text'`，**跨语言恒等不成立 → `pending`**（同语言内去重仍可用）。键中**不含** `surface`/拼写/`lemma_en`/旧 ID，机械排除"拼写相似/译词相同/旧坐标相同"式合并。与主线 `semanticKeyOf`（`lemma_zh` 锚）同算法骨架（`\u0001` 分隔、nsm 去重排序、place 有序 `role:type`），语义成分换成本语言结构条件；主线集成时以此替换中文锚成分。

## 7. 复用主线语言无关门禁

- **ITA α（`scripts/qa/ita-alpha.mjs`）**：模块本身语言无关（名义尺度 Krippendorff α + bootstrap CI + 阈值裁定）。逐语言用法：标注单元 = 本语言 gold 条目，类别 = **本语言 `sense_key`**（不是英文 lemma），标注者 = `evidence.annotator`（≥2 名本语言标注者/裁决者）。阈值沿用 `agreementVerdict`：α≥0.800 publishable、0.667–0.800 tentative、<0.667 review、null insufficient；`semanticApproval` 恒 false。**α 不得充当合并证书**（统计不可认证，命题3）：门禁只接受结构验证，`basis:'model-vote'`/α 高分一律 `pending`（自检 37 项断言）。
- **holdout 冻结签名（`scripts/qa/gold-holdout.mjs`）**：`canonicalLangEntries` 与主线 `canonicalEntries` 同口径（按 id 排序 + 顶层键名排序 + `JSON.stringify`），`langGoldSignature` = sha256。自检用**真实** `data/zh-sense-gold-holdout.json` 复算，签名逐字节相等。逐语言建议：`data/<lang>-sense-gold-holdout.json`，`frozen:true` + `splitSeed` + `splitMethod` + `signature`；切分可直接复用 `splitHoldout`（按 surface 分层比例 + 确定性 LCG，语言无关）；冻结后不调参、不随扩容改动，新条目一律入 dev（`devOf`）。

## 8. 真实数据只读复核发现（迁移缺口，不冒充已迁移）

- `data/zh-sense-candidates.json`：`independentGold:false`（新规范须 true）；1024 义项中 **3 条定义夹带纯英文括注**（`开/bloom [come into bloom;unfold]`、`少/slightly [a bit;a little;slightly]`、`生/bear [bear;give birth to;bring up;rear]`）→ 按新规范须移除；另有拼音括注/机器坐标括注（`（alive/Quality）`）属合法技术标注，只告警。去掉英文括注 + 置 `independentGold:true` 后校验通过（自检 14 项证明校验器不是恒拒）。
- `data/zh-sense-gold-draft.json`：2889 条**全缺 `definitionLang` 与 `evidence`** → 框架如实报错；`conceptId` 为 682 个旧共享基础 ID（`legacy-compat` 降级告警）。
- 好消息：gold 的 2889 条 `(surface,sense_key)` **全部可追溯**到本语言候选定义（`evalTraceability.checked=2889, problems=0`），且 gold/候选内**无 `lemma_en` 裁判字段**（`noLemmaEnAdjudication:true`）——与 docs round161 取证一致。

## 9. 诚实边界

- 字符集检查是**必要非充分**：拉丁字母语言（en/de/fr/…）无法机械区分，须 `definitionLanguage` 声明 + 本语言来源 + 标注者签署（`strictLatinTag:true` 可把缺声明升级为错误）；Han 脚本中日共享、简繁不可机械区分（只告警）。
- 拼音括注豁免用 `isValidPinyin` + 音节形状正则（保守近似），歧义单音节仍须人工核。
- 结构验证证明的是**坐标恒等与构式兼容**，不证明语义正确；`semanticApproval` 恒 false，发布仍需代批/人工签署。
- 本框架不执行合并、不写盘、不改基础库；overlay 是派生层（非枢轴），主线串行写入且永不删除语言特有词条。

## 10. 主线集成建议（串行，之后）

1. 先定 ID 空间方案（命名空间 vs 段式）与 `bands` 分配；`checkIdBandPlan` 作门禁。
2. 把 `lang-data-schema.js` 的校验接入 `src/mapping/sense-gold.js` 旁路（新增 `validateLangGold` 调用点），中文先补 `definitionLang`/`evidence`（可自候选 `definitionZh` 派生 + 人工签署），再谈其他语言启用。
3. `no-pivot-harness` 接入 CI（每语言启用前 `requireTrace:true` + `concepts`；回归跑 `auditAllLanguages`）。
4. `post-merge-gate` 只在全部语言 `mapped` 后接入；集成时以 `langSemanticKeyOf` 替换 `semanticKeyOf` 的中文锚成分，保留 `canonicalJson`/签名算法不变。
5. 测试迁入 `tests/`（本目录 `selftest.mjs` 可作基线），不撤销其他已完成修改；旧英文标签/共享 ID 逐项审查迁移，保留备份与可追溯性。