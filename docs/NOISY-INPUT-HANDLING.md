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