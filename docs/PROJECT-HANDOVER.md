# 迪文（Diwen）项目总交接文档

> 用途：新会话接续本项目的唯一入口读物。写于 2026-11-17 00:5x（GMT+8），依主人 Pondsi 指令"停下本会话所有任务，写总结交接文档，确保新会话知道迪文具体是什么、怎么做"。
> 状态快照时点：执行阶段①-⑦+⑬已落地，全套回归绿（run-all 737/737 + standalone 33/33）；自动续做已按主人指令冻结（control.json `paused:true`）。
> **第106轮更新（2026-11-17）**：S8 岸位缺陷已修复（bit6 含岸位，距离≥2，岸0逐字节兼容）+ A1 视觉可编码性门禁 + 共享上限常量 S3A_VISUAL_MAX；基线升至 **run-all 745/745 + standalone 33/33**。详见文末「第106轮」节与 `tmp/research-20261117/`。
> **第125轮更新（2026-11-17，最新状态见 §14）**：roots **3043**（194 语义场）；读音层 pinyin **2179/3043（71.6%）**（T29 多字词 +1446 机械合成 + 4 缺陷修复 + T29b kTGHZ2013 现行规范单读判据再解 193 字典分歧词 + T30 抹/嚼单字多音按义取音 curated，**单字活跃层 535/535 全覆盖**）；义项库 **40 词形/156 义项/71 映射/85 verbatim/0 近似**（T27 折/fold→1223 定向校正）；独立中文 gold **342 句**（基线 accuracy 0.5351，冻结 holdout 116 签名 c88d1aef…）；回归基线 **run-all 745/745 + SELFTEST OK + TYP tsc --strict + standalone 51/51**，收尾 N=3 连续干净轮全绿。⚠️ 下方 §四「当前进度与待办」/§六「诚实边界」为**第105轮历史快照**，§12/§13 亦为历史，新会话以 **§14** 为准。control.json 仍 `paused:true`（未恢复自动续做）。

> **⚠️ 本文档为历史交接（快照止于 round128，2026-11-17）。** §12/§13/§14 各自称「当前权威」均属**历史快照，不再代表现状**；round136-164 的权威状态、指标与版本见 **[docs/IMPROVEMENT-ROADMAP.md](IMPROVEMENT-ROADMAP.md) §0/§4**（概念 3050 / 候选 41-170 / gold 1096-151 / 读音 3049-3050 / 回归 718+54 / curated 0.9828 / diwen@6.3.0·diwen-mcp@6.3.0·diwen-dsh@0.3.0 / MCP 3 工具 45 断言 / open-core npm 三包 / LICENSE 商用版 / dsh 强制层+开关 / C3·C14 / 公开仓 Pondsi/dsh-diwen）。
> **引用更正**：`docs/AUTO-CONTINUE-PLAN.md` 已删除（仅历史引用，克隆者不可达）；裸 `control.json` 实为 `tmp/auto-continue/control.json`（tmp/ 已 gitignore，不入库）。**typescript 当前不在 devDeps**（仅 esbuild）→ `npm test` 的 `tsc --strict` 检查走「不可用则跳过并判通过」分支（tests/run-all.js），故下文历史「tsc --strict 编译通过」为当时工具链可用时的记录，非当前环境实测。

---

## 一、迪文是什么（项目本质，必须先读懂）

**迪文是一套人工构造的"概念书写系统"**，不是自然语言，不是翻译器：

1. **概念库**：每个"概念"（不是每个词）是一条记录，由唯一码位 `(s3a, s3b)` 确定（机器组合空间 150×25=3750，视觉组合空间 128×25=3200，现有 **3043 条概念**在 `data/roots.json`，含字段：`id / s3a / s3b / field / lemma_en / lemma_zh / bfo_type / place / nsm`，后又增 `pinyin / pinyin_source / sense_key`）。每个概念可渲染成唯一图形/文档（SVG 版面由行列推导，`src/core/s8.js` 管 8 槽位编码 S1..S8，modulus 4096）。
2. **双向转换的不对称性（主人 2026-11-16 架构指令，核心）**：
   - **迪文 → 自然语是唯一的**（一个概念组合只表达一个意思）；
   - **自然语 → 迪文不唯一、不能机械一一映射**——正确路径是**模型理解语义后"迪文填空"**。机械匹配器降级为：候选义项生成器 + 规范校验器 + 兜底通道。
3. **多义项列举（主人 2026-11-17 指令）**：每个字/词要在义项库中有**多个解释和概念**（新华词典式），供模型按语境选正确的那个。
4. **如实指向原文（主人 2026-11-17 指令）**：有些自然语是迪文中不存在的概念（尤其无法量化的模糊内容），**如实指向原文（verbatim）保留，绝不强行选一个迪文**。已落地为 `mapText().uncovered` 输出契约（决策⑬）。
5. **语言政策（主人 2026-11-16 指令，永久）**：**取消"17种语言锚点"和一切枢轴语言**。每种语言以自身语义为锚点独立直接映射到迪文；禁止参考英文或其他语言给中文定界；全部语言独立映射完成后才审查可合并部分，不能合并是常态，禁止强合并。当前只做中文（zh/zh-TW），其他语言暂停。

一句话：**迪文 = 概念的机器可校验书写层；自然语进来的正确姿势是"模型按义项库理解语义 → 选/填概念 → 机械校验"，而不是查表替换。**

## 二、工程架构（怎么做）

### 2.1 目录地图（项目根 = `C:\Users\p\.openclaw\workspace-cloud\tmp\Diwen`）

```
data/
  roots.json              3043 概念（顶层即数组；权威源，roots.yaml 为导出物勿双写）
  lexicon-aliases.json    别名表（surface→lemma_zh，现76条）；校验器要求目标必须是 lemma_zh
  mapping-eval.json       65条纯中文评测集（MAP F1≥0.79 等断言的数据源）
  zh-senses-shadow.json   中文义项证据载体（定义/例句/来源/引证；现3条：人口批准/面积立项3043/注水不批）
  pinyin-exempt.json      同形同音异义豁免白名单（成对登记4要素）
  surfaces/<lang>.json    各语言表面词形包（中文主要走 roots+aliases，不走这里）
src/
  mapping/index.js        核心：matchSpans/matchRoots/mapText/resolveMode/validateLexiconAliases
                          （分词过滤、守卫表、degraded、surface、uncovered 都在这）
  mapping/coverage.js     measureCoverage 覆盖度
  mapping/calibrate.js    evaluateThresholds 三态阈值校准
  mapping/protocol.js     模型映射契约 buildMappingPrompt/parseMappingResponse（新架构复用）
  lexicon/index.js        loadLexicon/validateLexicon（含 pinyin-guard 接入）/buildIndex
  lexicon/segment-zh.mjs  jieba 分词（@node-rs/jieba，仅 zh/zh-TW 启用）
  validate/pinyin-guard.js 决策⑦ pinyin 护栏 R1-R7（warn/strict 双档）
  core/s8.js              8槽位编码；gcd/index.js GCD 关键词白名单
  cli.js                  CLI（mapping-eval 支持 --lang zh|legacy；解析模式行走 stderr）
tests/
  run-all.js              主回归（npm test → 期望"通过 745 项"）
  run-standalone.mjs      standalone 套件批量回归（50文件；2026-11-17 流程整改新增）
  zh-uncovered-verbatim.mjs 决策⑬ uncovered/verbatim 契约（10断言）
  （其余30+ standalone：模式迁移/缓存/守卫/双路径门禁等）
docs/
  PROJECT-HANDOVER.md     本文件
  AUTO-CONTINUE-PLAN.md   自动续做计划（唤醒纪律全文）
  LANGUAGE-INDEPENDENT-MAPPING.md 语言独立映射政策
  SENSE-INVENTORY.md      ⑭义项库建设规格（三层载体/四步流程/试点清单）
  zh-sense-approvals.md   代批签署文件（人口/面积/注水/全面/今→现代，全部有案）
  SEGMENTATION-DECISION.md / ZH-SENSE-EVIDENCE.md 等
tmp/research-20261116/round102-exec-phase/
  model-driven-architecture.md    模型驱动迪文填空架构（六段流水线）【注意：在 tmp 轮次目录，不在 docs/】
  default-migration-spec.md       ⑥默认迁移+混排M1规格（M1部分未落地）【同上，在 tmp 轮次目录】
tmp/auto-continue/
  control.json            自动续做控制（当前 paused:true + autoAdvanceHold:true）
  receipts/               每个唤醒批次的消费/完成回执（accepted≠completed 分开记账）
tmp/research-20261116/
  round*/                 各轮 REPORT.md 与证据（round93-105 为当前执行阶段的来龙去脉）
  round104-exec-phase2b/  ⑥a 全套证据（before/after 报告、verify-105.md、test-review-105.md、compliance-review.md、backup/20261116-235733）
```

### 2.2 核心机制（改代码前必知）

| 机制 | 位置 | 要点 |
|---|---|---|
| 语言模式 | `resolveMode()`（mapping/index.js） | **唯一默认定义点**：不传 lang=纯中文 `zh`；`legacy`（英文混合旧路径）只能显式传；`null/''/0/'en'` 一律 RangeError。红线：src/ 内禁止再出现 `lang: options.lang`、`lang: undefined`、`?? 'zh'`、`opts = {lang`（有 grep 红线自检） |
| 分词过滤 | matchSpans 内 `alignToTokens` | jieba 分词边界过滤是生产路径；span 起止必须对齐 token。只对中文+分词可用时生效 |
| 单字守卫 | `SINGLE_CHAR_GUARD` | 「使用/即使」类双字组合里的单字不单独命中（前瞻/回看两字） |
| 复合守卫 | `COMPOUND_GUARD`（方案C） | 「一方面/另一方面/两方面/三方面/多方面/各方面」内部的多字 span（如方面）丢弃；与单字守卫**并列不合并**；「方面」类词入库前必须有它 |
| 降级态 | `zhDegraded()` | 中文文本 +（segmentZh:false 或分词器不可用）= 降级：**禁用单字匹配**（③，已批准副作用=降级态合法单字丢失，压掉56%误绑）；降级结果带 `degraded:true`、zh 模式带 `segmenterAvailable:false`；非降级输出**不带** degraded 键（逐字节不变不变式） |
| span.surface | matchSpans | 每个 span 带 `surface=text.slice(start,end)`（不变式，有测试钉死） |
| uncovered/verbatim | mapText().uncovered（决策⑬） | 无概念的自然语片段 `{start,end,surface,reason:'no-concept'}` 如实指向原文；契约：surface=原文切片、与 spans 不重叠、内容字符被 spans∪uncovered 完整分割。**禁止把 uncovered 内容强映射为概念** |
| pinyin 护栏 | pinyin-guard.js（决策⑦） | R1缺失=unverified不阻断 / R2同形同音异义需白名单 / R4带调符号禁数字 / R5来源枚举(unihan@15.1等) / R6 sense_key 组内唯一（warning）/ R7覆盖率看板。`mode:'warn'`灰度当前；P3后切 'strict'。`_pinyin_status` 运行时注入不落盘 |
| 缓存 | _matcherCache WeakMap | 按 lex 身份+别名内容签名双键 LRU（上限8）；命中前校验词形快照，支持词表原地变更。改匹配逻辑必须跑缓存测试 |

### 2.3 回归基线（每次改动后必须全绿）

```powershell
cd C:\Users\p\.openclaw\workspace-cloud\tmp\Diwen
npm test                    # run-all.js：期望「通过 745 项，失败 0 项」+ SELFTEST OK（第106轮起；原 737）
node tests/run-standalone.mjs   # 期望「standalone: 通过 50/50」
```
- **745 是运行期计数**（静态 check( 经循环展开）。第106轮 S8 岸位修复 +5、A1 视觉门禁与共享上限常量 +3，故 737→745。增删断言会改变计数——变化必须在 REPORT 里注明来源。
- **测试连锁面警示**：删/改 roots 条目会连锁 run-all.js 的 3043 计数/id 1..3043/COVERAGE roots===3043、selftest、zh-coverage-kpi（totalRoots/roundtrip）、zh-sense-gold（rt.total）、zh-natural-entry-fixes/zh-regional-surfaces（distinct concepts）、ko-sense-cleanup、MAP F1≥0.79、HOLDOUT F1≥0.74、表层包 zh/zh-TW size+surface-counts、roots.yaml/owl 导出同步（run-all:1495）、冻结 holdout（zh-gold-holdout:116 逐字一致+签名）等。**动 roots 前先列连锁清单。**（第119轮面积立项实测连锁：数据8+测试9文件16处+holdout定向校正。）

### 2.4 改动纪律（红线，永久）

- **事务备份先行**：改代码/数据前复制到 `tmp/research-20261116/roundNN*/backup/<时间戳>/` + SHA256；回滚指针写进当轮 REPORT。
- **共享文件仅主线写**：子代理只写自己目录的文档，不改代码/数据/roots/git。
- **每轮 3 个 2-D 子代理**（2-D/deepseek-v4.1-flash）做独立验证/取证/设计，主线综合。
- **引证纪律**：禁虚构文号；同体系来源不互证；机械结构/hash/回归/模型意见不得冒充"来源真实、语义正确、人工批准"。
- **测试期望变更**：断言不删不放宽；每处变更归类（迁移/适配/新断言）并留改前备份。
- **决策必须正文详述**（方案/优缺点/举例），不能只写文档。
- 浏览器硬约束、trash>rm、唤醒准入纪律等见 workspace AGENTS.md，同样适用。

## 三、已批准的决策清单（全部有签署/轮次记录）

| 决策 | 内容 | 状态 |
|---|---|---|
| 语言政策 | 无锚点、无枢轴、各语言自语义、只做中文 | 永久生效 |
| 架构 | 迪文→自然语唯一；自然语→迪文模型填空；机械匹配=候选生成器；完善概念归类优先于补词 | 永久生效 |
| ① 4条误绑 | 积→乘积/熟→煮熟/松→松树/白→白色（词形精化） | ✅ 第102轮落地 |
| ② 错槽归位 | 6条移字段 + 干(id1142)停用 + 今→现代（见⑫） | ✅ 第102轮落地 |
| ③ 降级标记 | 降级态禁单字 + degraded 标记 | ✅ 第103轮落地+独立验证 |
| ④ surface 字段 | span.surface 原文切片 | ✅ 第103轮 |
| ⑤ 8缺词 | 第一批4词（面条/面食/拉面→面、画面→图画）+ 方案C守卫表；全面→完整（⑪） | ✅ 部分落地；方面/面临/面子待义项证据 |
| ⑥ 默认迁移 | 默认=纯中文、legacy 显式、五调用点、测试迁移 | ✅ ⑥a 落地（verify/testreview 双过）；⑥b 混排M1 未落地（设计包被主人叫停，m1-design-105.md 可能未写完） |
| ⑦ pinyin 护栏 | P0-P2 落地（18字读音+sense_key+校验器 warn 档） | ✅；P3/P4/strict 待做 |
| ⑧⑨⑩ 代批 | 人口✅（限定写法）/面积❌退回/注水❌不批 | 签署于 docs/zh-sense-approvals.md |
| ⑪ 全面归属 | 短期挂 2032+known-imprecision（已落地），长期立 comprehensive 新概念 | ✅ 签署 |
| ⑫ 今→现代 | 维持（词形精化正确；真删除违反校验+连锁27语言包）；「今」→present 列缺词候选 | ✅ 签署 |
| ⑬ uncovered/verbatim | 无概念自然语如实指向原文 | ✅ 落地（10断言测试） |
| ⑭ 义项库 | 每字词多义项列举供模型选（zh-sense-candidates 三层载体） | 规格已立（docs/SENSE-INVENTORY.md），**试点未执行** |

## 四、当前进度与待办（第105轮历史快照）

> ⚠️ **本节为第105轮历史快照，已被 §7–§12 取代。** 下方"737/737 + 33/33""3039 词根""面积退回中""gold 未建""wholeTaskComplete=false"等均为当时状态，**新会话以 §12 为准**（当前 roots 3043 / 回归 745+50 / gold 342 / 面积已立项）。此处仅作历史保留，不改写。

### 已完成（全部回归绿：737/737 + 33/33）
执行阶段一①②、二A③④、二B⑤⑦、⑥a默认迁移、⑬uncovered契约、合规审核（compliance-review.md）+流程整改（run-standalone.mjs）。

### 待办（按优先级）
1. **第105轮结算**：verify-105.md（PASS，D1-D6 登记）与 test-review-105.md（通过，净+21断言）已到待整合；m1design 被主人叫停取消（其任务=⑥b M1 设计包，重启时需重派）。D1 裁决要点：mapText 非降级态不带 degraded:false 是**有意保留**（第103轮"非降级逐字节不变"不变式），需在 REPORT 正式记录此裁决与规格§1.2字面的偏离。
2. **⑥b 混排 M1**：按 default-migration-spec.md §2.4（脚本 run 切分→每 run 单语→偏移合并→status 只判一次；单语短路保证 A1 零差异）。注意 V1/V2 确认项（surfaces 包 concepts 表、语言清单）。**A5 未落地，汇报时不得标已完成**。
   ⚠️ A1 证据表述（verify-105 提醒，防止新会话夸大）：65 条纯中文下改前 default 与 legacy 的**评测指标行完全相同**，before-default vs before-zh 差异仅为 2 行标注文案；正确表述是"改前默认路径缺 zh 声明与降级可见性"，**不是**"改前两种口径评测指标不同"。
3. **⑭义项库试点**（主人最关心）：18 字多义项列举（面/白/长/重/开/少/生/累/点/差/背/好/教/折/数/藏/恶/难）+ 高歧义词（面子/方面/全面/注水/人口/面积），按 SENSE-INVENTORY.md 四步流程（词典取证→列举→映射/verbatim→歧义句集验证）。产出 zh-sense-candidates.json + 词典来源留痕。
4. **概念批次**：立 comprehensive 新概念、aspect（方面）、confront（面临）；「今」→present 补立。统一处理 id/码位/测试连锁（码位 55:3/55:4 已预留方面/面临）。
5. **⑤第二批余项**：方面/面临/面子 词典义项证据后入库（方面的守卫前置已完成）。
6. **P3/P4**：第二义项条目（注意：第102轮改名已消解积/熟/松/白同形冲突，P3 需按义项库新架构重设而非照搬旧补丁包）+ pinyin 测试断言 + warn→strict 切换。
7. **小项**：zh-matcher-cache-capacity.mjs L27 空转探针修复（夹具双字化）；cli.js:365 文案与 README 的 lang 说明；verify D2（首次降级 console.warn 一次）；面积义项（换/增建筑语境例句）/注水（语料两步法）/「常住人口」定义原件——证据类待办。
8. **全词库中文独立语义审定**（3039 词根/535 单字，实测口径；旧交接写 541 为误）持续滚动——长期主线，配合⑭。

## 五、恢复步骤（新会话照做）

1. 读本文件 → `docs/AUTO-CONTINUE-PLAN.md`（唤醒纪律）→ `tmp/auto-continue/control.json`（当前 **paused:true**，是主人叫停状态，**未经主人明确许可不得恢复自动续做**）。
2. 跑回归确认基线：`npm test`（= run-all && run-standalone）+ `node tests/run-standalone.mjs`（期望 **745/745 + SELFTEST OK + standalone 50/50**，第119轮当前基线；旧 737/33 为历史）。
3. 若要继续工作：先向主人确认恢复 → 解冻 control（paused:false / autoAdvanceHold:false）→ 从"待办"清单取下一项，按"改动纪律"执行（备份→改动→全套回归→独立复核→REPORT/HANDOVER/receipt 记账→65秒窗口）。
4. 记账三件套每轮必写：轮次 REPORT.md、HANDOVER.md 追加、`tmp/auto-continue/receipts/<batchId>.json`。监控三重保险：监控报告文件 + `_未读.json` 追加 + progress_card。
5. 模型策略：主模型 xiaomi-mimo/mimo-v2.6-pro，子代理固定 3× 2-D/deepseek-v4.1-flash。

## 六、诚实边界（第105轮历史快照）

> ⚠️ **本节为第105轮历史快照，已被 §12.4「当前诚实边界」取代。** 下方"⑥b 未落地""⑭只有规格没有数据""面积退回中""独立 gold 未建"等均已在此后轮次推进/改变，新会话以 §12 为准。此处仅作历史保留。

- ⑥b 混排 M1 未落地（A5）；⑭义项库只有规格没有数据；P3/P4/strict 未做；其他语言全部暂停。
- "常住人口"定义原件（部门统计标准）未核实，任何引用不得挂文号。
- 面积义项退回中（需建筑语境例句或一手引证）；注水仅"媒体用法"级路径且需语料两步法。
- 真实 TypeScript 编译从未执行（工具链问题）；独立中文 gold 未建（评测 gold 仍为 legacy lemma 查表，报告已标注）。
- 测试期望在⑥迁移/③适配中有改动（test-review-105.md 逐条审计通过、净+21断言），但"改前备份非文件系统 cp"的两个文件（zh-cross-path-consistency.mjs `.pre105` 为 transcript 重建、run-standalone.mjs 系新增无原版）已在 review 中如实披露。
- `wholeTaskComplete=false`：整体任务未完成，交接后由新会话继续。

---
写入：大龙虾｜2026-11-17 00:5x（GMT+8）｜依据：Pondsi 00:46 指令
关联：轮次细节见 `tmp/research-20261116/` 各 round REPORT；决策签署见 `docs/zh-sense-approvals.md`；自动续做冻结记录见 `tmp/auto-continue/receipts/owner-stop-20261117-0046.json`。

---

## 七、第106轮更新（2026-11-17，本会话）

依据主人指令"查看交接文档…从数学上证明可行性…根据最新任务计划继续推进…不要停，直到把迪文的中文部分全部完成"。本轮在冻结态下经主人本会话明确授权继续工作（control.json 仍 paused，未恢复自动续做）。

### 7.1 第105轮结算（整合 verify-105 / test-review-105）
- ⑥a 默认迁移：**双复核通过**。verify-105.md PASS（A1/A2/A3/A4/A6降级态达标，无半迁移，红线 grep 0 命中）；test-review-105.md 通过（11/11 规格落实，净 +21 断言 123→144，0 删 0 放宽）。
- **D1 正式裁决**：`mapText` 非降级态**不带** `degraded:false/segmenterAvailable:true` 是**有意保留**第103轮"非降级输出逐字节不变"不变式，**优先于** default-migration-spec §1.2 字面（§1.2 要求 zh 恒带两字段）。裁决：维持现状（仅降级才带键），规格 §1.2 表述应据此对齐。评测场景的可观测性已由 `predictionOptions.segmenterAvailable` 覆盖。直接消费 mapText 的调用方如需自证分词器可用，应调 `segmenterAvailable()`。
- D2（首次降级 console.warn 一次）未实现、D3（legacy 降级也带 degraded，改前既有）、D4（cli.js:365 文案只提 zh）、D5（README 无 lang 说明）登记为小项簇（待办9）。D6=A5 混排 M1 未落地（待办8），**不得标已完成**。
- A1 证据正确表述：65 条纯中文下改前 default 与 legacy 评测指标行完全相同，差异仅 2 行标注文案；应说"改前默认路径缺 zh 声明与降级可见性"，**不是**"改前两种口径评测指标不同"。

### 7.2 两份评审实测复核（详见 tmp/research-20261117/round106-verify/FINDINGS.md）
- **S8 岸位缺陷确认且范围纠正成立**：实测 126/126 使用 s3a 值的 bit7 翻转被误判 DATA_CELL（影响全部 3039，非 Qoder 评审写的 50.5%/1536）。另一 AI 的 100% 纠正正确。
- **组合坐标碰撞确认**：composeRoot 返回 s3a=base.s3a、s3b=构式索引，无槽位字段；两同 s3a 基础词根套同构式 → 同坐标（实证 id1/id101 + PASSIVE → 均 0:4）。
- **口径修正**：单字实测 **535**（旧交接 541 误）；非空互异 lemma_zh **3038** + 1 demoted（id1142 干，无 lemma_zh）；读音层悬空确认（roots 无 pronunciation/syllables/reading 字段）。
- **新发现**：生产 mapText→matchSpans 是**贪心最长匹配+jieba边界过滤**，dpMaxCoverage（含 tie-break）仅 surfaces.js/测试用；§2.3 DP 最优性定理不直接覆盖生产路径。另一 AI"DP 无 tie-break"部分错误（已有次级判据）。

### 7.3 本轮已落地（回归绿 745/745 + 33/33）
- **S8 岸位修复**（src/core/s8.js）：bit6=(popcount(code)+half)&1，生成/解码两侧一致。数学证明：128 签名两两汉明距离≥2（8128 对穷举）、全槽全值全 8 比特单翻 1816 次必判 S8_ROW、岸0逐字节兼容、数据格岸位篡改 128/128 检出。新增 5 条回归断言（复发守卫）。备份 `tmp/research-20261117/round106-s8fix/backup/20261117-035859/`。**待主人确认**（改岸1视觉，机器层与岸0不变，可逆）。
- **A1 视觉可编码性门禁**：全部词根 s3a≤S3A_VISUAL_MAX(127) 断言；共享上限常量 `S3A_VISUAL_MAX=127`/`VISUAL_COMBINATION_SPACE=3200` 入 constants.js，s8.js 取值表改用共享常量（消硬编码 128）。+3 断言。
- **文档修正**：constants.js/lexicon-index.js 陈旧注释（60×25=1500→150×25=3750/128×25=3200）；本交接 §一.1 组合空间、§2.1 规格文档真实路径（在 tmp/research-20261116/round102-exec-phase/，非 docs/）、§四.8 单字 535、基线 745。

### 7.4 待办状态刷新
- 待办1（105轮结算）：✅ 本节完成。
- 待办3（⑭义项库）：进行中——18 字词典取证已派 3 个子代理（汉典 zdic），主线做概念映射+6 高歧义词（按 zh-sense-approvals 签署）。
- 待办4（概念批次）：实测多数第二义项可挂现有概念（长zhǎng→生长1603、好hào→喜欢779、教jiào→教育817、数shù→数字1048、恶wù→厌恶2321、难nàn→灾难2910、背bēi→携带1416、面face→脸958、今→现在151）；真正需新 root 集中在 comprehensive/aspect(方面)/confront(面临)。
- 待办2/5/6/7/8/9/10：续做。

## 8. rounds 107–109 推进（2026-11-17，回归绿 745/745 + standalone 41/41）

> 详见 docs/REPORT-20261117-rounds107-109.md + round107/108/109 receipt。semanticApproval=false。

### 8.1 已落地
- **⑥b 混排 M1（中文-only，待办8/D6）**：src/mapping/mixed.js 脚本 run 切分 + mapText 混排分支。Han run 独立 jieba、非 Han 不桥接（暂停语言+无枢轴→unsupported/verbatim）、coverage 单一分母、status 判一次、mixed/segments/lang:'mixed' 标注。单语短路 A1 零差异（diff 证实）。含 kana/hangul 时 han 非中文→整段 unsupported（脚本≠语言）。389 句语料核心输出零差异。tests/zh-mixed-runs.mjs 15/15。
- **独立中文义项级 gold（待办7/C2-C3）**：src/mapping/sense-gold.js（校验器+义项级打分+三态 P/R+bootstrapCI）；data/zh-sense-gold-draft.json 210 条（conceptId+sense_key+verbatim，**非英文 lemma**，消除§3.C gold 循环张力）；往返一致性 3039/0 失败 + 蕴含待判包 113 条（entailment=null，model-phase）。基线义项级 accuracy 52.4%（CI[0.457,0.591]）。tests/zh-sense-gold.mjs 10/10。
- **覆盖率 KPI + 审定滚动队列（待办10）**：coverage-kpi.mjs / review-queue.mjs（312 项：概念缺口42/多义19/多place58/pinyin按域193）。tests/zh-coverage-kpi.mjs 5/5。
- **独立复核 + 修复**：【示例】代码审查员只读审查，修 7 项（日文当中文/原型污染/×÷符号/CI漏检/nResamples=0/空断言/hangul扩展），均实测验证+防复发断言。
- **CI 加固**：npm test = run-all && run-standalone（主 CI 不再漏检新门禁）。

### 8.2 待办状态刷新
- 待办8（混排 M1）：✅ 中文-only 落地（M2 语言识别待盲测集）。
- 待办7（独立 gold）：✅ 基础设施+首批210草案；满量600+/holdout≥100/模型蕴含接入待决。
- 待办10（KPI+审定队列+收尾）：✅ 基础设施+N轮全绿+独立复核。
- 待办4（概念批次）：仍待主人批准动 roots（连锁清单见报告决策1）。
- 待办9（pinyin/双因/D2）：主体待决（报告决策2-5）；L27探针/cli.js:365文案已完成。

### 8.3 待主人决策（详见报告§三，含方案/优缺点/举例）
1 概念批次（动 roots 连锁）｜2 uncovered 双因｜3 uncovered 内容定义口径（é 非ASCII拉丁，改前既有）｜4 pinyin P3/P4/strict｜5 D2 console.warn｜6 满量 gold 投入方式｜7 验证增强纳入验收｜8 C1 CI 回填旧报告｜9 90 义项代批签署。

## 9. rounds 110–111 推进（2026-11-17，回归绿 745/745 + standalone 43/43，连续3轮）

> 详见 docs/REPORT-20261117-rounds110-111.md + round110/111 receipt。semanticApproval=false。

### 9.1 已落地
- **策略 B 义项选择协议（§1.1/§5.6）**：src/mapping/sense-selection.js（提示词/解析/查表不编造/义项级打分/双策略分歧看板）；build-sense-selection-packet.mjs 渲染待判包（318用例/34词形，modelPhase=true）。tests/zh-sense-selection.mjs 10/10。模型在线接入待主人定模型/API。
- **义项库扩充（⑭，10字/54义项/108句）**：expand-sense-library.mjs（双合同联动+事务备份+gold再生）+curate-sentence.mjs。真实 zdic 证据（www 404→非www curl 成功）；保守概念映射仅本义恒等挂8概念（满54/空53/真57/假58/深1247/打1016/花525/光1418），46义项 verbatim 兜底。词形24→34/义项90→144/句210→318；基线 accuracy 0.5238→0.5566（177/318，CI[0.503,0.613]）。机械不变式扫描 pass。tests/zh-sense-expand.mjs 12/12。
- **计数断言迁移**（适配·数据扩容，非放宽，改前备份+SHA256）：zh-sense-gold/zh-sense-selection/zh-coverage-kpi 三文件计数同步。

### 9.2 待办状态刷新
- 待办7（独立 gold）：草案 210→318；满量/holdout/模型蕴含仍待决。
- 待办4（概念批次）：仍待主人批准动 roots；本轮+46 verbatim 义项立项需求并入，审定队列 concept-gap-verbatim 41→87。**中文部分主要瓶颈=概念立项（owner-blocked），义项枚举管线已就绪可重复。**
- 策略 B 模型在线接入：新增待决（定模型/API+授权）。

### 9.3 待主人决策
沿用 §8.3 九项；刷新：决策9 义项代批 90→**144**；新增决策10 策略B模型在线接入。概念缺口队列 total 312→**368**。

## 10. 第112轮独立验收（2026-11-17，确保验收无问题才停）

> 详见 docs/REPORT-20261117-rounds110-111.md §五 + tmp/research-20261117/round112-acceptance/RECEIPT-112.md。semanticApproval=false。

### 10.1 独立代码审查 3 缺陷全修复（根因+防复发+复测）
- **①[中高] 浮点/越界 span 合同缺口 + CLI 非原子写**：validateSenseSentences 增整数/边界校验（与 sense-gold spanOk 同口径）；expand-sense-library CLI 改为先内存再生+校验 gold、失败在备份/落盘前退出。防复发 zh-sense-expand #10/#11；CLI 实跑浮点 patch→exit 1、三 data 文件 SHA256 全 UNCHANGED、未触发备份。
- **②[中] 缺 senses 的 patch 抛 TypeError**：改 `e.senses||[]`，结构错误由候选校验上报。防复发 zh-sense-expand #12。
- **③[低] dualStrategyDivergence 原型名键误判分歧**：改 hasOwnProperty 判自有键。防复发 zh-sense-selection #10。
- 测试期望变更：**新增防复发断言 4 块（expand 9→12、selection 9→10），无删除/放宽/迁移**。修复前备份 round112-acceptance/backup/<ts>/（SHA256）。

### 10.2 验收信号全过
3 连续干净回归轮（745/745+SELFTEST OK+standalone 43/43）；盘完整性探针 PASS（gold 318/surfaces 34/senses 144/sentences 318/baseline 177/318=0.5566，修复前后各一次）；gold 再生逐字节一致；基线可复现；新增 54 义项 108 句语义抽查全部与 zdic 义项划分一致；备份 SHA256 一致+扩容前计数核对（24/90/210）；roots 未触动（3039，id 1..3039）。

### 10.3 状态
中文部分可独立做的工作已全部完成并验收干净。剩余均为主人决策（§9.3 十项），主要瓶颈=概念立项（owner-blocked，动 roots 连锁）。control.json paused:true 未恢复自动续跑。

## 11. 第113轮 · 10项主人决策自行裁定（2026-11-17，回归绿 745/745 + standalone 49/49）

> 授权：Pondsi 2026-11-17"待我决策的9项，全部由你自行判断…不要选择人工判断，全部由你自行完成"+ §9.3 第10项。详见 [RECEIPT-113.md](file:///C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/tmp/research-20261117/round113-decisions/RECEIPT-113.md)（每项含方案/优缺点/举例/落地/证据/回滚）。全部 semanticApproval=false，不冒充人工批准。编号沿用 §8.3 决策1–9 + §9.3 决策10（D1–D10 为别名；勿与 §8.1 第105轮 D1–D6 小项簇混）。

### 11.1 十项裁定与落地
- **D1 概念批次**：方案C变体——新增 comprehensive(全面,3040@55:3)+aspect(方面,3041@55:4)，existence/Quality/单place，nsm[ALL,SIDE,SOMETHING]/[ONE,SIDE,SOMETHING]。**roots 3039→3041，194场不变**。confront 推迟（零候选证据，公理④禁无证造概念）；present 不新增（now_t151 现在已存在，依 ⑫ 今→现代维持，今缺词待扩充批次）。⑪全面近似2032→精确3040 迁移执行、别名删除；aspect×3 verbatim→精确3041。候选映射57→60/verbatim87→84/近似1→0。21文件事务备份+10测试迁移（适配非放宽）+新增防复发断言。
- **D2 uncovered双因**：A+C混合——reason 冻结 'no-concept' 不动，新增 detail（no-lexicon-entry 可补词 / no-concept-gap 需立项）。零冻结断言破坏。
- **D3 uncovered口径**：方案A——内容字符扩 \p{L} Unicode 字母（é 保真进 uncovered/分母），ASCII_WORD 匹配边界不变（A1 零差异）。
- **D4 pinyin**：格式（ISO7098:2015）+sense_key R6组内唯一升硬门禁（新建 src/validate/pinyin-guard.js），覆盖率维持 warn 灰度18/3041；3021补读音列长期A。
- **D5 console.warn**：方案A——分词器不可用进程级 warn 一次（opts.warnDegraded 门控），显式降级不污染。
- **D6 满量gold**：方案B（模型起草+代批）路线 + 功率定标诚实校正（gold-power-sim.mjs，项目LCG bootstrap）：**n=600实得≈±4pp非±3pp；±3pp需n≈1057/1068/1058(p0.5472)**；FPC仅N≈1387省力。满量执行待模型API+裁决（资源阻塞）。
- **D7 验证增强纳入验收**：方案A机械侧——新建 tests/zh-roundtrip-verify.mjs 永久门禁（概念身份往返3041自适应0失败+蕴含包契约entailment=null+打分三态脚手架+双策略可组合）；语义蕴含留D10模型。
- **D8 CI回填**：方案A——eval-ci-backfill.json（MAP n65 f1.831 CI[.786,.870]红线.79held / HOLDOUT n19 f1.769 CI[.628,.867]红线.74held），只披露不动红线。
- **D9 144义项代批**：docs/zh-sense-approvals.md ⑬ 签署（构造诚实性，非语义唯一性）；semanticApproval=false/requiresHumanReview=true 维持；⑨⑩verbatim不变式跨批次稳定。⑬-补记更新D1后计数。
- **D10 模型在线接入**：方案C——本地 qwen3:8b 适配器+远程兜底+机械校验（tests/zh-model-adapter.mjs）；smoke n24 senseKeyAccuracy79.17% invalid0 **零网络出境**，非全量基准（须D6实测）。

### 11.2 验收信号
run-all 745/745+SELFTEST OK（exit 0）+ standalone 49/49（新门禁 zh-pinyin-gate/zh-gold-power-sim/zh-roundtrip-verify/zh-eval-ci/zh-model-adapter 全PASS）。D1备份SHA256一致+diff仅+2概念无缩进漂移；zh3105/zh-TW3082 size===keys.length；ko冻结3039/3932；MAP/HOLDOUT红线held；gold accuracy 0.5566→0.5472（净−3=3单字aspect句gold变严under-map，根因已测非回归）。

### 11.3 状态与未完成
10项决策全部自行裁定完毕，可独立做的已落地+验收绿。**有意推迟**：confront（待取证）、今缺词（待扩充批次）、⑨面积/⑩注水（prior裁定不翻案）。**资源阻塞**（需主人提供）：D6满量gold执行（模型API授权+n≈1058双标注裁决）、D7/D10模型在线蕴含闭环（待D6）、D4 pinyin覆盖3021概念（长期A）。其他26语言暂停（公理⑤）。control.json paused:true 未恢复。未提交/未推送/未发布；其他语言包既有未提交改动非本轮所为，未触动。

---

## 12. 第114–119轮推进 + 收尾验收（2026-11-17，**当前权威状态，新会话以本节为准**）

> 授权：Pondsi"继续，完成所有的任务""不要停，直到把迪文的中文部分全部完成""把你可以完成的任务全部独立完成""确保验收没有问题才停下""待我决策的9项全部由你自行判断（不要选择人工判断）"。本节取代 §四/§六 历史快照。全部 `semanticApproval=false`，不冒充人工语义批准。逐轮 RECEIPT 见 `tmp/research-20261117/round114-full-eval/`、`round115-t16/`、`round116-d6-holdout/`、`round117-expand/`、`round118-pinyin/RECEIPT-118.md`、`round119-area/RECEIPT-119.md`；代批签署见 `docs/zh-sense-approvals.md` ⑬-补记2/3/4。

### 12.1 当前数据快照（实测，独立盘探针证实）

| 层 | 当前值 | 说明 |
|---|---|---|
| **概念 roots** | **3043**（id 1..3043 连续，194 语义场，码位对/lemma_en/lemma_zh 全唯一） | 第113轮 +comprehensive3040/aspect3041；第115轮 +confront3042；第119轮 +面积3043@125:11(measure2/Quality) |
| **读音 pinyin** | **538/3043**（全 `unihan@15.1`；单字 533/535 覆盖，抹1193/嚼1209 多音跳过；9 条 pinyin_note） | 第118轮 D4 机械补全 18→538；多字词 2505 条无读音（R1 unverified 不阻断） |
| **义项候选库** | **40 词形 / 156 义项 / 70 映射 / 86 verbatim / 0 近似** | `data/zh-sense-candidates.json`；`semanticApproval=false`/`requiresHumanReview=true`/`independentGold=false` |
| **歧义句证据** | 342 句（每义项≥2 书证，surface 恰一次，span 机械 indexOf） | `data/zh-sense-ambiguous-sentences.json`，真实 zdic 引证 |
| **独立中文 gold** | **342 句 / 185 verbatim**；`independentGold=true`（curated zdic，非模型自产） | `data/zh-sense-gold-draft.json` 与 `buildSenseGoldDraft` 再生**逐字节一致** |
| **冻结 holdout（D6）** | **116**（freeze-time goldSize 326 / devSize 210 / splitSeed 1 / holdoutTarget 120）；签名 `fe212ccc…` | 扩容新句一律入 dev（当前 dev 226）；holdout 不调参；g0206 面积随 gold 定向校正 |
| **确定性基线** | accuracy **0.5322**（182/342），overMap 48 / underMap 89，CI[0.4795,0.5848] | 机械匹配器候选生成基线（公理②：非唯一映射，模型按语境填空） |
| **模型在线（D7/D10）** | 本地 qwen3:8b，**零网络出境**；318 gold senseKeyAcc 0.9088 / conceptAcc 0.9465 CI[0.9214,0.9717]，显著优于基线（CI 不重叠） | 第114轮全量 + 第117轮新增16句 concept 14/16(0.875)>>基线4/16(0.25)；2 处古汉语消歧偏误诚实留痕，gold 不自动改 |
| **表层包** | zh **3107** / zh-TW **3084**（size===keys.length，distinct concepts 3043） | 面积/面積 已入包；ko 冻结 3039/3932 未触动 |
| **导出** | roots.yaml / diwen-ontology.owl 再生 **3043**，与 run-all:1495 同步门禁一致 | |
| **回归基线** | **run-all 745/745 + SELFTEST OK + standalone 50/50** | 第106轮 737→745；standalone 第116轮 49→50（+zh-gold-holdout） |

### 12.2 逐轮落地（114–119）

- **第114轮 D7/D10 模型在线蕴含闭环**：本地 qwen3:8b 适配器实测（零出境，fallback=null/invalid=0），318 gold 上 conceptAcc 0.9465 CI[0.9214,0.9717] 显著优于确定性基线 0.5472（CI 不重叠）——**公理②实证**：机械匹配漏/误映射，模型按语境选义虽非完美但显著更优。模型意见≠真值，`semanticApproval=false`。
- **第115轮 T16 confront 立项 + 今入库**：zdic 取证（面临"在面前遇到（问题、形势等）"）→ confront **3042**@55:6（causation/Process，nsm[HAPPEN,SIDE,SOMETHING]，与 happen43 不碰撞）。今入库为多义 surface（公理③）：now→151 / modern→1301 / if→verbatim（条件连词迪文无对应，公理④）；即将/金/姓等书证不足保守省略。roots 3041→3042，candidates 36/148/63/85，gold 326。
- **第116轮 D6 冻结 holdout**：`scripts/qa/gold-holdout.mjs`（分层比例 LCG 切分 + SHA256 代批签名 + devOf）+ `tests/zh-gold-holdout.mjs`（7 门禁：完备性/确定性/防篡改突变/规范化/合法子集/落盘自洽/原型污染）。holdout 116 冻结于 goldSize 326，**一经冻结不调参、不随扩容改动**；禁跑 gold-holdout CLI（会按当前 gold 重冻结破坏 freeze 留痕），内容校正用定向 fix-holdout。standalone 49→50。
- **第117轮 T17 measured 扩充 行/得/还/间**：+4 高频多义字/+8 义项/+16 书证句（行walk436/road1053/row verbatim；得obtain770；还return1014/still2342；间between2352/gap verbatim）。**roots 3042 不变**（不新增概念）。candidates 40/156/69/87，gold 342，基线 0.546→0.5322（gold 变严非能力回退：单字行/得/还/间非匹配器词形→under-map+11，公理②实证）。holdout 116 不变，新句入 dev（226）。模型新增16句 concept 14/16>>基线4/16；2 处"还/hái仍然"古汉语模型偏误读为返回，诚实留痕不改 gold。
- **第118轮 D4 pinyin 覆盖 18→538**：Unihan@15.1 机械补全单字读音（byTier 349+1+165+5=520，5 处人工 override 切qiē/炸zhá/咳ké/薄báo/帆fān，躺tǎng 冲突解决，血xuè note，抹/嚼多音跳过）。R6 组内唯一硬门禁=0（lemma_zh 全唯一）。`RECEIPT-118.md`。同时 ⑨面积/⑩注水 zdic 再取证（`evidence/zdic-mianji.html`/`zdic-zhushui.html`，curl+UA percent-encoded HTTP200）。
- **第119轮 ⑨面积 path(b) 立项 3043 + ⑩注水维持 verbatim**：
  - **面积**：zdic 一手引证（词语解释「平面或物体表面的大小」+ 国语辞典「物体表面或平面图形的大小称为「面积」」）→ 通用维度量概念 **3043**@125:11（measure2/Quality，nsm[MUCH,SOMETHING]，模板取 length2876；lemma_en `area_measure` 避 `area`135 碰撞）。原退回理由①定义例句错配②镜像非官方均消解。path(a) 建筑面积专用义（GB/T 50353）仍待 openstd 官方复核，本轮不立。面积/area 由 verbatim→精确映射。
  - **注水**：zdic 仅 literal 灌装义「将水灌入容器内」（《三国演义》"注水于盂"），**无虚报/夸大义**；与 round98 监管口径反向结论一致。**维持 verbatim 不立概念**（公理④）；语料两步法（BCC/CCL）登录受限→**资源阻塞待办**。
  - **基线中性（关键诚实性）**：3 面积句由"verbatim 正确拒答"转"映射正确"，correct **182 守恒**，accuracy 0.5322/overMap48/underMap89 全不变——**立项非刷分**，独立探针全量重算证实。
  - **治理不变式迁移（断言不删不放宽）**：`zh-sense-candidates-data.mjs` 面积 verbatim 守护**升级为精确映射守护**（钉死 concept3043+area_measure+面积，更强断言，循 D1 全面 precedent）；注水 verbatim 守护保留。`zh-mixed-runs.mjs` test6 `'面积area'`→`'注水area'`（保持 concept-less 意图）。
  - **连锁**：数据 8 文件 + 测试/脚本 9 文件 16 处精确字符串迁移（逐处 occurrence===1 校验）+ holdout g0206 定向校正（签名 554b8df4→fe212ccc，freeze meta 326/116/210 保留）。`RECEIPT-119.md` + approvals ⑬-补记4。

### 12.3 收尾验收信号（确保验收无问题才停）

- **N=3 连续干净全量回归**：`round119-area/acceptance-round-1/2/3.log` 各 run-all **745/745 + SELFTEST OK（exit0）+ standalone 50/50**。本会话收尾再复跑一次确认：run-all 745/745+SELFTEST OK+3043 概念往返、standalone 50/50、独立盘探针与存档 `probe-acceptance.json` **逐项一致**。
- **独立盘探针 ALL CLEAN**（`probe-area-verify.mjs`，fresh process，27+ 标量检查 + 复合）：roots3043/ids连续/对+lemma唯一/fields194/lexValid；pinyinGuardOk/R6=0/withPinyin538；candValid/面积3043/70-86-0；sentValid；goldDiskEqualsRegen/goldValid/342/185；holdoutSigValid/meta326-116-210/deepEqualGold；zh3107/tw3084 distinct3043；map面积→125:11 STRUCTURED coverage1 / 面积area→mixed FALLBACK_TEXT / 注水area→REJECT allNoConcept；baseline0.5322/182/48/89；KPI3043/538/70/86；queue86/58；roundtrip3043/0/0；render3043面积；yaml/owlSync3043。
- **备份完整性**：round119 backup 19/19 SHA256 **OK**（含 holdout 后补）+ rollback-pointer.json；round118 backup 3/3。事务备份先行纪律遵守。
- **冻结态未恢复**：`control.json` `paused:true` / `autoAdvanceHold:true` / `wholeTaskComplete:false` 未触动。**未提交/未推送/未发布**；其他语言包既有未提交改动非本轮所为，未触动（AGENTS.md"不撤销其他已完成修改"）。

### 12.4 当前诚实边界（未完成/资源阻塞，不得对外宣称完成）

- **⑩注水虚报义**：BCC/CCL 语料两步法（随机100条人工判读+置信区间）**语料库登录受限**，本轮无法执行→维持 verbatim，**资源阻塞**（需主人提供语料访问，见 §12.5）。
- **多字词读音**：538/3043 覆盖（单字 533/535）；**2505 条多字词无 pinyin**（Unihan 仅单字，多字需词典读音源）+ 抹/嚼多音跳过——长期 A，warn 灰度未切 strict。
- **path(a) 建筑面积专用义**：GB/T 50353-2013 官方文本（openstd.samr.gov.cn）待一字不差复核，本轮只立通用义 3043，不立建筑专用概念。
- **gold 功率**：342 句基线 CI≈±5pp；D6 诚实定标 **±3pp 需 n≈1058**（p0.5472）。满量 gold 需模型 API + 双标注预算（资源阻塞）；当前 342 为诚实可用基准，非满功率。
- **语义批准口径**：候选库 `semanticApproval=false`/`requiresHumanReview=true`/`independentGold=false`；gold `independentGold=true`（curated zdic）但 `semanticApproval=false`。模型在线评测≠人工语义唯一性批准（公理②，语义消歧由模型承担）。
- **其他 26 语言全部暂停**（公理⑤，无枢轴/无锚点，各语言自语义独立映射，待主人明确恢复）；真实 TypeScript 编译从未执行（工具链）。
- `wholeTaskComplete=false`：**中文部分可独立做的工作已全部完成并验收干净**；剩余均为资源阻塞/长期滚动项（§12.5），非能力缺口。

### 12.5 需主人协助/资源项（非"待决策"——10项决策已第113轮自行裁定完毕；以下为需主人提供外部资源才能推进的阻塞项）

1. **⑩注水语料两步法**：需 BCC/CCL 语料库访问（登录受限）。方案：(a) 主人提供语料库账号/访问→跑随机100条判读+CI，最多立"媒体用法"级义项（强制带"非规范术语"边界）；(b) 主人提供100条注水虚报义真实用例+出处→人工判读；(c) **维持 verbatim（当前，诚实，公理④）**。优缺点：a/b 可证新闻书面语稳定用例但需资源且最多媒体级；c 零资源零风险但虚报义永久 verbatim。
2. **满量 gold ±3pp（n≈1058）**：需模型 API 授权 + 双标注预算。方案：(a) **维持342（±5pp，当前诚实可用）**；(b) 模型起草+代批扩到~1058（需API，功率达标但代批非人工语义批准）；(c) 主人人工双标注（最权威但人力成本高）。
3. **多字词 pinyin 2505 + 抹/嚼**：长期 A。方案：(a) **维持 warn 灰度（当前）**；(b) 联网词典补全多字读音（需资源+引证留痕）；(c) 切 strict（会阻断未覆盖词，**未就绪不可切**）。
4. **path(a) 建筑面积专用义**：方案：(a) **只立通用义3043（当前）**；(b) 主人提供 GB/T 50353 正式文本→复核后立建筑专用概念；(c) 购正式标准。
5. **其他26语言恢复**：公理⑤暂停，需主人明确恢复指令 + 各语言独立映射（禁枢轴/禁强合并）。

### 12.6 恢复步骤刷新（取代 §五 旧基线）

1. 读本文件 **§12**（当前权威）→ `docs/AUTO-CONTINUE-PLAN.md` → `control.json`（**paused:true，未经主人明确许可不得恢复自动续做**）。
2. 跑回归：`npm test`（=run-all && run-standalone）期望 **745/745 + SELFTEST OK + 50/50**；独立盘探针 `node tmp/research-20261117/round119-area/probe-area-verify.mjs` 期望与 `probe-acceptance.json` 一致。
3. 续做从 §12.5 资源项取（需主人提供资源）或长期滚动（多字读音/全词库审定）；按改动纪律（备份→改动→全套回归→独立复核→RECEIPT/HANDOVER/receipt 记账）。**动 roots 前先列连锁清单**（§2.3 警示，第119轮实测数据8+测试9文件16处+holdout）。
4. 模型策略：主模型 xiaomi-mimo/mimo-v2.6-pro，子代理 3× 2-D/deepseek-v4.1-flash；模型在线评测本地 qwen3:8b 零出境。

写入：大龙虾｜2026-11-17（GMT+8）｜依据：Pondsi"继续完成所有任务/确保验收无问题才停"指令｜本节为第114–119轮当前权威状态。

## 13. 第120轮 · 中文端到端可用性落地 + 缺陷审计修复 + 收尾验收（2026-11-17，**当前权威状态，新会话以本节为准**）

> 授权：Pondsi"直到中文部分全部完成，可以使用，中文部分已经没有问题才算完成""继续完成所有任务""确保验收没有问题才停下""待我决策的9项全部由你自行判断（不要选择人工判断）"。本节取代 §12 权威状态。全部 `semanticApproval=false`，机械规范通过/模型意见/回归绿**均不冒充人工语义批准**。证据见 `tmp/research-20261117/round120-usability/`（`pipeline-smoke.json`、`backup/20261117-101700/`、`cli-audit/`）。

### 13.1 端到端可用性落地（公理②核心：模型理解语义→填迪文空，此前各模块未连线）

- **编排器 `src/mapping/pipeline.js`（新增）**：`mapChinese(text,opts)` 异步串起 §5 六阶段——①语言识别 zh ②分词/词形（mapText 机械候选）③概念候选列举（`data/zh-sense-candidates.json`，只列举不裁决）④模型义项选择（策略B，`selectSenses`）⑤迪文填空（span 回填，查表不编造）⑥机械规范校验（`validateFillContract`，失败→确定性保底）。返回 `{contract,mechanical,tokens,selection,modelUsed,fallbackUsed,fallbackReason,validation,semanticApproval:false}`。三模 `--model auto|deterministic|off`。
  - **自一致性投票（id-token 解码脆弱性缓解）**：8B 约束解码对任意关联 id token 脆弱（内容词退化为 null）。`ID_SCHEMES=['w','t','s']` K=3 中性 id 框架 + `resolveVote` 非null优先聚合。实测 `一碗面` w0→noodle、t/s→null，投票恢复 noodle359。合法"无概念"用 verbatim 义项（如 measure_word）而非 null。
  - **机械保底守卫（本轮审计修复，见 §13.3）**：只有候选表提供≥1非null概念的 surface 才交模型路由（`conceptSurfaces`）；候选全verbatim的 surface（折/注水）保留机械匹配，避免路由摧毁合法概念。候选值域约束只施加于**实际路由**的 surface，未路由 token 只受规范校验。
- **迪文→中文 `describeConcept(id)`（公理①唯一释义）**：lemma_zh 权威表面词 + 候选库词典释义/读音/例句/来源（同体系来源不互证，仅呈现）+ 槽位。`concept 3043→面积`（measure2/Quality，zdic 一手引证）。
- **CLI 中文入口 `src/cli.js`**：`map <text|--file f> [--model auto|deterministic|off] [--provider p] [--svg out.svg] [--json]`；`concept <id> [--svg out.svg]`。`--svg` 空词守卫（status=unrepresentable 时打印"无可渲染概念…未写 SVG"，不崩溃）。退出码=规范校验通过?0:1。
- **生产导出**：`src/index.js` +20 导出（mapChinese/describeConcept/fillContractToDoc/loadCandidates/CANDIDATES_PATH + model-adapter/fill-contract/sense-selection 公开符号），**254→274**。`types/index.d.ts` +20 单行 `export declare` 声明，**tsc --strict 编译通过**。
- **渲染闭环**：`fillContractToDoc`（S1..S7→s1..s7）→`toSVG`→`decodeDocument` 多词往返 OK。

### 13.2 真实模型 smoke 证据（本地 qwen3:8b，零网络出境，非 gold 基准）

`scripts/qa/pipeline-smoke.mjs`（非回归门禁，需 Ollama 在跑）→ `pipeline-smoke.json`：**12 句 / 12 valid 契约 / 3 modelUsed**。

| 句 | auto | deterministic | 说明 |
|---|---|---|---|
| 一碗面 | 面**359**(noodle/food2) model=true | 面958(脸) | **模型按语境纠正 MFS 基线**（公理②实证）|
| 面对面 | 面958+对面2360 ok model=true | 同 | face×3 投票 |
| 面积 | 面积**3043** ok model=true | 同 | area×3 |
| 注水 | unrepresentable model=**false** | 同 | 候选全verbatim→机械保底不路由，公理④如实拒答 |
| 折 | 折**1223** ok model=**false** | 同 | **机械保底守卫**：候选全verbatim 不摧毁合法概念1223 |
| 打折 | 打折689 ok | 同 | 整词 lemma |
| 白雪皑皑/他打开了门/这本书很厚/他跑得快/面条很好吃/一面鼓 | partial/unrepresentable model=false | 同 | 候选未覆盖→机械结果即最终 |

诚实边界：small-n smoke 证**机制连通性 + 投票缓解 + 机械保底**，**不是**全量准确率；迪文中文义项全量准确率未知，须 D6 满量 gold（n≈1058）实测；8B WSD 仍有限。

### 13.3 缺陷审计与修复（机械不变式扫描，根因+防复发+复测）

- **审计方法**：`probe-candidate-audit.mjs` 对 40 词形/156 义项做"机械root∈候选值域"不变式扫描 → **2 处数据不一致**：
  - **折（关键可用性回归，已修复）**：词库实有概念 **1223**(折/actVerb1_0)，但候选表 break/bend/fold/discount **全 concept=null(verbatim)**。原路由把匹配 span 折→1223 强制为 verbatim→**摧毁合法概念**。
  - **开（概念边界，文档化）**：机械 lemma 开→**1001**(coreSingle3)，候选 open→**1046**(打开/universal1)；1001∉候选。二者皆合法概念，属 §7 概念重叠边界归类问题。
- **修复（代码守卫，零数据改动，零冻结holdout连锁）**：
  - 根因：候选表对某 surface 不完整（全verbatim）时，模型无从选概念，路由只会损失信息。
  - 设计：`conceptSurfaces` 只路由有≥1非null候选概念的 surface；候选值域约束只施加于实际路由 surface（未路由 token 只受规范校验，否则1223被误判非法）。
  - 复测：折 off/deterministic/auto **三模一致→1223 valid=true**；开 off→1001、模型路径→候选概念且候选约束通过；注水 unrepresentable 不再浪费模型调用。
  - **防复发门禁**：`tests/zh-pipeline-e2e.mjs` 新增 **M（折1223三模不摧毁+不路由）/N（开边界路由约束）**，连同 A–L（off/det/auto、投票防复发D、throwing/invalid保底、verbatim通道、多候选对齐、describeConcept、渲染往返、空文本拒绝、无候选）共 14 组，零网络。
- **数据修复留作取证审计项（不静默改）**：折/fold→1223、开/1001 边界归类须 zdic 取证 + 连锁评估（候选数据→gold/holdout 签名，D6 冻结禁改），属 §13.6 资源/决策项，**本轮未改 data/roots/gold/holdout**。

### 13.4 收尾验收信号（确保验收无问题才停）

- **N=3 连续干净全量回归**：每轮 `npm test` = run-all **745/745 + SELFTEST OK（exit0）+ TYP tsc --strict 编译通过 + standalone 51/51**。standalone 50→51（+zh-pipeline-e2e）。
- **TYP 严格门禁全过**：src 导出 **274**（精确计数+唯一，254→274 为**适配**非放宽，断言不删不放宽）；d.ts 值声明覆盖全部导出/无多余/函数单行带返回类型/括号平衡/package types 入口/tsc --strict。
- **CLI 真实运行**：`map 一碗面 --model deterministic`→面958 partial valid exit0；`map 折 --model off`→折1223 ok 100% exit0；`map 一碗面 --model auto`→**local/qwen3:8b 面359(food2)** valid exit0；`concept 3043`→面积+zdic释义 exit0；`map 白雪皑皑 --svg`→空词守卫"无可渲染概念"exit0 不写文件；`--svg` 写 mian.svg/area.svg 成功。
- **备份完整性**：`backup/20261117-101700/` 7/7 SHA256 **OK**（pipeline.js/cli.js/index.js/index.d.ts/run-all.js/zh-pipeline-e2e.mjs/pipeline-smoke.mjs）+ LATEST-rollback-pointer.txt。事务备份先行纪律遵守。
- **冻结态未恢复**：`control.json` `paused:true`/`autoAdvanceHold:true`/`wholeTaskComplete:false`/`zhOnly:true` 未触动。**HEAD=9608082 未变，未提交/未推送/未发布**；其他语言包既有未提交改动非本轮所为，未触动（AGENTS.md"不撤销其他已完成修改"）。
- **更正 §12.4**：旧载"真实 TypeScript 编译从未执行（工具链）"——本轮 typescript 可用，**tsc --strict 实测通过**（TYP 门禁），该历史边界已消解。

### 13.5 当前诚实边界（未完成/资源阻塞，不得对外宣称"中文全部完成"）

- **端到端路径已可用且自洽**（文本→候选→模型填空→契约→校验→渲染；迪文→中文释义；CLI 入口；真实模型纠正 MFS），但**"可用"≠"全量语义无误"**：
  - **候选库广度**：仅 **40 词形/156 义项** 经模型 WSD 富化；其余 surface 机械结果即最终（候选未覆盖不路由）。全中文义项富化是长期滚动项。
  - **uncovered 粒度**：候选字埋在更长 uncovered 串内（如"一面"/"白雪"/"这本书很"/"跑得快"）不被模型路由——与 §5.2 设计一致（机械 span 粒度），非缺陷但是覆盖限制。
  - **覆盖率地板**：确定性基线 accuracy≈0.5322；功能词/迪文无对应词如实 verbatim（公理④），coverage 非100%属设计。
  - **8B WSD 准确率有界**：全量准确率未知，须 D6 满量 gold（n≈1058，±3pp）实测；当前 342 句为诚实可用基准（±5pp）。
  - **混排文本**：仅映射汉字 run（公理⑤中文独立，其他语言暂停）。
- **候选数据审计项（开/折）**：代码守卫已防可用性回归，但候选表数据完整性（折应引1223、开/1001边界）须取证后数据修复（连锁 gold/holdout），见 §13.6。
- **语义批准口径**：候选库 `semanticApproval=false`/`requiresHumanReview=true`/`independentGold=false`；gold `independentGold=true`（curated zdic）但 `semanticApproval=false`。模型在线评测/机械规范通过≠人工语义唯一性批准（公理②）。
- `wholeTaskComplete=false`：**中文端到端可用路径已落地并验收干净，可独立做的缺陷已修复**；剩余为资源阻塞/长期滚动/取证审计项（§13.6），非能力缺口。

### 13.6 需主人协助/资源项（承 §12.5，10项决策已第113轮自行裁定；以下为需外部资源/授权才能推进）

1. **⑩注水虚报义**：BCC/CCL 语料库登录受限。方案 (a) 主人提供语料访问→随机100条判读+CI（最多媒体级义项，强制"非规范术语"边界）；(b) 主人提供100条真实用例+出处；(c) **维持 verbatim（当前，诚实，公理④）**。
2. **满量 gold ±3pp（n≈1058）**：需模型 API + 双标注预算。(a) **维持342（±5pp，当前）**；(b) 模型起草+代批扩~1058（代批非人工批准）；(c) 主人人工双标注（最权威，人力高）。
3. **候选数据完整性修复（折/fold→1223、开/1001 边界）**：需 zdic 取证 + 连锁评估。(a) **维持代码守卫（当前，防回归，零数据风险）**；(b) 取证后修候选数据→须重评 gold/holdout 签名（D6 冻结禁改，需主人授权重冻结或定向 fix-holdout）；(c) 概念边界归类审计（开1001 vs 打开1046 是否合并/区分，公理⑤不强行统一）。
4. **多字词 pinyin 2505 + 抹/嚼**：长期 A。(a) **维持 warn 灰度（当前）**；(b) 联网词典补全（需资源+引证）；(c) 切 strict（未就绪不可切）。
5. **path(a) 建筑面积专用义**：(a) **只立通用义3043（当前）**；(b) 主人提供 GB/T 50353 正式文本→复核立建筑专用概念；(c) 购正式标准。
6. **其他26语言恢复**：公理⑤暂停，需主人明确恢复指令 + 各语言独立映射（禁枢轴/禁强合并）。

### 13.7 恢复步骤刷新（取代 §12.6）

1. 读本文件 **§13**（当前权威）→ `docs/AUTO-CONTINUE-PLAN.md` → `control.json`（**paused:true，未经主人明确许可不得恢复自动续做**）。
2. 跑回归：`npm test`（=run-all && run-standalone）期望 **745/745 + SELFTEST OK + tsc --strict + 51/51**；端到端门禁 `node tests/zh-pipeline-e2e.mjs`（零网络，A–N 14组）；真实模型 smoke `node scripts/qa/pipeline-smoke.mjs`（需 Ollama，期望 12/12 valid）。
3. 中文入口：`node src/cli.js map "<文本>" --model auto|deterministic|off [--svg out.svg]`；`node src/cli.js concept <id> [--svg out.svg]`。
4. 续做从 §13.6 资源项取（需主人资源/授权）或长期滚动（候选库富化/多字读音/全词库审定）；按改动纪律（备份→改动→全套回归→独立复核→RECEIPT/HANDOVER 记账）。**动 roots/data/gold/holdout 前先列连锁清单**（第119轮实测数据8+测试9文件16处+holdout 签名）。
5. 模型策略：主模型 xiaomi-mimo/mimo-v2.6-pro，子代理 3× 2-D/deepseek-v4.1-flash；模型在线评测/端到端填空本地 qwen3:8b 零出境。

写入：大龙虾｜2026-11-17（GMT+8）｜依据：Pondsi"直到中文部分全部完成可以使用没有问题才算完成/确保验收无问题才停"指令｜本节为第120轮当前权威状态。

## 14. 第121–125轮 · 数据缺陷定向校正 + 候选审计有界收尾 + 多字读音有界批次 + 单字读音层收尾（2026-11-17，**当前权威状态，新会话以本节为准**）

> **⚠️ 历史快照横幅**：本节止于 **round128**（全文未含 round136-164）；「当前权威」为当时口径。**现状权威见 [docs/IMPROVEMENT-ROADMAP.md](IMPROVEMENT-ROADMAP.md) §0/§4**（3050 概念 / 候选 41-170 / gold 1096-151 / 718+54 / 6.3.0 三包 / MCP 3 工具 / 强制层+开关 / C3·C14 / 商用 LICENSE / 公开仓 dsh-diwen）。下方数字（3043/745/40-156 等）保留作历史，不改写。

> 授权：Pondsi"直到中文部分全部完成，可以使用，中文部分已经没有问题才算完成""继续完成所有任务""确保验收没有问题才停下""如果有任何需要我协助的都不要停下问我，可以先不做不确定的任务，把其他的任务都完成掉，然后报告进展/已完成/未完成/需协助（具体+举例+方案+优缺点）""继续进行未完成的任务要先规划再逐个全部完成""待我决策的9项全部由你自行判断（不要选择人工判断，可联网搜索）"。本节取代 §13 权威状态。全部 `semanticApproval=false`。证据见 `tmp/research-20261117/round121-t27-fold/`、`round122-t28-audit/`、`round123-t29-pinyin/`。

### 14.1 当前权威状态表

| 维度 | 当前值 | 本轮变更 |
|---|---|---|
| **概念 roots** | **3043**（id 1..3043 连续，194 语义场，码位对/lemma_en/lemma_zh 全唯一） | 不变（T27/T29 均不新增概念） |
| **读音 pinyin** | **2179/3043（71.6%）**（全 `unihan@15.1`；**单字活跃层 535/535 全覆盖**） | **T29 +1446 多字词机械合成 + 4 缺陷修复 + T29b +193 字典分歧词 + T30 抹/嚼单字 curated +2**（538→1984→2177→2179）；余 864 全为多字词 unverified 待审 |
| **义项库候选** | **40 词形/156 义项/71 映射/85 verbatim/0 近似** | **T27 折/fold→1223**（映射 70→71，verbatim 86→85） |
| **独立中文 gold** | **342 句**，基线 accuracy **0.5351**（correct 183/overMap 46/underMap 90） | T27 g0136/137/138→1223（0.5322→0.5351，匹配器零改动，gold 校正非刷分） |
| **冻结 holdout** | **116**，签名 **c88d1aefc436a73a9e3a1e314cc93089b40ffc06c834d3cf29255b6d2578cad3** | T27 定向 fix-holdout g0138（fe212cc…→c88d1aef…），freeze meta 326/116/210/seed1 保留 |
| **回归基线** | **run-all 745/745 + SELFTEST OK + TYP 274 导出 + tsc --strict + standalone 51/51** | 不变；N=3 连续干净轮 |
| **端到端** | pipeline.js 三模可用，CLI map/concept，真实模型 qwen3:8b 零出境 | T27 后折/fold 选义→1223 正向路由（M2 门禁） |

### 14.2 T27（第121轮）折/fold→1223 定向数据校正

- **缺陷**：词库实有概念 **1223**（折/fold/actVerb1_0），但候选表 折/fold 误标 `concept=null/verbatim=true`，gold g0136/137/138 同误。zdic「折叠 [fold]」一手取证（`round121-planning/zdic-fold.html` 108406 字节，curl -L + UA）。属内部一致性缺陷（概念早已存在，误标 verbatim），非新概念立项。
- **连锁校正（按 id 定向，非全量重生成）**：候选 折/fold→1223（break/bend/discount 仍 verbatim）；歧义句 g0136/137/138→1223；gold-draft CLI 再生（g0136/137/138 conceptId 1223/domain actVerb1_0）；**holdout 定向 fix-holdout g0138**（替换为 gold-draft 同 id 条目 + 重算签名 + 保留 freeze meta，**禁跑 gold-holdout CLI 重冻结**）；4 测试断言迁移（zh-sense-gold correct 182→183/overMap 48→46/underMap 89→90；zh-coverage-kpi accuracy 0.5351/verbatim 85；zh-sense-candidates-data 折/fold 精确映射守护；zh-pipeline-e2e M 门禁迁合成夹具 + M2 正向）。
- **基线中性诚实**：匹配器零改动；accuracy +0.0029 全来自 gold 校正（g0136/137 overMap→correct +2，g0138「对折」正确拒答→underMap -1），**非刷分**。
- **M 门禁迁移根因**：T27 后真实数据中"候选全 verbatim 但词库有概念"的 surface 归零（折是唯一实例，缺陷类已消除）→ M 改用**合成夹具**（深拷贝候选表强制折全 verbatim）考验收卫不变式，更强（不依赖真实数据是否恰有缺陷）；M2 证真实 fold 选义正确路由 1223。deterministicSelect（MFS 首义）未改（公理②保底基线既定行为，避免范围蔓延）。
- 验收：N=3 绿 + 独立 6 节探针；HEAD/freeze/roots 不变。证据 `round121-t27-fold/REPORT.md`、`backup/20261117-103548/`（7 文件 SHA256 OK）。

### 14.3 T28（第122轮）候选库富化扩充审计 · 有界收尾

- **L1 机械可证缺陷类已穷尽**：`probe-misverbatim.mjs` 扫描"候选 verbatim 但词库实有同 lemma 概念"→ **exactCount=0**（T27 折是最后一例）。
- **L2 跨 lemma 语义候选 30 处**：需逐义 zdic 取证 + 语义判断 + 重连锁（候选→gold/holdout 签名）+ 公理④/⑤谨慎（不强行统一义项）→ **不确定/高风险，按主人指令跳过**，文档化选项留待主人决策。未改代码/数据。证据 `round122-t28-audit/REPORT.md`。

### 14.4 T29（第123轮）多字词 pinyin 有界批次

- **缺口精确分类（完整 Unihan kTGHZ2013/kXHC1983 权威现代字典，避 kMandarin 主音陷阱）**：2503 无读音多字词 = **1446 安全单读合成** + 705 多音须按义取音 + 351 字典读音数分歧 + 1 含数字（144个）。
- **已补全 1446**：词内每字权威单读音且无字典分歧 → 逐字音节机械合成（正确、免费 Unicode 许可）。**修复 4 缺陷条目**（煮熟/松树/白色/乘积 原仅末字音节→补全，按义取音 round98 证据）。withPinyin 538→1984。
- **格式约定 T29-D**：多字词 pinyin=逐字音节数组（R4 禁多调符连写串）+ pinyin_note 注明"音节序列非多读音备选"（满足 R4b）；warn 灰度未切 strict。CLI `concept` 显示 `读音:cún,zài`（逗号拼接，data note 澄清语义）。
- **连锁有界**：仅 root.pinyin 三字段 + zh-coverage-kpi:41（538→1984 精确等值）+ coverage-kpi:81 note；roots 计数/id/坐标/渲染/gold/holdout/候选全不变（独立探针逐字节证明）。
- **余 1057 待审（资源阻塞）**：705 多音词需词级读音（CC-CEDICT **CC-BY-SA 4.0 share-alike** → 主人级数据许可决策；pypinyin 数据亦 CC）；351 字典分歧须逐字审；1 数字短语。
- 验收：N=3 绿 + 独立全量探针 6/6（1446 全量复核非抽样）+ CLI 可用性抽查。证据 `round123-t29-pinyin/REPORT.md`、`backup/20261117-110419/`（3 文件 SHA256）。

### 14.4b T29b（第124轮）多字词 pinyin 第二批 · kTGHZ2013 现行规范单读判据

- **判据**：kTGHZ2013（2013 通用规范汉字字典，现行国家标准）对多音字列全现代读音（round98 实证），故 **kTGHZ2013 单读=权威现代单读**；kXHC1983（1983）多出读音为古读/旧读/变调（属 zhǔ 属文/一 yí,yì 变调/不 bú 变调/化 huā 古读/坏 pī 坯古读/有 yòu 通又/委 wēi 委蛇），依 2013 规范从略。
- **再解 193 个"字典分歧"词**（T29 保守排除的 351 中 kTGHZ2013 单读者）：属性 shǔ xìng/一半 yī bàn/改革 gǎi gé/拥有 yōng yǒu/变化 biàn huà 等。withPinyin 1984→**2177（71.5%）**。变调按字典基调标注（同 T29-D）。
- 余 **864** 待审 = 863 kTGHZ2013 多读（须按义取音）+ 1 数字。（351 分歧 = 193 本批解决 + 158 并入 863；705 双方一致多读 + 158 = 863。）
- 连锁/格式同 T29（仅 pinyin 三字段 + withPinyin 断言 1984→2177 + note）。**N=3 绿 + 独立探针 5/5**（193 全量 kTGHZ2013 复核 + 结构不变式 + 864 未误填 + holdout 不变 + 往返）。证据 `round124-t29b-pinyin/REPORT.md`、`backup/20261117-111630/`。

### 14.4c T30（第125轮）抹/嚼单字多音按义取音 curated · 单字读音层 535/535 收尾

- **缺口**：T29/T29b 后单字活跃层 535 仅余 **抹 id1193（wipe）/ 嚼 id1209（chew）** 2 多音字待审（round118 跳过：取音不唯一）。本轮 zdic + Unihan kTGHZ2013 证据按义取音补全 → **单字层 535/535 = 100%**。
- **取音裁决（公理③多义枚举 + 按义取音，逐字核验禁虚构文号）**：
  - **抹 wipe → mǒ**（kTGHZ2013 256.080:mǒ）：zdic「涂（涂抹/～粉/～黑）；揩擦（～拭/哭天～泪）；除去勾掉（～杀）」，Unihan kDefinition "smear, apply, wipe off, erase" 全对应 mǒ，kMandarin=mǒ 一致。mā（240.050，口语擦表面/抹布）、mò（256.120，抹墙/绕/弦乐指法）他义，note 留痕。
  - **嚼 chew → jiáo**（kTGHZ2013 169.110:jiáo）：zdic「用牙齿咬碎（细～慢咽/味同～蜡），本义以牙磨碎食物 [chew]」。**kMandarin 主音 jué 是陷阱**（jué 因「咀嚼」复合词高频列主音，kDefinition "prattle, be glib" 亦 jué 文读引申「嚼舌」），正是 round98 shadow-guard 要拦的「kMandarin 当唯一音」错误；jiào（171.160）为「倒嚼」反刍他义。
- **格式**同 round98/118 单字 curated：单元素音节数组 + `pinyin_source=unihan@15.1` + pinyin_note（按义取音 + 他义 + 证据文号）。
- **连锁有界**：仅 2 根 pinyin 三字段（余 3041 根逐字节不变）+ zh-coverage-kpi:46（2177→2179 精确等值）+ coverage-kpi:81 note。withPinyin 2177→**2179**；单字层 533/535→**535/535**；总缺 866→864（全多字）；pinyin-missing-batch 域 166→165（actVerb1_0 项消失，actVerb0_0 n2→1 余爬行）；queue.total 342→341；verbatim85/multi-place58/approximate0 硬断言全不变。
- 验收：**N=3 绿 + 独立探针 5/5**（结构不变式仅抹/嚼 + 2 单字 kTGHZ2013 复核 + 单字层 535/535 + 余 864 全多字 + guard2179/R6零错 + holdout 签名不变 + 往返 3043/0）+ **CLI 端到端**（concept 1193→读音:mǒ、1209→读音:jiáo）。证据 `round125-t30-mo-jiao/REPORT.md`、`backup/20261117-033014/`（3 文件 SHA256）。

### 14.4d round127 字形读音层 + round128 建筑面积立独立概念（Task #31/#33，2026-11-17 主人指令①③）

- **round127 字形→读音规律（Task #31 ✅）**：主人「7×4 音标，按字形区分读音，单字读音多字连读，无多音字，与义无关，凡此造型即此读音」。落地 `src/phon/form-reading.js`：复用冻结 28 CV 字母表（7 声母 m/k/n/j/s/w/p × 4 韵母 i/u/a/o，§五未触）。**声母←S3a 骨架几何**（Ring→m/Triangle→k/Line→n/Arc→j/Dot→s/Rect→w，p 保留），**韵母←S3b 骨架几何**（Line→i/Triangle→u/Ring→a/Composite→o）。几何由 primitives.js 原语组合按优先规则 Rect>Ring>Triangle>Arc>Dot-only>Line **机械派生**（audit-skeleton-primitives.mjs 源码重推零差异，非位图启发式）。单字 readingOf=CV，多字 readingOfSequence=逐字连读；3750 码空间无多音字（同坐标必同音）；变体/语义场不影响读音（与义无关）。24/28 音节活跃（p 保留）。**附加层**：旧 syllableFor 语义哈希读音保留供 S8 对齐，字形读音为新增独立层。公共 API +14 导出（TYP 274→**288**）。规范 `docs/DIWEN-FORM-READING.md` + 门禁 `tests/diwen-form-reading.mjs`（7 节，含源码重推审计）+ 设计书 §五 修订注。证据 `round127-form-reading/REPORT.md`。
- **round128 建筑面积独立概念（Task #33 ✅）**：主人「建筑面积是单独专有词，应有单独严谨概念」+「禁止其他语言作对照/锚点」。立 **3044**@125:12（measure2/Quality，nsm[MUCH,SOMETHING]，单 place）。**定义中文权威**：GB/T 50353-2013《建筑工程建筑面积计算规范》**2.0.1**「建筑物（包括墙体）所形成的楼地面面积。」经雄安新区政府「多测合一」规程（xiongan.gov.cn 官方，明引 GB/T 50353-2013 2.0.1）+ 广州城建职业学院造价教研室 PDF + 知乎全文 + 百检网 4 来源一字不差互证。**openstd.samr.gov.cn 原件本轮未直接抓取**（诚实留痕，不冒充已复核 openstd 原件）。
  - **英文对照处理**：lemma_en=`jianzhu_mianji` 为**拼音技术标识符，非英文对照/锚点**（§三 允许不带自然语言特权的稳定标识符；validateLexicon 结构必需之待审旧键，lemma_en_note 注明语义权威=中文国标定义）。标准原文英文 "construction area" **不用作对照**。旧面积 3043 `area_measure` 为冻结治理守护+结构键（§五 待审旧实现，不机械删除）。**全量 lemma_en 架构迁移（validateLexicon 强制+冻结守护+matcher+owl xml:lang=en）= 大型逐项迁移，列开放项**，本轮不冒充完成。
  - **连锁**：roots 3043→**3044**；zh/zh-TW 表层包 +建筑面积/建築面積→3044；yaml/owl 再生（owl en 标签=拼音键，旧导出格式）；候选库 40→**41 词形**/156→**157 义项**（mapped+1）；**dev 句集 +2 创作语境句**（342→**344**，g0343/g0344，句集契约「创作语境句非语料来源」）；gold draft 再生 344。
  - **基线实测迁移**（匹配器零改动、既有 gold 零改动，新词自然入库非刷分）：建筑面积已入 zh 包→3044，matchSpans 最长匹配命中 → correct 183→**185**，accuracy 0.5351→**0.5378**（185/344），CI[0.4855,0.593]；overMap46/underMap90 不变。**D6 holdout（116 条）签名 c88d1aef… 冻结未触**（只入 dev）。
  - **字形读音**：3044(125:12)→`mu`（m←S3a125%30=5 Ring，u←S3b12%5=2 Triangle），与义无关。读音层 withPinyin 2179→**2180**/3044（多字词逐字[jiàn,zhù,miàn,jī]，建/筑取380、面/积取3043 已验证字组合）；单字活跃 535/535 不变。
  - 验收：run-all **745/0** + standalone **52/52** + tsc --strict 退出 0 + accept-probe（holdout 签名+概念身份+生产映射[5,9]→3044+字形读音 mu+句集契约）。证据 `round128-jianzhu-mianji/CASCADE.md`、`REPORT.md`、`backup/20261117-125109/`（14 文件）+ `backup/20261117050308.-sentences-cascade/`（4 文件）。

### 14.5 收尾验收信号（N=3 + 独立复核）

- **N=3 连续干净全量回归**：每轮 `npm test` = run-all **745/745 + SELFTEST OK + TYP 274 导出 + tsc --strict 编译通过 + standalone 51/51**。
- **独立探针**：T27 6 节、T29 6/6（1446 全量合成复核 + 4 修复 + 1057 待审未误填）、T29b 5/5（193 全量 kTGHZ2013 复核 + 864 未误填）、T30 5/5（结构不变式仅抹/嚼 + 单字层 535/535 + 余 864 全多字 + guard2179/R6零错）；各轮 holdout 签名不变 + 往返 3043/0。
- **冻结态未恢复**：`control.json` `paused:true`/`autoAdvanceHold:true`/`wholeTaskComplete:false`/`zhOnly:true` 未触动。**HEAD=9608082 未变，未提交/未推送/未发布**；其他语言包既有未提交改动非本轮所为，未触动（AGENTS.md"不撤销其他已完成修改"）。

### 14.6 当前诚实边界（不得对外宣称"中文全部完成"）

- **端到端可用路径已落地并验收干净，可独立做的缺陷已修复**（T27 折数据一致性、T29 多字读音 65% + 4 缺陷），但"可用"≠"全量语义无误"：
  - **读音层**：**3045/3046（99.97%）**；**单字活跃层 535/535 全覆盖**；**T34（round131）863 多字词按义取音**（盲验证99.54%）+ **T36（round132）虚增3045** + **T37（round133）人口3046 pinyin[rén,kǒu]**；semanticApproval=false 代批可用；**余 1 数字词 id3037「144个」豁免**。**字形读音层（round127）另立**：3046 根全覆盖、24/28 音节活跃、与义无关、无多音字（详见 §14.4d / docs/DIWEN-FORM-READING.md）。
  - **候选库广度**：41 词形/157 义项经 WSD 富化（round128 +建筑面积；T36 ⑩注水/inflate→映射虚增3045 媒体级+非规范术语边界；**T37 ⑧人口/population→映射人口3046**，单义安全映射，南京统计局+国家统计局权威定义）；**单义安全映射候选已耗尽**（人口为84 verbatim中唯一单义多字词）；L2 跨 lemma 30 候选属多义单字 WSD 路径（确定性匹配器无法消歧，round122 论证高风险）；其余 surface 机械结果即最终。
  - **覆盖率地板**：满量 gold 确定性基线 micro accuracy≈**0.5173（567/1096，T38 round134 后）**；功能词/迪文无对应词如实 verbatim（公理④），coverage 非 100% 属设计。**确定性基线是下界（公理②无WSD）：单义0.857/多义有概念仅0.221**。
  - **模型 WSD 路径生产实证（T40 round136，qwen4 零本地）**：gold 多义子集 1040 例 5 独立 qwen4 盲选→**概念准确率 0.9923（1032/1040），cluster95%CI[0.9856,0.9981]**，sense_key 命中 0.9856，verbatim 拒答 recall 0.9931。**模型 WSD 将多义映射 0.221→0.9923（+77pp）**。**生产判定：公理①迪文→中文✅生产可用（渲染唯一往返零失败）；公理②中文→迪文✅模型路径生产可用（须配 qwen4 级 WSD+verbatim 保底，确定性机械 alone 不可生产）；定位概念坐标/标注组件非翻译器**。详见 `docs/DIWEN-ZH-USABILITY-PROOF.md`（数学证明）+ round136-wsd-eval/REPORT.md。caveat：qwen4 与 gold 同家族熟悉度偏好+创作语境压力集非真实域，生产宜独立模型复核+域内实测。
  - **B3 多模型交叉验证（T39 round135，拒绝人工）**：95 项 2轮×3=6 独立 qwen4 判读 consensus→映射 56/66 validated（85%）/L2 14等价/6应区分/9张力；**生/alive 确证缺陷定向校正 生命3(live)→活1290(alive/Quality)**（基线中性 holdout 不变 N=3）；行/walk·白/understand·生/bear 经 lemma_en 复核正确/最佳可用。详见 round135-crossval/REPORT.md。
  - **WSD 准确率 CI（决策⑮）**：满量 gold n=1096 已实测。**朴素 CI 半宽≈±3.0pp（Wilson±2.95pp≤3pp）达标**；**义项 cluster CI（权威）半宽±6.55pp 未达**（ρ≈0.6202/Deff4.709/有效 n≈233，正确性由义项决定，补句不能压到±3pp）。**义项级真±3pp 需 ~1058 独立义项（现 157）= 开放项**。semanticApproval=false/requiresHumanReview=true。详见 §14.7-2 / round129-fullgold/REPORT.md+DECISION.md。
  - **概念边界**：开 1001 vs 打开 1046 归类待审计（公理⑤不强行统一）。**建筑面积 3044 已立独立专有概念**（round128，中文国标权威，无英文对照）。
- **语义批准口径**：候选库/gold/模型评测/机械规范通过/机械合成读音 **均 semanticApproval=false**，不冒充人工语义唯一性批准或人工审音（公理②）。
- `wholeTaskComplete=false`：剩余为资源阻塞/长期滚动/主人级许可决策项（§14.7），非能力缺口。

### 14.7 需主人协助/资源/决策项（批量汇总，承 §12.5/§13.6；10项决策已第113轮自行裁定）

1. **⑩注水虚报义**：✅✅ **round130 取证（Task #35）+ round132 媒体级义项立项（Task #36）全完成**。新闻书面语比喻义实证充分（央视/人民日报/BBC/百度百科专条等10源）→ 两步法完成（84条新闻用例17搭配族30+媒体，3独立qwen4盲判读**一致率100%**，比喻义占比79.27% Wilson95%CI[69.28%,86.63%]）→ **新根3045虚增**（xuzeng拼音键/causation/Process/pinyin[xū,zēng]）+ **注水/inflate verbatim→映射3045**（definitionZh强制非规范术语边界）+ 别名注水→虚增（75→76）+ zh/zh-TW表层+注水 + dev句×7 relabel + gold再生1096 + **holdout g0210定向fix-holdout**（签名c88d1aef→bbfda224…，freeze meta保留，仅1条改动）+ yaml/owl再生 + 守护升级（注水verbatim→精确映射守护钉死3045）+ mixed-runs test6 注水area→老area + ~13计数断言迁移。**基线中性**（correct562/accuracy0.5128/overMap166/underMap298全不变，非刷分）。**N=3回归745/0+52/52+tsc0 + 独立探针7节×3全绿**。⑨面积/折守护不动；媒体级≠规范术语不得反推规范地位。详见 `zh-sense-approvals.md` ⑬-补记7 / `round132-zhushui-inflate/REPORT.md`。**余开放项**：字面注水肉义（attested 非⑩候选，不扩范围）；L2跨lemma候选富化（§14.7-6）。
2. **满量 gold ±3pp（n≈1058）**：✅ **round129 完成（Task #32，qwen4 子代理，零本地模型）**。4 子代理起草 1226 候选→机械复核 0 拒→4 子代理**跨代理盲验证**（不见目标义项）保留 blind==intended 1208→裁剪补句 752→**n=1096**（今|if=4 诚实缺口）。micro **0.5128**（562/1096）/macro 0.5141/overMap166/underMap298。**朴素 CI 半宽≈±3.0pp（Wilson±2.95pp≤3pp，n>1068）达标**；**义项 cluster CI（权威）半宽±6.55pp 未达**（ρ≈0.6202/Deff4.709/有效 n≈233，确定性基线正确性由义项决定，补句不能压到±3pp）。**义项级真±3pp 需 ~1058 独立义项（现 157）= 开放项**（大规模策展）。accuracy 0.5378→0.5128 系扩容暴露基线单字多义漏配（公理②，匹配器零改动非回退非刷分）。semanticApproval=false/requiresHumanReview=true；同模型家族自偏好残留+flagged 语义张力（藏/干/面/真+文言义项）待抽检。holdout c88d1aef/116 冻结不变；回归 745/0+52/52+tsc0。详见 `round129-fullgold/REPORT.md` + `DECISION.md`（决策⑮）。**余开放项**：义项级真±3pp（~1058 义项）；大规模策展提升映射准确率/覆盖（中文可用主路径）。
3. **path(a) 建筑面积专用义**：✅ **已立独立概念 3044（round128，Task #33）**。主人指令③「单独专有词应有单独严谨概念」+  standing「9项决策全部自行判断」授权下，采 (b) 等效路径自行裁定：以 GB/T 50353-2013 2.0.1 中文定义立项，经 xiongan.gov.cn 官方规程（明引该标准）+edu.cn+商业来源一字不差互证（**openstd 原件未直接抓取，诚实留痕**）。lemma_en=拼音键 jianzhu_mianji 非英文对照。详见 §14.4d / round128 CASCADE.md。**余开放项**：全量 lemma_en 架构迁移（validateLexicon 强制+冻结守护+matcher+owl xml:lang=en，§五 待审旧实现，大型逐项迁移）。
4. **其他 26 语言恢复**：公理⑤暂停，需主人明确恢复指令 + 各语言独立映射（禁枢轴/禁强合并/不强行统一义项或共享 ID）。
5. **开 1001 vs 打开 1046 概念边界**：✅ **T38（round134）取证裁定关闭（主人授权自行决定）**。学术证「打开是开原型义」+候选库已策展 开/open→1046+开1001 零引用孤儿 → **裁定统一 open 于打开1046，demote 开1001**（循干/trunk1142先例）。基线改善 correct 562→567/accuracy 0.5128→0.5173（boil×7 正确拒答，移除错误默认1001，非刷分）；holdout 签名不变（开/open 不在 holdout）；e2e 测试 N 迁移（off 开 uncovered/det 开→1046）；N=3 745/0+52/52+探针6节×3。详见 `round134-kai-boundary/REPORT.md`。
6. **T28 候选富化扩张（L2 跨 lemma 30 候选）**：需逐义 zdic 取证 + 语义判断 + 重连锁（gold/holdout 签名，D6 冻结禁改需定向 fix-holdout 或主人授权重冻结）。(a) **维持有界收尾（当前）**；(b) 主人授权逐批取证扩张。
7. **T29/T29b 多字读音余 864 词（许可决策）**：已补 1639（T29 1446 + T29b 193），余 863 kTGHZ2013 多读词 + 1 数字。
   - **CC-BY-SA share-alike 主人级法律决策**：导入 CC-CEDICT 词级读音会使项目数据层须采用 CC-BY-SA（copyleft，衍生须同许可，不可逆）。(a) 主人批准数据 CC-BY-SA + 署名→导入覆盖 863 多音词；**(b) 逐词按义取音（kTGHZ2013/kXHC1983 + 现汉7版核对，无许可负担但工作量大）← 主人已选 b（2026-11-17），Task #34 ✅ 已完成（round131）**；(c) 维持 864 unverified 待审（旧态）。**round131 管线**：prep-batches 提取 863 多读词逐字 kTGHZ2013/kXHC1983 读音+义项锚点→5 均衡批（173/172/172/173/173）→5 qwen4 子代理按义取音策展→主线机械校验（音节∈kTGHZ2013/长度=字数/不覆盖，863/863 clean）→**全量独立盲验证一致率 99.54%（859/863）**→4 分歧主线权威裁定（拖把 bǎ 修正/抹刀 mǒ/播种 zhòng/眩晕 yùn 维持）→主线串行合并 pinyin 三字段→withPinyin 断言 2180→**3043**→回归 **745/0+SELFTEST OK+TYP288+tsc0+standalone52/52**+独立探针 8 节全绿。semanticApproval=false（代批可用口径）。详见 `round131-pinyin-bysense/REPORT.md`+`adjudication-blind.json`。**余 1 数字词 id3037 豁免**；读音层 3043/3044（99.97%）。
   - **抹/嚼单字多音**：✅ 已 T30（第125轮）按义取音 curated（mǒ/jiáo），单字层 535/535 全覆盖。**余 1 数字词 id3037「144个」**：豁免（含 ASCII 数字，读音合成不适用）。余 864 分类扫描（`round125/scan-result.json`）确证机械安全子集=0（T29b 判据已穷尽）、863 须按义取音、1 数字、缺字0。

### 14.8 恢复步骤刷新（取代 §13.7）

1. 读本文件 **§14**（当前权威）→ `docs/AUTO-CONTINUE-PLAN.md` → `control.json`（**paused:true，未经主人明确许可不得恢复自动续做**）。
2. 跑回归：`npm test`（=run-all && run-standalone）期望 **745/745 + SELFTEST OK + TYP 288 导出 + tsc --strict + standalone 52/52**（round127 字形读音门禁纳入）；端到端门禁 `node tests/zh-pipeline-e2e.mjs`（零网络，A–N + M2）；T29 独立探针 `node tmp/research-20261117/round123-t29-pinyin/probe-accept.mjs`（6/6）；round128 验收探针 `node tmp/research-20261117/round128-jianzhu-mianji/accept-probe.mjs`（holdout 签名+建筑面积端到端）；真实模型 smoke `node scripts/qa/pipeline-smoke.mjs`（需 Ollama，12/12 valid）。
3. 中文入口：`node src/cli.js map "<文本>" --model auto|deterministic|off [--svg out.svg]`；`node src/cli.js concept <id>`（多字词读音已显示，如 concept 1→读音:cún,zài）。
4. 续做从 §14.7 资源/决策项取（需主人资源/授权/许可决策）或长期滚动（候选库富化/多字读音/全词库审定）；按改动纪律（备份→改动→全套回归→独立复核→RECEIPT/HANDOVER 记账）。**动 roots/data/gold/holdout 前先列连锁清单**；holdout 内容校正用定向 fix-holdout，**禁跑 gold-holdout CLI 重冻结**。
5. 模型策略：主模型 xiaomi-mimo/mimo-v2.6-pro，子代理 3× 2-D/deepseek-v4.1-flash；模型在线评测/端到端填空本地 qwen3:8b 零出境。

写入：大龙虾｜2026-11-17（GMT+8）｜依据：Pondsi"直到中文部分全部完成可以使用没有问题才算完成/确保验收无问题才停/先规划再逐个完成/不确定任务跳过并批量报告"指令｜本节为第121–123轮当前权威状态。
