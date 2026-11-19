# 迪文 round182 综合报告（2026-11-19）

> 主人令：A 真实域语料 WSD 实测（先完成）→ B 模型路径全量 gold 重测 → C 全27语言独立映射框架仅就绪（不实际映射）；Qoder plugin 不需要；多子代理加速；告知预测完成时间。
> 口径：`semanticApproval=false` 恒成立（机器规范通过 ≠ 语义正确 ≠ 人工批准）。产品 ±3pp 认证以**冻结 holdout** 为准（不随本轮 dev/真实域复核漂移）。

## A. 真实域语料 WSD 实测 ✅

**测试集**：小黄鸡真实口语语料（`xiaohuangji50w_nofenci.conv`，136 万行）严谨抽样 **436 句**，覆盖 **161/162 候选面、16 域**。方法：90.8 万 M 行→17.8 万候选池→噪声/长度/语域过滤→648 句逐句人工复核剔 220（机器人元话语/乱码/专名内字面/性暗示等）→LCG 分层随机（seed 20261117-19）。**泄漏校验**：436×3005（holdout116+draft2889）暴力双向子串复检 **0 命中**，逐行回查语料原文一致。

**跨家族共识 gold**：qwen4-session（会话子代理盲选）+ mimo-v2.6-flash（云，Xiaomi 家族）一致票 **358 句**（分歧 78 剔除）。**κ qwen4×mimo = 0.8394**（po 0.8404，n426，强跨家族一致）。

**本地生产路径 vs 共识 gold**（多模型对照，零网）：

| 预测器 | 准确率 | cluster 95% CI | ρ_anova | verbatim recall | overMap | underMap |
|---|---|---|---|---|---|---|
| **d3:4b**（decision，perDomain） | **0.7542** | [0.7008, 0.8049] ±5.2pp | 0.491 | 0.887 | 7 | 59 |
| clef-flash（非 qwen 本地） | 0.6648 | [0.6034, 0.7236] ±6.01pp | 0.634 | 0.694 | 19 | 61 |

**按域**（d3）：情感婚恋 0.667 / 评价判断 0.705 / 娱乐 0.75 / 社交 0.757 / 学习 0.758 / 时间 0.714 / 社会常识 0.75 / 日常 0.789 / 饮食 0.778 / 身体健康 0.8125 / 科技 0.857 / 数量价格 1.0 / 职场 0.692 / 家庭 0.8 / 交通 0.333 / 天气 0.875。

**诚实边界**：①对话域口语，**非新闻书面语域**，不代表全部真实域；②gold 为跨家族一致票（非人工批准）；③d3 **未启 enhance**（增强层会提升，历史真实域 enhance d3 t40≈0.83）；④真实域准确率（0.75）显著低于冻结 holdout（0.97）——印证「gold 压力集/holdout ≠ 真实域泛化」，覆盖库存限制是泛化缺口根源。详见 [round182/A-real-domain-report.md](round182/A-real-domain-report.md)。

## B. 模型路径全量 gold 重测 ✅

**gold**：`data/zh-sense-gold-draft.json` **2889 句 / 1024 义项**（冻结参考，已多模型交叉验证；holdout116 为其冻结子集）。

**全量覆盖（2889）四模型（跨 3 家族）**：

| 模型 | 家族 | A_M | cluster 95% CI | ρ | mono | poly | polyMapped | verbatim recall |
|---|---|---|---|---|---|---|---|---|
| **qwen4-session** | qwen | **0.9723** | [0.9654, 0.9789] ±0.67pp | 0.281 | 1.0 | 0.9717 | 0.9704 | 0.9763 |
| **d3:4b-local** | 本地决策（非 qwen） | **0.9436** | [0.9336, 0.9532] ±0.98pp | 0.321 | 0.9667 | 0.9431 | 0.9362 | 0.9669 |
| **clef-flash-local** | 本地决策（非 qwen） | **0.937** | [0.9262, 0.9472] ±1.05pp | 0.314 | 1.0 | 0.9357 | 0.9353 | 0.9369 |
| **mimo-v2.6-flash** | mimo/Xiaomi（云） | **0.9218** | [0.9093, 0.934] ±1.23pp | 0.441 | 1.0 | 0.9201 | 0.9112 | 0.9511 |

**跨家族云确认**（deepseek 子集，1-D 限速）：deepseek-flash 0.9767（n215）/ deepseek-pro 0.9654（n260）。

**跨家族 Cohen κ**：**qwen4×mimo 0.924（n2889 全量）** / qwen4×deepseek-flash 0.9765（n215）/ qwen4×deepseek-pro 0.965（n260）/ mimo×deepseek-flash 0.9765 / mimo×deepseek-pro 0.9612 / deepseek-flash×pro 0.9545。**多家族强一致（κ>0.92）证明非单家族过拟合**。

**历史对照**：round136 1040 多义子集 deepseek 0.9933 / qwen4 0.9923 → 本次**全量**（含 verbatim 634 + 单义 60 + 硬例）qwen4 0.9723 / 本地 d3 0.9436。全量略低于多义子集，因 verbatim 拒答与硬义项簇拉低；本地生产路径（d3/clef-flash）全量 0.94 级，云端 qwen/mimo 0.97/0.92 级。详见 [round182/B-full-gold-report.md](round182/B-full-gold-report.md)。

## C. 全27语言独立映射框架 ✅（就绪，未实际映射）

**集成** `src/mapping/lang/` 6 模块：`lang-registry`（27 语言注册表，anchor:'self'，默认暂停）/ `independent-mapping`（mapLanguage/evaluateLanguage/invariant 审计/后置合并门禁）/ `enable-switch`（启用开关+gate+持久化）/ `lang-data-schema`（声明式 schema 校验）/ `no-pivot-harness`（轨迹级无枢轴审计）/ `post-merge-gate`（M1-M4 结构判据）。**37 公开导出** + `types/index.d.ts` 同步（TYP pin 337→374）。

**硬规则结构强制**（[LANGUAGE-INDEPENDENT-MAPPING.md](LANGUAGE-INDEPENDENT-MAPPING.md)）：
- I1 无英文裁判：资产格式拒 `lemma_en/pivot/translation/sharedConceptId` 等字段；gold 真值＝义项级 conceptId，非 lemma 查表。
- I2 无跨语言 ID 复用：非 zh 只产 `"<lang>:<seq>"` lang-local 字符串 ID；数字基础 ID 空间归 zh；历史 27 表层包降 **morphology-only**（只取键、丢弃共享 ID，**不删文件**）。
- I3 无枢轴中介：`MORPH_IRREGULAR`（英语不规则表）护栏拦截非 en 语言的 went→go 英文中介。
- I4 合并后置：`crossLanguageMergeGate` 默认锁死，全 27 语言独立完成（须人工 semanticApproval）才开；`proposeCrossLanguageMerge` 无证据→「不合并/待审」，有证据也只产可逆 overlay。
- 启用开关默认 `activeLanguages()=['zh']`；zh 委托 mapChinese 零回归；`disableLanguage` 不删数据。

**验收**：`tests/lang-framework.mjs` **35/35** + supplementary selftest **38/38**；**全量回归 720/0 + standalone 58/58 零回归**。启用指南 [LANGUAGE-FRAMEWORK.md](LANGUAGE-FRAMEWORK.md)。**未做任何实际语言映射，未创建 data/lang/*，其他语言维持暂停**（框架供之后随时启用）。

## 基础设施与多子代理

- **可复用脚本** `scripts/qa/round182/`：blind-label.mjs / blind-label-mimo.mjs（5 并发增量续跑+小 chunk 重试+错误可见）、score.mjs（cluster bootstrap CI+单义/多义/verbatim 分解+Cohen κ+共识）、predict-local.mjs、build-gold-from-labels.mjs、normalize-key.mjs。评分引擎已复现权威基线 0.288±2.81pp/ρ0.549。报告交付物 `docs/round182/`（A/B 报告 md+json）。会话级编排脚本（collect-A/B-labels、finalize-A、score-A/B-report、make-combined-cases、gen-qwen4-packets）在 scratch tmp/goal-work/（gitignored，不入库）。
- 多子代理并行：qwen4 盲选 B 全量 8 块 + A gold 2 块；C 骨架 + schema 2 代理。云端 1-D 全模型（deepseek-pro/flash）+ mimo flash（仅 flash，禁 ultraspeed）+ 本地非 qwen（d3/clef-flash）多模型对照。
- **限速发现**：1-D deepseek 服务端~6.7 例/分（拥堵，远低于历史 80/分）；mimo flash ~90 例/分（快）；本地决策模型零网最快。据此调度 mimo+本地为主、deepseek 补充。

## 预测完成时间（已兑现）

总墙钟约 **1h31min**（12:06 起 → 13:37）。A/B/C 三项均完成。瓶颈为云服务器限速（1-D deepseek~6.7 例/分拥堵；已用 mimo flash~90-170 例/分 + 本地非 qwen 零网规避）。

## 未完成 / 待主人决策

- 1-D deepseek 全量 2889 因服务端限速仅部分（flash n215/pro n260）；**跨家族κ已强一致（0.95-0.98），非阻塞**——mimo 全量已提供完整跨家族云确认。
- A 真实域仅对话域口语；新闻书面语域真实语料实测可后续补（需公开新闻语料来源）。
- A 测试为 decision 生产路径（decisionSelect 本就不消费 enhance addon，enhance 用于 auto/chat 模式）；auto/chat 增强路径真实域增益可后续测。
- 其他 25 语言实际映射仍暂停（C 框架就绪供启用，须主人授权恢复）。