# 迪文噪声自然语输入处理方案（round186 设计，task #98）

> **问题**：人类书写自然语非总是规范——错别字、字词颠倒、词语/成语误用、逻辑错误/自身矛盾。迪文如何处理？本方案联网核实论文+开源项目后设计。
> **口径**：semanticApproval=false（设计方案非语义批准）；许可纪律 Apache-2.0/MIT 优先，CC-BY-NC/无许可仅评测引用。
> **核心原则**：**correct-as-hypothesis, never overwrite**（纠正作为假设，绝不覆盖原文）——契合公理④（无概念→verbatim 如实保留原文）与公理①（迪文→NL 唯一确定渲染不被污染）。

## 1. 迪文现行处理与缺口

迪文 NL→迪文走公理②模型 WSD（候选义项表选义），机械 mapText 列候选+保底；公理④无对应概念→verbatim 兜底。

**现行对噪声的行为**：
- 错别字（「按步就班」）：matchSpans 按 lemma_zh 匹配，「按步就班」不在词库→uncovered/verbatim（诚实但**未恢复 intended 义**）。
- 字词颠倒（「互相合作」vs「合作互相」）：颠倒形式不匹配→verbatim。
- 成语误用（「他首当其冲地夺冠」）：「首当其冲」匹配到概念（ bear-brunt 义），但**语境误用未被检出**→错误映射静默通过。
- 逻辑矛盾（「他是唯一的单身已婚人士」）：各词独立映射，**跨概念矛盾未被检出**。

**缺口**：① 噪声未恢复 intended 义（错别字/颠倒）；② 误用/矛盾未诚实标记（静默错映）。

## 2. 研究方法（已联网核实）

### 2.1 错别字 CSC（Chinese Spelling Correction）
| 项目 | 许可 | 核心方法 | 适配 |
|---|---|---|---|
| **pycorrector** (shibing624, 6.5k★) | Apache-2.0 | Kenlm+混淆集规则(CPU快)/MacBERT-CSC/ERNIE-CSC/T5/Qwen2.5-CTC；含成语/专名纠正器；**返回纠正文本+编辑详情(pos,wrong→right)，原文不变** | **首选**：直接 fit「按步就班→按部就班」，保原文契公理④ |
| MacBERT4CSC (shibing624/macbert4csc-base-chinese) | Apache-2.0 | MacBERT+检测层，逐字 MLM softmax **置信度**；SIGHAN15 F1≈0.83 | 置信度门控 |
| PLOME (liushulinle) | Apache-2.0 | 拼音/字形混淆 masking 预训练+GRU 音视编码 | 域内噪声微调最佳 |
| ReaLiSe (DaDaMrX) | MIT | 语义+ phonetic+glyph 多模态融合+选择门 | 多模态混淆 |
| 论文（仅引用不 vendor）：SpellGCN(ACL2020 音视混淆 GCN)/Soft-Masked BERT(ACL2020 检测→软掩→纠正)/MDCSpell(ACL2022 多任务)/CSC survey(arXiv 2502.11508) | 无许可 | 混淆图/两阶段/多任务 | 思想借鉴 |

### 2.2 字词颠倒/语法 GEC（Grammatical Error Correction）
| 项目 | 许可 | 核心方法 | 适配 |
|---|---|---|---|
| **MuCGEC** (HillZhang1999, NAACL2022) | Apache-2.0 | 7063句×3参考；中文 seq2edit 含**调序(reordering)标签**处理字词颠倒；ChERRANT 评分器提取类型化编辑 span→原文可恢复 | **首选**：颠倒/语序，保对齐 |
| SynGEC (HillZhang1999) | MIT | 句法注入 GEC，MuCGEC F0.5 46.5 | 句法错误 |
| GECToR (grammarly) | Apache-2.0 | seq2edit 但**英文-only** | 用 MuCGEC 中文 port |

### 2.3 词语/成语误用检测
| 项目 | 许可 | 核心 | 适配 |
|---|---|---|---|
| **Chengyu-Bench** (arXiv 2506.18105, sofyc/ChengyuBench) | 无许可（仅评测） | 2937 人工核例/1765 成语；**Appropriateness 任务=语境成语误用检测**（LLM 仅~85%） | **现成评测集** |
| **何亮等《基于释义知识浮动注入的汉语成语误用诊断》** 软件学报2025,36(11):5213 | 论文 | 注入成语**释义**+可学权重；**误用无词汇/语法错误故 CGEC 抓不到**；释义注入+12.4–13.9% | **直接学术验证迪文「定义-上下文不匹配」路径** |
| ChID (chujiezheng) | Apache-2.0 | 581k 篇章完形；候选义评分 parallels WSD | 候选评分借鉴 |
| pycorrector/MuCGEC | Apache-2.0 | 仅拼写/语法，**静默纠正** | 误用抓不到，须语义门 |

### 2.4 逻辑矛盾/自身矛盾 NLI
| 项目 | 许可 | 核心 | 适配 |
|---|---|---|---|
| **Erlangshen-Roberta-110M/330M-NLI** (IDEA-CCNL) | Apache-2.0 | 4 中文 NLI 集(1014787样本)微调；OCNLI dev 78.6/79.8(1.3B 84.2)；前提[SEP]假设→3类 | **首选中文 NLI，商用安全** |
| OCNLI (CLUEbenchmark) | CC BY-NC 2.0（仅评测） | 50k 原创中文 NLI，5 标注者 | 评测（非商用训练） |
| CMNLI/XNLI | CC BY-NC（机翻） | 翻译伪影冲突语言独立规则 | 优选 OCNLI |
| **SummaC** (tingofurro, TACL2021) | Apache-2.0 | 句对 NLI 矩阵→max-pool 不一致分；换 Erlangshen  backbone 即中文 | **篇章内矛盾** |
| **ContraDoc** (NAACL2024, ddhruvkr) | Apache-2.0 | 首个长文档自矛盾人工标注集；句对 NLI 基线 | 自矛盾方法迁移 |
| cross-encoder/nli-deberta | Apache-2.0 | SNLI+MultiNLI，英文-only | 中文不适（无枢轴） |

## 3. 设计方案：四层噪声处理管线（保原文诚实）

```
原文 ──► [L1 噪声检测+纠正假设] ──► [L2 WSD 原文+纠正变体] ──► [L3 误用门] ──► [L4 矛盾门] ──► 迪文文档+flags
              CSC/GEC 假设              概念命中裁决            NLI 定义-上下文      符号BFO/NSM+句对NLI
              置信度门控                仅命中改善才采纳         矛盾→MISUSE flag     冲突→CONTRADICTION flag
              原文永远保留              公理②模型选义           公理④verbatim原文    公理①渲染不污染
```

### L1 噪声检测+纠正假设（错别字/字词颠倒）
- pycorrector Kenlm+混淆集（音似/形似）廉价生成编辑假设；MacBERT4CSC 逐字 softmax 评分。
- 字词颠倒：邻接交换假设由 LM 困惑度评分，或 MuCGEC seq2edit 调序标签。
- **置信度门控**：检测 flag + 逐字 softmax 阈值 + 混淆集成员三重；低置信→保留原 span。
- **产出**：`{original, edits:[{pos, src, dst, prob, model}], correctedVariants[]}`——原文不变（公理④）。

### L2 WSD 原文+纠正变体（公理②）
- 原文与纠正变体**并行**送入 mapChinese 候选选义。
- **采纳纠正仅当它产生原文缺少的概念命中**（concept-hit improvement）；否则保留原文映射。
- 例：「按步就班」原文 uncovered；纠正「按部就班」命中概念→采纳纠正映射，但**verbatim 兜底仍emit原文**+编辑留痕。

### L3 误用门（词语/成语误用，JOS2025 验证）
- 对每个 WSD 选中义项，Erlangshen-NLI：**前提=上下文，假设=义项定义（迪文渲染）**。
- 矛盾/低蕴含→flag `MISUSE`，引用定义解释（如「首当其冲」义=首先受到冲击，语境「夺冠」矛盾）。
- 评测：Chengyu-Bench Appropriateness 任务。
- **符号预门**（零模型、可解释）：映射概念 BFO/NSM 约束 clash（如「首当其冲」bear-brunt Process vs「夺冠」achieve-positive Quality 冲突）。

### L4 矛盾门（逻辑错误/自身矛盾）
- **符号 clash**：映射概念间 BFO 类型不相交（Object vs Process 误配）、Quality degree 冲突（干↔湿同对象）、NSM 原语矛盾（EXIST vs NOT）。确定性、可解释。
- **句对 NLI**（SummaC 式）：映射子句两两 Erlangshen-NLI，max-pool 不一致分；高置信矛盾→flag `CONTRADICTION`。
- **仅标记不自动修复**（公理①渲染不被污染；公理④原文保留）。

### 横切：provenance + 诚实
- 输出 `{original, edits, mappings, flags:[{type:MISUSE/CONTRADICTION/LOW_CONF, span, explanation, citedDefinition}]}`。
- verbatim 兜底**永远 emit 原文**；纠正/标记为附加假设层，不覆盖。
- 许可：Apache-2.0/MIT 栈（pycorrector/MuCGEC/Erlangshen/SummaC/ContraDoc）；OCNLI/ChengyuBench 仅评测。

## 4. 举例（端到端）

| 输入 | L1 | L2 | L3 | L4 | 输出 |
|---|---|---|---|---|---|
| 「他按步就班地工作」 | 步→部(prob0.92) | 按部就班命中概念 | — | — | 映射按部就班+edit留痕；verbatim原文 |
| 「合作互相完成」 | 调序假设→互相合作 | 互相合作命中 | — | — | 映射+ reorder edit |
| 「他首当其冲地夺冠」 | 无拼写错 | 首当其冲→bear-brunt | **NLI矛盾→MISUSE**（义=首先受冲击≠夺冠） | — | flag MISUSE+引用定义；不静默错映 |
| 「他是唯一单身已婚者」 | 无 | 单身/已婚各自映射 | — | **符号clash+ NLI矛盾→CONTRADICTION** | flag CONTRADICTION；原文保留 |

## 5. 实施路线图（分阶段，按需立项）

- **P0 符号矛盾门**（零模型，最快）：BFO/NSM clash 检测器 + 测试。确定性可解释，先落地。
- **P1 CSC 纠正假设层**：pycorrector Kenlm+混淆集（CPU）+ 置信度门控 + provenance；correct-as-hypothesis 接入 mapChinese。SIGHAN15 评测。
- **P2 误用门**：Erlangshen-NLI（前提上下文/假设定义）+ Chengyu-Bench 评测；符号预门。
- **P3 GEC 调序**：MuCGEC seq2edit 调序假设 + ChERRANT 对齐。
- **P4 篇章矛盾门**：SummaC 句对 NLI + ContraDoc 方法。
- 每阶段独立测试门禁 + 零回归 + 许可留痕；模型权重本地化（Erlangshen Apache-2.0 可商用）。

## 6. 与迪文公理一致性

- **公理①**（迪文→NL 唯一）：渲染只用概念 lemma_zh+定义，噪声 flag 不污染渲染。
- **公理②**（NL→迪文不唯一模型 WSD）：纠正变体扩展候选，模型裁决；非机械强制。
- **公理④**（无概念→verbatim 诚实）：原文永远保留；纠正/标记为假设层；误用/矛盾诚实 flag 而非静默错映。
- **公理⑤**（语言独立）：中文原生模型（Erlangshen/pycorrector），无英文枢轴；OCNLI 原创中文优先于机翻 CMNLI。

## 7. 核实来源

CSC/GEC：[pycorrector](https://github.com/shibing624/pycorrector)·[MacBERT4CSC](https://huggingface.co/shibing624/macbert4csc-base-chinese)·[MuCGEC](https://github.com/HillZhang1999/MuCGEC)·[PLOME](https://github.com/liushulinle/PLOME)·[ReaLiSe](https://github.com/DaDaMrX/ReaLiSe)·[SynGEC](https://github.com/HillZhang1999/SynGEC)·[SpellGCN ACL2020](https://aclanthology.org/2020.acl-main.81/)·[Soft-Masked BERT ACL2020](https://aclanthology.org/2020.acl-main.82/)·[CSC survey](https://arxiv.org/abs/2502.11508)
误用/矛盾：[Chengyu-Bench](https://arxiv.org/abs/2506.18105)·[何亮等 JOS2025](https://jos.org.cn/jos/article/abstract/7373)·[Erlangshen-NLI](https://github.com/IDEA-CCNL/Fengshenbang-LM)·[OCNLI](https://github.com/CLUEbenchmark/OCNLI)·[SummaC](https://github.com/tingofurro/summac)·[ContraDoc](https://github.com/ddhruvkr/CONTRADOC)

> 两研究子代理联网核实（GitHub API/arXiv/ACL/JOS/ModelScope；HF 经镜像核许可）。本方案为设计文档，实施按需立项（P0 符号门可先落地）。semanticApproval=false。

## 8. 2025–2026 前沿优化（round186-续 两研究子代理核实）

> 基线（§2 pycorrector/MacBERT4CSC/MuCGEC/Erlangshen/SummaC）之上的最新进展。许可纪律同前：Apache/MIT 优先，无 LICENSE/CC-BY-SA/AGPL 排除或仅借鉴。

### 8.1 L1 纠正层优化（CSC/GEC）
| 项目 | 许可 | 年份 | 核心 advance | Diwen 用途 |
|---|---|---|---|---|
| **simple-csc / C2EC** (Jacob-Zhou) | Apache-2.0 | ACL2025/EMNLP2024 | **Training-free**：LLM 纯 LM+拼音/字形失真模型+Levenshtein 对齐；**支持增/删/替换三类字错误**（MacBERT4CSC 仅等长替换）；Qwen2.5-7/14B **base**；金山办公2024中文校对冠军（F0.5 领先亚军2.02）；逐字打分 | **首选替换件**：开放域+增删字；逐字分数直接做 L1 置信门控 |
| **MSLLM** (zhqiao-nlp) | ⚠️README Apache 但无 LICENSE 文件（引入前确认） | ACL2025 | BERT/ReLM 概率分布熵加权混入 LLM beam search，无需微调；rSIGHAN15 F1 75.2→79.6，**FPR 8.3→4.1（误纠减半）**；LEMON 七域+10.4 | **降误纠保原文最佳**：现有 MacBERT 检测器当小模型接入 |
| **EARM** (GoldenLinlin) | **MIT** | ACL2026 | 编辑感知奖励模型（句级+token级加权 BT）+GRPO；FCGEC/NaCGEC F0.5 61.29/63.08，best-of-16 重排 65.04/64.59（超前SOTA）；FastAPI 打分+best-of-N 重排 | **L1 置信门控/重排器现成件**：「何时信任纠错」裁决器，覆盖语序 GEC 编辑 |
| **ACI**（上交） | 无公开代码 | EMNLP2025 | LLM verifier 无标注迭代优化 BERT corrector，逼近人工标注 | L1 迪文语料**离线自进化闭环**（思路） |
| FgCSC / ScholarGEC / minimal-edit | 无许可/借鉴 | 2025 | top-k+细粒度置信重排抑制次优纠错；检测-纠错分离+自反思抑制过度纠错 | 与 L1 门控同构（仅借鉴思路） |

- **字词颠倒/语序**：无更新且宽松许可的专用重排器；实用路线＝**MuCGEC seq2edit + EARM 重排**。新基准 **MECGEC**（Sci. Data 2026，多参考+可解释）适合迪文验收。
- **纠错→WSD 下游**：2025–26 无直接证明「纠错助义项消歧」论文（**研究空白**）；MSLLM/C2EC 忠实度奖励支持 L2「原文+纠错双变体」，**建议自做 A/B 量化**。
- 基线升级：pycorrector 1.1.4（2025-07）已内置 Qwen2.5 纠错（廉价升级）；**CNMBERT AGPL-3.0 排除**。
- **L1 落地**：① 双候选 MacBERT4CSC（快/域内）+ simple-csc Qwen2.5-7B-base（开放域/增删字），GPU 允许按 MSLLM 融合打分；② EARM（MIT）/FgCSC 式置信门控，低置信→保留原文交 L2 双变体；③ **验收以 FPR（误纠率）为保原文首指标**（rSIGHAN15/LEMON/C2EC/FCGEC/NaCGEC）；④ ACI 思路无标注迭代小模型。

### 8.2 L3 误用门 + L4 矛盾门优化（NLI/神经符号）
| 项目 | 许可 | 年份 | 核心 advance | Diwen 用途 |
|---|---|---|---|---|
| **MiniCheck + LLM-AggreFact** (Liyan06) | Apache-2.0（Bespoke-7B 需商用许可） | EMNLP2024 Findings | **C2D/D2C 合成数据**配方（语言无关）：GPT-4 级接地检查 400× 低成本；`MiniCheck(doc,sentence)→[0,1]`；AggreFact 11 数据集（SummaC 后继基准） | **L3+L4 最佳**：用迪文每义定义生成**中文合成对**（前提=上下文/假设=义项定义）训练定义感知检查器替代 Erlangshen |
| **DocChecker** (Wenfei Fan 系) | PDF CC-BY 4.0，**代码未公开** | SIGMOD2027(online2026) | **知识增强属性图 + PTIME 顶点/边规则统一逻辑推理与 ML/NLP 信号**；0.935 F1，并行规则发现 | **L4 神经符号蓝图**：概念坐标=图节点，BFO/NSM clash=符号规则，NLI=ML 信号（采纳模式，Rock ML-in-logic-rules 系） |
| **RRC-DSCD** (MINE-USTC) | **MIT** | EMNLP2025 | SFT+RL **参考覆盖奖励**修复不完整 CoT 漏检矛盾句；ContraDoc acc 38.5→51.1%，consistency 59.6→76.2%（Llama3.1-8B） | **L4 长程召回**：治 SummaC 句对长程漏检；Qwen3+中文 ContraDoc 式数据重训 |
| **Qwen3 + GRPO-NLI** | Qwen3 Apache-2.0（code CC-BY-SA） | 2025 | GRPO CoT-NLI（无需 rationale 标签）→7/11 对抗集 SOTA；32B-AWQ 22GB | L3/L4 **推理 backbone**：Qwen3(0.6B–8B) 微调 OCNLI/CMNLI+迪文合成对 |
| **OWL + HermiT 神经符号** | CC-BY 4.0 | 2025 | OWL+HermiT 推理机一致性检查+ML 映射 NL→逻辑形式，带解释反馈 | **L4 硬门**：BFO 类型+NSM 原语序列化 OWL，义项定义→逻辑形式，推理机硬 clash+NLI 软分融合 |
| EXCGEC (THUKElab) | **无 LICENSE（核实前勿用）** | AAAI2025 | 中文原生 edit-wise 可解释 GEC，显式**词语误用**类别+metrics | L3 中文误用 gold 集+定义感知错误解释（taxonomy/eval） |
| GraphCheck | **无 LICENSE** | ACL2025 | KG 三元组→GNN soft-prompt→LLM 单调用多跳（+7.1%） | L4 替代 SummaC 句对（英文/医学，需中文重训） |

- **关键发现**：2025–26 无新**专用中文 NLI encoder** 超越 Erlangshen/StructBERT；前沿转向 (a) LLM 推理-NLI（Qwen3+GRPO）+ (b) 紧凑合成数据接地检查器（MiniCheck）。新矛盾工作多英文→经中文 backbone+迪文定义接地合成数据迁移。
- **L3/L4 融合推荐**：**MiniCheck 式中文定义接地 NLI（L3）** + **DocChecker/OWL-HermiT 符号 BFO/NSM 规则（L4 硬门）** + **RRC 参考覆盖 RL（L4 长程召回）**。Erlangshen/SummaC 保留兜底。优先 Apache/MIT（MiniCheck/RRC-DSCD/Qwen3/ContraDoc），排除无许可 EXCGEC/GraphCheck 与未公开 DocChecker 代码。

### 8.3 优化后实施路线图（修订）
- **P0 符号矛盾门**（零模型，最快落地）：BFO/NSM clash 检测器（OWL-HermiT 模式简化版）+测试。
- **P1 CSC 纠正假设层**：双候选 MacBERT4CSC + simple-csc Qwen2.5-7B-base；EARM（MIT）置信门控；**FPR 首指标**保原文；provenance。
- **P2 误用门**：MiniCheck C2D/D2C 配方生成迪文定义接地中文合成对→训练定义感知检查器（替代/增强 Erlangshen）；EXCGEC taxonomy 建中文误用 gold；Chengyu-Bench 评测。
- **P3 GEC 调序**：MuCGEC seq2edit + EARM 重排；MECGEC 基准验收。
- **P4 篇章矛盾门**：DocChecker 属性图+PTIME 规则（神经符号）+ RRC 参考覆盖 RL 长程召回 + SummaC 兜底。
- **P5 自进化**：ACI corrector-verifier 无标注迭代（迪文语料离线闭环）；纠错→WSD A/B 量化（研究空白填补）。
- 每阶段独立测试门禁+零回归+许可留痕；模型权重本地化（Apache/MIT 可商用）。

### 8.4 优化核实来源
L1：[simple-csc](https://github.com/Jacob-Zhou/simple-csc)·[C2EC ACL2025](https://arxiv.org/abs/2502.15266)·[MSLLM ACL2025](https://aclanthology.org/2025.acl-long.1372/)·[EARM ACL2026](https://aclanthology.org/2026.acl-long.1900/)·[ACI EMNLP2025](https://aclanthology.org/2025.emnlp-main.1477/)·[MECGEC Sci.Data2026](https://www.nature.com/articles/s41597-026-08469-5_reference.pdf)
L3/L4：[MiniCheck](https://github.com/Liyan06/MiniCheck)·[DocChecker SIGMOD](https://dl.acm.org/doi/10.1145/3837105)·[RRC-DSCD EMNLP2025](https://aclanthology.org/2025.emnlp-main.67/)·[GRPO-NLI](https://arxiv.org/abs/2504.18376)·[OWL神经符号](https://arxiv.org/abs/2504.07640)·[EXCGEC AAAI2025](https://arxiv.org/abs/2407.00924)·[GraphCheck ACL2025](https://arxiv.org/abs/2502.16514)

> 两优化研究子代理联网核实（2025–2026 前沿，GitHub API/arXiv/ACL/EMNLP/SIGMOD）。许可未明项（MSLLM/EXCGEC/GraphCheck/FgCSC）引入前须确认；DocChecker 代码未公开仅采纳模式。semanticApproval=false。

## 9. 为什么完整模型层（P1/P2/P4/P5）尚未集成（2026-11-21 决策说明）

### 9.1 当前实现边界

| 层 | 状态 | 说明 |
|---|---|---|
| P0 符号矛盾门 | ✅ 已实现 | `symbolicContradiction`，零模型、零假阳性（curated 反义对 + NSM EXIST/NOT） |
| L1 纠正假设 | ✅ LLM 版 | 仅对**词库外**中文词；置信≥0.8 + 纠正词在词库 + 编辑距离≤2；保原文 |
| L2 采纳规则 | ✅ 已实现 | 仅当纠正产生**新增概念命中**才采纳（单调可加） |
| L3 误用门 | ✅ LLM 版 | 定义-语境 NLI 式判断，标 `MISUSE` |
| P1 CSC 模型层（pycorrector/MacBERT4CSC/simple-csc） | ❌ 未集成（设计） | 模型权重与推理栈 |
| P2 误用 NLI 模型（MiniCheck/Erlangshen） | ❌ 未集成（设计） | 需要域内校准与合成对训练 |
| P3 GEC 调序（MuCGEC + EARM 重排） | ❌ 未集成（设计） | 模型依赖 |
| P4 篇章矛盾（SummaC/ContraDoc/RRC） | ❌ 未集成（设计） | 长文与句对推理 |
| P5 自进化（ACI 式） | ❌ 未集成（设计） | 需离线闭环基础设施 |

### 9.2 为什么暂缓：五个实际原因

1. **优先级与边际收益不确定**。当前主线瓶颈是词表覆盖与质量（逼近 ~10⁵）；噪声层是增益项。2025–26 仍无证据表明"CSC/GEC 纠错稳定提升下游 WSD"（研究空白），必须先做 A/B；在全量策展完成前投入重型模型，边际收益低。
2. **部署与包体约束**。MacBERT4CSC/MuCGEC/Erlangshen/MiniCheck 需要模型权重、GPU/CPU 推理与额外依赖；本机本地模型单线程不可并发；open-core npm 包（加密数据、无 ML 依赖）不适合携带数百 MB–GB 权重。强行内置会显著放大安装体积、启动时间与故障面。
3. **过度纠正风险，且必须校准**。EMNLP 2025 的 ASR-EC 基准发现"单纯 prompting 效果有限"；2026 的 Selective Gating 工作专门处理中文 ASR 后处理中的 over-correction。未经冻结 holdout 校准的自动纠正会抬高误改率（FPR），与公理④"保原文"冲突。先上线 = 先制造风险。
4. **许可不确定性**。部分 2025–26 新件（MSLLM/EXCGEC/GraphCheck/FgCSC 等）许可未明或不可商用；只能 Apache-2.0/MIT 优先。逐项法务确认前不应进入产品依赖。
5. **架构上已预留，不是放弃**。noise-gate 的 L1/L3 通过 `transport` 可注入任意后端，P0-P4 分层接口保留；等目标部署具备"真实数据 + GPU + 许可确认 + 校准集 + A/B 增益"五个条件时再接入。

### 9.3 结论口径

**不是"没必要"，也不主要是"实现后会错"**：是当前排序与风险约束下的**暂缓**。已实现的 LLM 版 L1/L3 + 符号门 + 单调采纳，用低依赖方式拿到了主要收益；全模型层是可插拔的下一阶段。

### 9.4 已知真实缺口

现有 L1 只纠"词库外"词，而中文同音错多数发生在词库内（在/再、做/作）。该缺口对迪文映射影响有限，但对 ASR 转写清理是核心问题——独立项目已按"全词混淆集扫描 + 选择性门控 + 检索/N-best"重新设计，见 [ASR-CLEANUP-PROJECT.md](ASR-CLEANUP-PROJECT.md)（与迪文解耦）。
### 9.5 round262 立项实测（评审者授权本地模型后）

> 2026-12-05：评审者授权 **Ollama 全家 + MiMo 族**用于模型层。§9.2 五项条件中「模型可得 / 推理环境 / 许可可核（Apache-2.0/Gemma 类本地权重）/ 校准集可造 / A/B 可测」均已具备，故按「实施按需立项」补齐 **P1/P2/P4/P5 为可插拔层**（`src/mapping/noise-layers.js`）。

- **落地形态**：默认全关、逐项 opt-in；模型权重不进 npm 包（层只做编排，推理在部署侧 ollama/云 API）。纪律不变：公理④保原文、命题1.1 单调可加、宁漏不假（P2/P4 默认全体一致才标）、`semanticApproval=false`。
- **P1 CSC 集成层** `cscEnsemble`：多模型一致才出纠正假设（≥ceil(n/2) 且 ≥2），置信≥0.8 + 纠正词在词库 + 编辑距离≤2；再经 L2 单调采纳。
- **P2 误用 NLI 层** `misuseCheckNLI`：前提=语境、假设=义项定义的 NLI 口径；默认全体一致才标 MISUSE。
- **P4 篇章矛盾层** `discourseContradiction`：句对 NLI + 与 L4 同源的符号对表（sound 同源）。
- **P5 自进化层** `recordNoiseEvent` + `scripts/qa/noise-evolve.mjs`：离线账本只记长度/哈希/计数（**不记原文**）；聚合器只产阈值建议、不自动应用。
- **校准实测**（`scripts/qa/noise-calibrate.mjs`，gemma3:12b + qwen3:8b 双族一致门，样本 n=8/6/14）：

| 层 | 指标 | 实测 |
|---|---|---|
| P1 | 形近错字召回（一致纠正回原词） | **3/8** |
| P1 | 错纠（采纳的非原词纠正） | **0** |
| P1 | 干净词库内目标门后 FPR | **0/8** |
| P2 | 成语误用召回 | **3/6** |
| P2 | 正确用法误报（全体一致门后） | **1/6** |
| P4 | 矛盾句对检出 | **8/8**（符号层 1/8，模型层补足） |
| P4 | 无关句对误报 | **0/6** |

**第三族 A/B（round263，同 8 例 typo 样本）**：双族（gemma3+qwen3，2/2 门）召回 **3/8**、错纠 0 → 三族（+mimo-v2.6-flash，2/3 超多数门）召回 **8/8**、错纠 0。加第三族把 P1 召回从 37.5% 拉到 100%（样本 n=8，方向性证据）——**召回提升路线确认有效，调 2/3 门 + 第三族即可，无需换架构**。复现：`node scripts/qa/noise-calibrate.mjs --models=...`（三族版见 tmp 记录与 round263 交接）。

- **解读**：门控如设计所料把 FPR 压得很低（P1 零错纠/零误报），代价是召回中等（P1 37.5%、P2 50%）。这正是 §9.2「先上模型=先制造风险」要防的方向被防住了；召回要上去，下一步是换专用 CSC/NLI 权重（MacBERT4CSC 类）或加第三族投票——**属调参/换后端，不再是架构缺口**。样本小（n≤14），数字是方向性证据不是认证。
- **仍未做**（与 §9.2 一致）：P3 GEC 调序（MuCGEC+EARM）未立项；P1 的词库内同音错（在/再）仍归 [ASR-CLEANUP-PROJECT.md](ASR-CLEANUP-PROJECT.md)（与迪文解耦）；生产默认仍全关。