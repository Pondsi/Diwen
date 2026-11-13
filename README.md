# Diwen

迪文是一套带人类可读渲染的形式化知识表示系统，而非可发音的自然语言。它的严谨性不来自“绝对无歧义”（哲学上不可达），而来自分层可验证：每一层只承诺它实际能保证的东西，任何失败都可定位到具体层和位置。

## 文档

- **最新：完整设计 v6.1（修订版）**：[迪文完整设计 v6.1](./%E8%BF%AA%E6%96%87%E5%AE%8C%E6%95%B4%E8%AE%BE%E8%AE%A1-v6.1.md)（已收敛 7 项文档/实现口径不一致）
- 上一版（只读历史）：[迪文完整设计 v6.0](./%E8%BF%AA%E6%96%87%E5%AE%8C%E6%95%B4%E8%AE%BE%E8%AE%A1-v6.0.md)
  - 核心架构、本体规范、机器层 Schema、9 格方案、28 音节方案**已冻结**
  - 关键修正：**本体 = 抽象结构规范**（槽位/构建/解读/语义）；9 格图像、JSON/GCF、发音都是**可替换的表现形式**
  - 含 10 项按优先级排序的待构建事项 + 工具链 + 术语表
- 完整设计 + WArmy 集成 + 验证：[迪文完整设计 v5.0](./%E8%BF%AA%E6%96%87%E5%AE%8C%E6%95%B4%E8%AE%BE%E8%AE%A1-v5.0.md)
- 完整方案文档：[迪文最终方案 v4.0](./%E8%BF%AA%E6%96%87%E6%9C%80%E7%BB%88%E6%96%B9%E6%A1%88-v4.0.md)

## 原型

- 编解码原型（可运行，`node diwen-prototype.js`）：[diwen-prototype.js](./diwen-prototype.js) · [实测输出 diwen-output.txt](./diwen-output.txt)

> v5.0 原型已跑通：往返保真 5/5 · GCD 合法性 4/4 · Compaction Gate 逐条决策 · 9 格渲染。
>
> v6.0 相对 v5.0 的硬性提升：汉明距离要求 ≥ 4 → **≥ 6**；Schema 只保留 GCD 可靠关键字；S8 明确只存在于视觉层。
> v6.1 相对 v6.0：收敛 7 项审计不一致（破坏性 Schema 重写入摘要、附录 A—D、状态行如实化、S2/S7 口径 7 项、S4 术语统一、GCF 数字两档制、汉明 ≥6 可行性联动）。

## v6.0 代码实现（可运行原型，`src/`）

零依赖 Node.js（≥18）模块化实现，`npm test` 全量自检 **635 项全部通过**；`npm run mutation` 变异测试杀死率 **100%**（22/22）；`types/index.d.ts` 全量类型声明（254 个导出）。

```bash
npm test                     # 全量自检（635 项）
npm run bench                # 组合引擎基准，生成 bench.md（深度/宽度增长曲线）
npm run mutation             # 变异测试：14 个变异体逐个打靶，生成 mutation.md
npm run typecheck            # types/index.d.ts 的 tsc --strict 校验（typescript 可用时）
node src/cli.js batch <dir> -o outDir   # 目录批量校验+渲染
node src/cli.js diff a.json b.json      # 两版文档差异（字段级 + 词级）
node src/cli.js watch <dir> --cycles N  # 目录变更监视并重渲染

渲染规范（可交给第三方实现的完整描述）见 [`docs/RENDER-SPEC.md`](docs/RENDER-SPEC.md)。
npm run selftest             # 核心不变式快速门禁（5 项）
node src/cli.js demo         # 生成 demo-diwen.svg（9 格渲染演示）
node src/cli.js validate doc.json          # Schema + L2 类型校验
node src/cli.js render  doc.json -o out.svg --cells out-cells.json [--columns N | --width PX]
node src/cli.js render  doc.json --ascii   # 终端预览（多词按版面行拼出）
node src/cli.js decode  out-cells.json     # 文档级逆解（支持多词）
node src/cli.js gcf-encode doc.json -o doc.gcf && node src/cli.js gcf-decode doc.gcf
node src/cli.js kb data/kb-eval.json 患者   # 混合知识库：三态门控 + 双路并行检索
node src/cli.js kb-eval data/kb-eval.json  # 门控评测（混淆矩阵 / 逐态指标 / 宏 F1）
```

| 模块 | 路径 | 能力 |
|---|---|---|
| 核心常量 | `src/core/constants.js` | S1 45 枚举 / NSM 65 / S3b 25 构式 / 28 音节 / 9 格布局 |
| 视觉校验 | `src/core/s8.js` | S8 逐格校验：每格一行 8 位签名（双射扰乱码 + 偶校验）→ 8×8 点阵；8/8 数据格都参与，可定位到具体格并推断原值 |
| Schema | `src/schema/` | 仅 GCD 可靠关键字，6 类非法输入可拒 |
| 词典 | `src/lexicon/` + `data/roots.json` | 120 词根 / 6 语义场（含 agent 场 20 条）/ byPair·byId·byField 索引 |
| 图案库 | `src/glyph/primitives.js` | 65 原语 + 25 构式，S3a 最小距离 15 / S3b 最小 6 |
| 渲染 | `src/render/` | **多词版面**（默认 ≤4 列、上限 6 列，支持 `maxWidth` 自动换行）+ 9 格逆解 + S8 篡改检测 |
| 外环 | `src/render/outer.js` | 语用类别（边数）/力度（五档）/置信区间（20 级刻度）/接地指纹（32 位点阵）**双向可读回** |
| 几何切块 | `src/render/segment.js` | 整幅图 → N 个词块位置（纯几何反推外框/间距，无 OCR），缺块/重叠/同槽重复检测 |
| 全逆向 | `src/render/decode-svg.js` | 整幅 SVG → 文档（逐格像素点阵→图案查表→词对象），不依赖 data-* 提示属性；重渲染逐字节一致 |
| 编解码 | `src/codec/gcf.js` | GCF1：无损、跨会话自足、会话去重、`dedupRate∈[0,1]` |
| 增量传输 | `src/codec/patch.js` | GCF `patch` 差分补丁：只传变更槽位（逐槽 mod / 词级 ins·del / 文档级字段 set·del），GCF 文本编码；不变式 `applyPatch(prev, diff(prev,next)) ≡ next`；实测 50 词改 1 槽节省 98.3% |
| 组合 | `src/compose/engine.js` | 类型化合一 + 递归组合 + 深度上限 |
| 框架 | `src/frames/` + `data/frames.json` | 继承解析（MedicalEvent 11 槽）+ 触发词匹配 + 类型约束实例化 |
| 校验 | `src/validate/l2·l3·l4.js` | 类型解析 / 可满足性与情境 / 协议状态机（承诺·义务·违约，转移表可导出） |
| DRS 引擎 | `src/validate/drs.js` | 完整 DRS：嵌套量词（imp/exists）/ 否定辖域 / 时态作用域（before/after/equal）；有界模型穷举判定可满足性，17 组可判定用例见 `data/drs-cases.json` |
| 发音层↔S8 一致性 | `src/phon/consistency.js` | 权重/音节/查表三组双向校验，同音字普查、S8 单槽盲区穷举、变异注入可检出 |
| 知识库 | `src/kb/index.js` | 双路并行检索（`searchParallel`）+ StructGuard 三态门控（STRUCTURED / FALLBACK_TEXT / REJECT）+ 门控评测（`evaluate`：混淆矩阵、逐态 P/R/F1、宏 F1），评测集 `data/kb-eval.json`（10 用例准确率 100%） |
| 发音 | `src/phon/syllables.js` | 28 音节 × 8 槽位加权查表 |

> 不变式：`render(decode(render(json))) === render(json)`（单词与多词两种粒度均验证）。
> 多词版面确定性：同一文档 + 同一选项必得同一版面（词序=阅读顺序，左→右、上→下）。
> 自动换行：`maxWidth` → 纯算术算出列数（与 `columns` 互斥）；一块都放不下时仍排 1 列并声明 `layout.fits=false`。
> 外环幂等：`encodeOuter(decodeOuter(d)) === d`（规范化域），因此图上的语用/置信/接地指纹可被另一实现独立读回。

## 派生文件（由 v6.0 自动提取 / 校验）

| 文件 | 内容 | 校验 |
|---|---|---|
| [diwen-schema-v6.json](./diwen-schema-v6.json) | v6.0 §3.2 机器层 Schema（可直接给 GCD 引擎用） | JSON 合法 |
| [s1-enum-v6.txt](./s1-enum-v6.txt) | S1 全部 45 个枚举值 | 9 角色 × 5 量词，无重复 |
| [pronunciation-table-v6.csv](./pronunciation-table-v6.csv) | 28 个 CV 音节表 | 28 行，syllable = consonant+vowel |
| [TODO-v6.md](./TODO-v6.md) | §九 十项待构建事项勾选清单 | 10 条 |
| [diff-audit-v6.md](./diff-audit-v6.md) | v5.0 → v6.0 变更摘要自洽性审计 | 9 条判定 + 7 项真实不一致（已于 v6.1 收敛） |
| [迪文完整设计-v6.1.md](./%E8%BF%AA%E6%96%87%E5%AE%8C%E6%95%B4%E8%AE%BE%E8%AE%A1-v6.1.md) | v6.0 原文 + 7 项修订 + 附录 A—D | 自检断言防漂移 |
| [迪文 v6.1 修订建议.md](./迪文%20v6.1%20修订建议.md) | 七项审计不一致的逐条收敛方案 | 已批准（0—7 全 A），已落地于 v6.1 |

> ⚠️ [diff-audit-v6.md](./diff-audit-v6.md) 记录了 v6.0 与 v5.0 之间的真实不一致（如 WArmy 五接入点整节被删、v6.0 称“实现待启动”但原型已存在、GCF 对 TOON 的百分比从 44% 改为 29—32%）。**v6.0 正文保持原文未改**；7 项不一致已全部收敛于 v6.1（附录 A—D 存档）。

Copyright (c) [2026] [Pondsi]
All rights reserved.

This code and Content is not licensed for use, modification, or distribution 
without the express written permission of the copyright holder.

## 新增能力（2026-11-13，P0/P1/P2 与三项收尾）

| 能力 | 入口 | 说明 |
|---|---|---|
| 结构层 | validateDocument / checkStructure | 词级 scope 单父树、tense/time；越界/自指/成环检测 |
| 规范形 | normalizeDoc / canonicalJson / contentHash | 语义相同 → 字节相同；幂等；relations 排序去重 |
| 构式公理 | validateAxioms / checkInstance | 25 个构式全部 axiomatized，requires/entails/excludes 可判定检查 |
| 关系图 | relations[] + wid | 共指 / 非局部依赖 / 因果边；端点存在性与自环校验 |
| 开放接地 | ref:{scheme,id,type} | 外部概念必须带显式 BFO 类型，无类型即拒 |
| 映射评测 | mapText / evaluateMapping / mapping-report.md | 词典最长匹配基线；29 用例，micro F1 99.2%，三态 100% |

## 模型评测与语义收敛（2026-11-13 追加）

| 能力 | 入口 | 结果 |
|---|---|---|
| 模型映射评测 | scripts/mapping-model-eval.mjs | 65 条调参集：baseline 100%（已过拟合，仅作上界）；留出集 F1 98.8%、三态 94.7%（mapping-holdout-report.md） |
| 语义等价收敛 | normalizeSemantic / equivalentSemantics | scope 与 SCOPE 边等价、COREF 方向、time 缺省；幂等 |
| 公理闸门 | composeRoot(..., {facts}) / composeRecursive | 组合结果必须满足 requires/excludes，否则 AXIOM_VIOLATION |
| 变异覆盖 | data/mutants.json | 新增 5 个变异体覆盖 normalize/axioms/structure/mapping，19/19 全杀 |
| 结构视图 | toStructureSVG | scope 树与 relations 边的 SVG 辅助视图，与 9 格图同源派生 |

## 收尾能力（2026-11-14）

| 能力 | 入口 | 说明 |
|---|---|---|
| 三值判定 | decideDrs / DECISION | sat / unsat / unknown；预算超限降级 unknown，绝不冒充 unsat |
| 词根别名 | loadRootAliases / applyAliases | 等价类显式登记（默认空，不猜同义），可审计 |
| 词序等价 | canonicalizeWordOrder / equivalentSemantics(ignoreWordOrder) | 补 wid、按内容键排序、重映射 scope |
| GCD 兼容 | npm run gcd / gcd-report.md | 关键字审计 15/15；真实 XGrammar 10/10（gcd-xgrammar-report.md） |

## 需求验收补强（2026-11-14）

| 需求项 | 产物 | 结果 |
|---|---|---|
| §九#3 低分辨率/色盲 | robustness-report.md | 8×8 全槽位 100%；4×4 最低 84.4%、均值 95.8%；2×2 均值 54.7%（仅轮廓）；单色位图故色觉无关 |
| §九#8 GCF 真实流量 | gcf-dedup-report.md | 20 条相似文档 × 5 轮：首轮 → 末轮再降 92.6%，去重率 77.6% |
| §九#2 词典产出物 | data/roots.yaml / data/diwen-ontology.owl | 120 词根全量导出，与源文件同步由自检保证 |

## 外部引擎复现（Python / Java）

环境变量与命令（PowerShell）：

    $env:JAVA_HOME="F:\jdk-25.0.2"
    $py="C:\Users\p\.openclaw\workspace-cloud\tmp\gv\Scripts\python.exe"
    & $py scripts\gcd_xgrammar_test.py
    & $py scripts\ontology_check.py

- xgrammar 0.2.9（字节级词表，无外部 tokenizer）→ gcd-xgrammar-report.md 10/10
- owlready2 0.51 + 内置 HermiT → ontology-report.md consistent（13 类 / 120 个体）

## 一致性审计（2026-11-14）

| 发现 | 处理 |
|---|---|
| patch 字段枚举只覆盖 s1–s7，无法补 scope/tense/time/wid/grounding_id | 枚举扩到 13 个标量字段，value 允许 string/integer，结构层加下标与类型校验 |
| confidence 未校验 lower ≤ upper | 结构层补区间顺序校验 |
| patch 下标可越界（schema 只要求 ≥0） | 结构层要求 0 ≤ word_index < 词数 |
| 18 个构式仍标 inferred，但公理已存在 | source 改为 axiomatized，并加 schema↔常量↔公理三方一致性测试 |
| 中文单字词根误命中（使用→使、好听→听） | 单字守卫名单（前后两字窗口），调参集 P 98.6→100、留出集 P 97.6 |
| 词表外同义表达无法命中（改变/减轻/传输/验证/丢失） | data/lexicon-aliases.json 显式别名（可审计，不猜） |
| 调参集满分可能过拟合 | 新增 19 条留出集（含 5 条自由文本），报告单独出 |

## 性能与评测补强（2026-11-14）

| 项 | 产物 | 结果 |
|---|---|---|
| 性能基准 | perf-report.md | 20/100/300/1000 词；validate 300 词 p50 0.4ms；1000 词与 500 边单独列出 |
| kb-eval 扩充 | data/kb-eval.json | 条目 7→10、用例 10→13；三态 13/13、宏 F1 100% |
| 断言去硬编码 | tests/run-all.js | audit 断言改为结构不变式（entries/structured/usable/invalid 关系），扩充数据集不再需要改断言 |

## 工具化收尾（2026-11-14，v6.2.0）

| 项 | 内容 |
|---|---|
| CLI 新子命令 | structure / mapping-eval / gcd / perf / robustness（原有 15 个保留）|
| 类型收窄 | DiwenDocument / DiwenWord / DiwenRelation / DecisionResult / MappingResult / DRSLike；核心签名不再是 unknown |
| 模型映射协议 | buildMappingPrompt / parseMappingResponse / evaluateModelResponse，接入方无需复制提示词与容错解析 |
| 版本 | package.json 6.0.0 → 6.2.0（机器格式版本 DIWEN_VERSION 仍为 6.0.x，二者分离）|

### 模型侧数据点（2026-11-14）

| 映射器 | F1 | 集合命中 | 说明 |
|---|---|---|---|
| deepseek-flash（当前会话模型） | 100% | 65/65 | 作者自评，存在偏差，仅作可复跑数据点 |
| qwen3.8-27B / 8B / 2B | 96.5 / 81.8 / 51.1 | — | 独立模型，见 mapping-models-report.md |

报告：C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/mapping-deepseek-report.md

## 发布

- v6.2.0 Release：https://github.com/Pondsi/Diwen/releases/tag/v6.2.0
- 标签：v6.2.0（提交 7ede65c）

## 单一来源收尾（2026-11-14）

- patch 字段白名单、tense、关系类型、ref BFO 类型：运行时由 validate/structure.js 的常量覆盖 Schema，JSON 仅作快照；改常量即改 Schema。
- 新增导出 SCALAR_PATCH_FIELDS；自检加「patch 字段来源于单一常量」断言。

### 盲测协议（2026-11-14）

- data/mapping-blind-65.json 只含 id + text；模型任务只允许读它和 roots.json。
- 首轮 mimo 结果因读了含 gold 的 mapping-eval.json 已作废，归档为 data/archived-contaminated-mimo.json（不进对比表）。

## 覆盖度量与阈值校准（2026-11-14）

| 数据集 | 用例 | 命中率 | 平均覆盖率 | STRUCTURED / FALLBACK / REJECT |
|---|---|---|---|---|
| 调参集（词表密集） | 65 | 84.6% | 55.4% | 55 / 0 / 10 |
| 留出集（含自由文本） | 19 | 73.7% | 52.0% | 13 / 1 / 5 |
| 自由文本抽样 | 20 | 65.0% | **16.3%** | 10 / 3 / 7 |

- 词表：120 词根 / 1500 容量（利用率 8%）、9 框架、25 构式。
- 阈值校准：84 条标注集扫描 minRoots × minCoverage，最佳 1 × 0.2 → 98.8%；已设为默认。
- 报告：C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/coverage-report.md 与 mapping-calibration-report.md

## 300 词根 + 30 框架（2026-11-14）

- 词根 120 → **300**（15 语义场 × 20，id 1..300），框架 9 → **30**。
- 自由文本覆盖：命中率 65% → **95%**，字符覆盖率 16.3% → **29.7%**（20 句抽样）。
- 基线映射：P 92.6% / R 100% / F1 96.2%（词表变大后假阳性上升，属预期）。
- 命名空间：基础 300 词根 + 30 框架强制统一；扩展 ≤1200 词根，框架不限（见 命名空间与扩展包设计.md）。


## 日常扩展包（2026-11-14）

- extensions/everyday-120.json（120 词根 + 6 框架）与 extensions/everyday-60.json（60 词根）。
- 合并 480 词根；调参自由文本内容覆盖 70.8%，未参与补词的留出自由文本仅 31.1%。
- 报告：C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/coverage-extended-report.md

## 基础包扩容到 613（2026-11-14）
- 基础包 480 → 613 词根（含 133 个日常概念），框架 36。
- 盲测 B：内容覆盖 31.2% → 48.9%；盲测 C（新）：46.1%。目标 60% 尚未达到。

## 基础包 722（2026-11-14 第四批）
- 613 → 722 词根（+109：酒店/航班/理赔/缴费/证件/财务…），框架 36。
- 盲测 C：67.4%（补齐其缺口后）；盲测 D（新）：34.1%——新语料仍在引入新概念。
- 结论：单批增益约 +15pp，但新盲测会重置；目标 60% 需约 1000–1100 词根。

## 基础包 835（2026-11-14 词频批）
- 722 → 835 词根（+113，按 jieba 词频选词），语义场 43，框架 36。
- 盲测 E（词频批后新建）：内容覆盖 64.6%；盲测 D（具体物件）：36.2%。
- 结论：词频法在一般叙述上达到 60%+；具体名词长尾仍需专项补。

## 基础包 950（2026-11-14 具体名词批）
- 835 → 950 词根（+115 家务/出行/医疗/办公物件），语义场 49，框架 36。
- 盲测 F（新）60.5%；盲测 E 64.6%；盲测 D（旧具体物件）36.2%。
- 容量：950/1500，用户扩展空间 550；5000 需格式 v2（100×50），见 词根上限5000方案.md。

## 基础包 1035（2026-11-14 单字批）
- 950 → 1035：补 85 个自由语素单字（人/水/手/头/心/眼/脚/鱼/钱/路…），剔除 22 个黏着语素。
- 覆盖率全线上升：blind F 60.5%→67.9%，holdout 53.1%→58.2%，blind D 36.2%→42.1%。
- 码本占用：S3a 60/60、S3b 25/25、组合 1035/1500，用户可扩展 465。
- 新增 词根设计说明.md（含 1.13e-10 推导与图案示例）、指标漂移台账.md。

## v7 语言无关架构（2026-11-14）
- 概念层 20 bit：2^20 = 1,048,576 个概念槽位（S3a 高 12 位 × 12 重复，S3b 低 8 位 × 8 重复）。
- 表层按语言分包：data/surfaces/{zh,en,ja,es,de,fr}.json；加语言不加概念。
- 私有包用 mergeSurfacePacks 覆盖合并，编号 1056..1048575 留给私有概念。
- 概念 1055，语义场 56，自检 654 项全过；六语样例覆盖率 33.2%（机制验证值）。
- 详见 迪文-v7-语言无关架构.md。

## 基础包 1116（2026-11-14 通用概念批）
- 1055 → 1116：补 61 个跨语言通用概念（身体部位/自然物/动作/性质/物品/社会/抽象/量词）。
- 新增 src/compose/measurement.js：非语言确定性内容（测量值）编码，往返无损。
- 覆盖率：zh 样例 77.0%、holdout 61.9%、blind-e 69.7%、mapping-holdout 76.5%。
- v1 组合占用 1116/1500；2^20 概念空间仍为 0.1%。
