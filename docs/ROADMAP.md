# 迪文路线图（2026-12-04 更新）

## 当前状态

| 维度 | 数值 |
|---|---|
| 概念数 | 218,365（193 语义场；含 46 个 mergedInto 桩，词形不动） |
| 语义审定 | verified 义项 **215,054**（P1 队列已清；62 条标志边缘项另册） |
| npm | `diwen@8.38.0` / `diwen-mcp@8.38.0` / `diwen-dsh@8.38.0`（下游依赖核心 `^8.38.0`；契约 schemaVersion 1.6.0） |
| 许可 | 署名即用：任何使用/修改/再分发/引用片段都须保留作者 **Pondsi** |
| API 文档站 | <https://pondsi.github.io/Diwen/>（GitHub Pages，由 `.github/workflows/pages.yml` 发布 `docs/api`） |
| 回归 | run-all 720/0 + SELFTEST OK、standalone 74/74、typecheck 0（本机未装 tsc 时跳过） |

## 仓库拓扑（2026-12-04 真分仓）

| 仓库 | 角色 | 内容与站点 |
|---|---|---|
| 本地 `Diwen` + Gitee `pondsi/Diwen` + GitHub `Pondsi/Diwen` | **全量仓 / 控制面 / 主仓** | 全部源码、数据、文档、测试；Pages 发布 `docs/api`（字义 API 参考） |
| GitHub `Pondsi/dsh-diwen` | **dsh 插件专属仓（真分仓）** | **只有插件**：`index.js`/`package.json`/`skills/`/`README.md` + `docs/`（插件文档站）；Pages 发布 `docs/` |

**推送方式不同**（重要）：

- 本地 → `origin`/`gitee`：`git push <remote> main delivery`（两仓四处同 commit）
- 本地 → `dsh`：**只能走 `node scripts/sync-dsh-repo.mjs`**——它把「插件包 + 插件文档站」
  组装成插件专属树，在 dsh/main 之上提交后推送。直接 `git push dsh` 会把全量内容推回去
  （会被拒：非快进；若真要破坏需 force，别做）。

dsh-diwen 仓库根就是 npm 包 `diwen-dsh` 的内容，`dsh plugin add ./克隆目录` 直接可用。
历史已于 round258 清理为单根提交（`--fresh-history`），旧的 Diwen 全量内容在该仓不再可达
（主仓与 Gitee 仍保留全部内容与历史）。

## P1 数据质量（round261 收口）

> round261 核准：本节旧数（67,353 / 5,861 / 42 句）系 round221 之前的口径，已过期；以下为当前真相。

1. **语义审定**：✅ **可升级队列清零**。round261 尾批 55 义用 gemma3:12b + qwen3:8b + mimo-v2.6-flash 三族盲审（评审者授权全 ollama 模型 + MiMo 族），52 一致 + 2 超多数 + 1 补票升级，0 拦截。verified 现 **215,122 义 / 213,900 面**。规则不变：v5/v6（2/3 非同族超多数；修复后重投；提出修正者不得自批；semanticApproval=false）。
2. **修复队列**：✅ 清零（round221 mimo 复审收尾 + round261 共识重算 repairedWaiting=0）。
3. **剔除台账**：`data/zh-sense-candidates-rejected.json` 214 义（生造词/污染词），保留可回滚。
4. **概念合并候选**：✅ 全链路完成（round263–264）。清单 A/B/C 三级筛选 → 10 对同概念义项去重（round263）→ **round264 主人裁定「逐对 M1-M4 证明后合并」**：213 对跨概念逐对证明（M1 语义互覆盖双族判定 + M2 同场同BFO + M3 无emic + M4 构式兼容 + gold/锁定引用安全闸），**47 对过线合并**（drop 留 mergedInto 桩、**词形表不动**（守缺陷 #111 防复发不变式）、义项引用重映射、台账 `data/zh-concept-merged.json` 可回滚），166 对未过线留档证明记录（多数为真实概念差异：处所/过程、宽/窄义，政策「大部分不可合并」应验）。

## P1.2 gold 重建（✅ ±3pp 已达成，round181 权威复算）

- 原目标（gold 扩多义面规模 + CI 收紧 ±3pp）**已达成**：gold 2,889 句 / 1,024 义项，确定性基线 A_D=0.288（832/2889），义项 cluster 95% CI 半宽 **±2.81pp**（权威口径，ρ_anova≈0.549）；产品口径 ±3.07pp 已认证（冻结 holdout 116）。见 docs/DIWEN-ZH-USABILITY-PROOF.md §2/§3.3。
- 方法：义项定义 → 受控生成句 → **异族盲标**（选项用义项定义、允许弃权）。
- 现状：gold-draft `data/zh-sense-gold-draft.json` 3,783 句 / 1,471 义面对（多义面 1,260，远超原 792 目标）；盲标库 qwen4 2,889 + mimo 3,325 句（另 deepseek 600 / qwen4-A 436）。
- 旧数校准：原记「盲标 42 句 / 机械基线 0.2778」系 round129 早期口径，以 proof 文档 round181 复算为准。

## P2（已设计未实现 —— 三项均**不实施**，依据见下）

> round258 核实：这几项不是「没做」，是各有明确依据不做。写清楚以免反复翻出来。

- **25 语言独立映射**：主人令暂停（用户本轮再次确认排除）
- **概念链接 overlay（T2 链接）**：政策已定，但「不立即执行任何跨语言合并——当前仅中文活跃，公理⑤前置未满足」；被 25 语言排除锁死，前提不成立
- **S1–S6 优美渲染**：**2026-11-21 主人令存档备用**，「暂不进行句级优美渲染改造；不作为当前路线图承诺」
- **噪声 NL 的 P1/P2/P4/P5**：~~暂缓~~ → **round262 立项落地**（评审者授权本地模型后五项条件具备）：P1 CSC 集成层 / P2 误用 NLI 层 / P4 篇章矛盾层 / P5 自进化账本已实现为可插拔层（`src/mapping/noise-layers.js`，默认全关 opt-in，模型权重不进包）；校准实测见 NOISY-INPUT-HANDLING.md §9.5（P1 召回 3/8 零错纠、P2 召回 3/6 误报 1/6、P4 检出 8/8 零误报）；**round263 三族 A/B：+mimo 第三族（2/3 门）P1 召回 3/8→8/8 零错纠**——召回提升路线确认有效。P3 GEC 调序仍未立项
- 分发渠道：Gitee ✅ / npmmirror 镜像 ✅ / 插件市场 = `diwen-dsh` 经 npm（**真机验证 ✅ round262**：F:\DeepSeek Harness 的 dsh CLI 实建 profile 装 8.25.0，selftest 15 项 ALL PASS）

## P3 工程（round259 更新）

- ✅ `find` 预建倒排索引：单轴查询 O(命中数)，端到端 P95 135ms → 2.54ms（round250）
- ✅ 响应契约 `schemaVersion` + 形状快照（round250，1.1.0 起含聚合例字）
- ✅ API 文档站上线 GitHub Pages（round250）
- ✅ `liushuSource` 暴露到 HTTP `/find`（round251）
- ✅ `/find` 按轴聚合 `groupBy` + CLI `--group-by`（round251，8 条轴）
- ✅ 聚合每组例字 `sample=N`（round252，HTTP + CLI）
- ✅ `/schema` 机器可读契约自述（round252，6 端点 / 147 字段，由契约 + 快照生成并防漂移）
- ✅ 发版顺序脚本化 `scripts/publish-npm.mjs --with-downstream`（round252）
- ✅ 下游包对齐：`diwen-mcp` / `diwen-dsh` 依赖 `diwen ^8.17.0`（round251 起，随版更新）
- ❌ 索引持久化 —— round251 量测后否决：净省 18.1ms（冷启动 5.4%），首次多付 60.4ms 且引入缓存失效面。证据 `docs/bench-index-persist.json`
- ✅ `/schema` 字段级枚举 + 可空 / 可缺 / 可数组声明位（round253，185 字段 / 14 枚举）
- ✅ 同轴多值 OR（`class=甲,乙`）与 `sort` 参数（round253：strokes / char / cp / meaning-first）
- ✅ Pages 部署加健康检查（round252b：artifact 可见性轮询 + 部署后 200 校验）
- ✅ `/find` 的 `fields=` 投影与 `after`/`nextCursor` 游标翻页（round254）
- ✅ 义阙判据全仓库单定义 `isGapSource`（round254）
- ✅ CLI 的 `--fields` / `--after` 与 HTTP 对齐（round255）
- ✅ 游标稳定性测试（合成索引，数据变更后旧游标仍正确，round255）
- ✅ 导出响应 `x-next-cursor` 游标头（游标字形段改 U+XXXX 纯 ASCII，round255）
- ✅ dsh-diwen 真分仓：`scripts/sync-dsh-repo.mjs` 组装插件专属树（round257）
- ✅ 发版前自动查 README 硬编码版本号（`publish-smoke` A3，round257）
- ✅ 游标稳定性测试升级到真数据（55,000 条真记录，round257）
- ✅ sync 并入发版流程：`publish-npm --with-downstream` 自动同步 dsh 仓（round258）
- ✅ `/schema` 枚举补全到 21 个 + 修「混合形状丢子字段」缺陷（round258，字段 185→204）
- ✅ dsh 仓历史清理为单根提交（round258，`--fresh-history`）
- ✅ /schema 字段引入版本 since + 导出列裁剪 columns=（round259）
- ✅ dsh 文档站版本徽章 + sync 先刷文档（round259）
- ✅ sync 正向校验：11 个必需文件 + package.json name（round259）
- ✅ /schema 字段按端点标注 usedIn（实测快照观测到的端点清单，round260）
- ✅ /schema 行键↔导出列换算表 exportColumns（由 FIND_COLUMNS 单一来源生成，round260）
- ✅ 性能基线复测 docs/bench-serve-2026-12.json（round260；绝对值跨会话不可比）
- ✅ exportColumns 行键↔导出列对照表进 API 文档站（round261）
- ✅ P1 语义审定尾批 55 义三族盲审清零 + 概念合并候选清单 docs/SENSE-MERGE-CANDIDATES.md（round261，数据侧）
- ✅ 噪声 NL P1/P2/P4/P5 可插拔层（noise-layers.js，默认关）+ 校准实测 + P5 离线聚合器（round262）
- ✅ 合并候选 C 级第二族复筛（gemma3:12b：双族确认 223 对 / 否决 115 对）+ dsh 真机验证 ALL PASS（round262）
- ✅ 同概念重复义项去重 10 对（可逆台账）+ verifiedBy 形态统一（193,135 条字符串→对象）+ P1 三族 A/B（召回 8/8）（round263）
- ✅ 跨概念合并 M1-M4 逐对证明：47 对过线合并（桩式、词形不动）+ 166 对证明留档（round264）
- ✅ 合并独立复核（mimo+lfm3 双族，未参与原判定）：43/47 通过、4 对有损即回滚 → 终态 **43 对合并**；resolveConcept 桩解引用 API + 台账 CSV（round265）
- ✅ 4 对分歧五裁判终裁（3 重合并 / 1 维持回滚 → 终态 **46 对**）+ resolveConcept 暴露 MCP/CLI（describeConcept 解引用）+ P5 影子闭环演练（round266）
- ✅ 扩展区释义「缺证据」复核（round267）：Unihan kDefinition 只覆盖义阙字 72/11,300（0.6%），英文注不能当辞书释义——阻塞成立并留档；P5 账本来源标签（test/shadow/prod 分组，阈值判定只认 shadow/prod）
- ✅ /stats dataQuality 披露（kDefinition 覆盖对外可查，SCHEMA_VERSION 1.4.0→1.5.0 加法字段）+ 167 对未合并概念的 typed link 表（data/zh-concept-links.json，双族同判定型 35 / 分歧保留双票 132）（round268）
- ✅ 全面体检 + 联网调研 5 方案数学论证择优（round269）：S1 WMV 裁判校准加权（lfm3 p̂=0.898 / mimo p̂=0.880，零权回退）+ S2 Fellegi-Sunter 合并证据分（defMid −2.92 反证，uncertain 132 按 W 排序）+ S3 CSC 混淆集门 strictConfusion（41 对孪生，改写空间坍缩到 ≤4）+ S4 HTTP 加固（414/nosniff/三超时）；S5 启动懒加载不做留档（摊销 327/N ms 风险>收益）
- ✅ WMV 固化进终裁（收缩权重 wmv-vote.mjs，二元票面 0 翻转、4 条终裁不变）+ 链接 uncertain 132 对五裁判定型（round270）：跨任务权重不破平，补票终裁；仍不过半诚实悬置
- ✅ 人工队列收口（round271）：87 对（69 悬置 + 18 反向）mimo-synthesis 精读裁定（定义为准/票面为证/F-S 为参）全量定型，uncertain 132→0、可用率 21%→100%（167/167）+ 关系类代理校准（gemma3 narrower-a 先验等画像留档）+ 数据缺陷移交（冠军定义失真/上位释语混入）
- ✅ 数据缺陷线收口（round272）：18 条释义修复（冠军定义失真 roots+sense 双层 / 释词头·上位语·混义 3 案 / B 类纯释词桩 13 条）台账 zh-definition-fixes.json + 全库三类扫描定性（A 重复释义 1822=合并管线材料、B 释词桩=已修、C 字典体 2538=非缺陷）+ 状元/冠军复核改判 overlap + 校准画像使用指引
- ✅ 外部语义协议调研落地（round273，SCHEMA_VERSION 1.6.0）：Merkle 收据端点（/merkle + /receipt/{id}，响应可离线自证）+ 非标量一致性向量（/stats.conformance 硬失败不可补偿）+ 契约不变式与审计桥（CONTRACT-INVARIANTS.md + contract-audit 6 项）+ 语义漂移度量（semantic-drift.mjs，Jaccard+锚点+κ）+ 合并合流断言（merge-graph 4 项）+ 边类型预留（relationTaxonomy active 4/reserved 6）；四项暂缓（FeatureMask/角色词表/在线信任折扣/NSM 闭集）按用户指示留档不做
- ✅ 私有包身份规范 + 全面体检（round274）：名字 ≤64 / 作者非空 ≤32（导出缺省 Pondsi）/ 版本每段 ≤2 位（上限 99.99.99）双期校验 + 版本循环 nextPrivateVersion（99.99.99 → 00.00.01）+ CLI version-next；体检 npm audit 0 漏洞 / 无 TODO / 性能健康 / CLI 帮助文本补齐 private 全子命令
- ⬜ 缓存失效与索引失效一起设计（数据仍是静态的，暂无需求）

**工程侧可执行计划已收口**（round261 数据侧也收口：P1 队列清零、P1.2 ±3pp 早已达成、合并候选清单已出）。剩余项均有「明确不做」或「缺前提」依据，见 docs/HANDOVER-ROUND261.md 第五节。

## 工程纪律（不变）

- `semanticApproval=false`；机械共识 ≠ 语义批准，分歧诚实悬置
- 改数据必先备份 + SHA256；共享 data/src/tests 仅主线串行写
- 回归必须全绿：run-all 720/0 + standalone 74/74 + typecheck 0
- holdout 116 条冻结
- 凭据只入内存/临时文件，不落仓库，用毕即删
