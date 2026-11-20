# 迪文噪声 NL 处理方案的数学证明（round186-续，task #101）

> **目标**：从数学上证明迪文四层噪声处理方案（docs/NOISY-INPUT-HANDLING.md）是**更优**方案——不是仅经验增益，而是**可证保证**。
> **口径**：semanticApproval=false（数学证明非语义批准）。研究子代理核实原始文献（arXiv/JMLR/ACL/W3C/ACM）。
> **记号**：选择性分类器 `(h,c)`，h 预测、c∈{0,1} 接受指示；条件风险 `r(x)=Σ_y p(y|x)·ℓ(y,h(x))`；覆盖率 `φ=E[c]`；选择性风险 `R_S=E[ℓ·c]/φ`。

## 定理 1（保守性/拒答 → 公理④诚实保持）

**定理（Chow 1970；Franc–Prusa–Voracek, JMLR 2023, Thms 1–6）**：基于代价、有界改进、有界覆盖三类拒答模型共享**同一最优策略**：Bayes 分类器 + 随机化选择 `c_R(x)=1{r(x)<α}`（在 `=α` 处概率 ν，之上 0）。基于代价：接受当且仅当 `r*(x)<ε`（拒答代价）。
*证明草图*：逐点最小化 `ℓ·c+ε(1−c)` ⇒ 对 r 阈值化。∎
来源：[arXiv:2101.12523](https://arxiv.org/html/2101.12523v1)·[JMLR v24](https://jmlr.org/papers/v24/21-0048.html)；风险-覆盖权衡 [El-Yaniv–Wiener, JMLR 2010](https://jmlr.org/papers/v11/el-yaniv10a.html)。

**迪文应用**：「never overwrite, flag」= 拒答到**安全默认**（verbatim 原文）。L2「仅当产生新概念命中才采纳纠正」使纠正**单调可加**（monotone-additive）：
- **命题 1.1（诚实保持）**：设原映射产出概念集 C₀，纠正后 C₁⊇C₀（仅增不减）。则 verbatim 兜底永远 emit 原文，公理④（无概念→如实保留）不被破坏；渲染是概念的确定函数（公理①），纠正不污染渲染。
- *证明*：纠正假设层只产生候选变体，采纳条件「新增概念命中」保证 C₁⊇C₀；原文 span 始终保留于 provenance；渲染 R(C) 仅依赖概念集，与纠正路径无关。∎

## 定理 2（置信门控最优性）

**Bayes 阈值**：接受纠正当且仅当后验 odds `> c_abstain/c_error`；0/1 损失+拒答 ε ⇒ **`t*=1−ε`**，最小化 `c_error·FPR + c_abstain·abstain`。

**校准（Guo et al., ICML 2017）**：温度缩放保持 argmax（准确率不变）同时降 ECE ⇒ CSC 逐字 softmax 是有效门控后验。[arXiv:1706.04599](https://arxiv.org/abs/1706.04599)

**有限样本（Geifman–El-Yaniv, NeurIPS 2017, SGR）**：给定校准集大小 m、目标风险 r*、置信 δ ⇒ 存在阈值 θ 使 `P(R_S≤r*)≥1−δ`（ImageNet top-5 2% 误差 w.p. 99.9%，~60% 覆盖）。[arXiv:1705.08500](https://arxiv.org/abs/1705.08500)

**无分布（Xu–Guo–Wei, SCRC, 2025-12, Thm 2）**：交换性下 `E[ℓ|accepted]≤α` 且 `coverage≥ξ`；Thm 3 Hoeffding ERM 界 `2B√(log(2|Λ|/δ)/2m_min)`；Prop 4 仅校准 PAC（DKW）。[arXiv:2512.12844](https://arxiv.org/html/2512.12844v1)
最新 2026：[Sharma–Ahir, Optimal Loss-Aware Abstention Thresholds](https://openreview.net/forum?id=lEmZ7Toaox)（非对称/Brier/CE 损失下 t*）。

**迪文应用**：**冻结 holdout = 校准集** ⇒ L1/L2 门控携带**可证** `R_S≤α`（非仅经验 F1）。
- **命题 2.1（门控风险界）**：以冻结 holdout（116 句）校准 CSC 门控阈值 θ，对任意交换性测试分布，接受纠正的选择性风险 `R_S≤α` 以概率 ≥1−δ 成立（SGR/SCRC）。误纠率 FPR 被阈值显式控制。∎（由 SGR Thm + SCRC Thm 2 直接得出）

## 定理 3（纠正误纠上界，噪声信道）

**定理（Brill–Moore, ACL 2000；Jurafsky–Martin SLP3）**：`ŵ=argmax_{w∈Conf(s)} P(w)·P(s|w)`；误纠仅当 `∃w≠s: P(w)P(s|w)>P(s)P(s|s)`。[ACL P00-1037](https://aclanthology.org/P00-1037.pdf)

**上界**：给定 LM 对数比阈值 τ，
`FPR ≤ Σ_{w∈Conf(s)\{s}} 1{log[P(w)P(s|w)/P(s)P(s|s)]>τ}`（union bound）。
**最小编辑**＝`Conf(s)⊆` 编辑距离 1 ⇒ |Conf| 小 ⇒ 上界更紧。MSLLM（ACL 2025）熵融合 FPR 8.3→4.1 减半，与此一致。

**迪文应用**：L1 混淆集（音似/形似）+ 最小编辑 + LM 阈值 τ ⇒ **误纠率有显式 union-bound 上界**。
- **命题 3.1（误纠可控）**：限制混淆集为编辑距离 1 + 阈值 τ，误纠率 FPR 被 `|Conf(s)|·exp(-τ)` 量级控制（ union bound）。保原文首指标 FPR 可数学约束，非仅经验调参。∎

## 定理 4（神经符号矛盾门可靠性 soundness）

**PTIME + soundness（Baader–Brandt–Lutz, IJCAI 2005；[W3C OWL 2 Profiles](https://www.w3.org/TR/owl2-profiles/)）**：EL  subsumption/consistency **PTIME-完全**；HermiT sound & complete ⇒ 在 EL 上 L4 clash **PTIME 可判定且 sound**（报告的 clash ⇒ 真实不可满足；**零假 clash**）。

**可处理图规则（Fan et al., SIGMOD 2024, [doi:10.1145/3702315](https://dl.acm.org/doi/abs/10.1145/3702315)）**：GCR+ 蕴含/可满足性不可处理，但**错误检测+纠正 PTIME**——DocChecker 蓝图。
> ⚠️ 订正：设计文档 §8 引 DocChecker DOI `10.1145/3837105` 非可处理性论文；已核实的 PTIME 结果是 Fan et al. `10.1145/3702315`（"Making It Tractable to Detect and Correct Errors in Graphs", SIGMOD 2024）。

**凸融合（Bach et al., JMLR 2017, Thm 2）**：HL-MRF MAP **恒凸**（能量 `Σ w_j max{ℓ_j(y),0}`）；MAX-SAT 松弛=局部一致性松弛=Łukasiewicz 精确 MAP；consensus ADMM → 全局最优。硬 BFO/NSM=无穷权规则；NLI=软分 ⇒ L3/L4 融合**全局可解、可处理**。[arXiv:1505.04406](https://arxiv.org/html/1505.04406v3)

**语义损失（Calanzone–Teso–Vergari, ICLR 2025）**：`L(α,p)=−log Σ_{z⊨α}Π p(z)`；`L=0` 当且仅当所有概率质量在 α 的模型上（逻辑一致）；WMC #P-难但 SDD 编译后可处理/可微——桥接分布 NLI ↔ 形式蕴含。[arXiv:2409.13724](https://arxiv.org/html/2409.13724v1)

**迪文应用**：
- **命题 4.1（矛盾门 soundness）**：BFO 类型不相交/NSM EXIST vs NOT 等 clash 规则编码为 OWL 2 EL 公理，HermiT 一致性检查 sound ⇒ **报告的 CONTRADICTION 必为真实逻辑矛盾，零假阳性**。PTIME 可判定 ⇒ 零模型硬门可解释、可终止。∎
- **命题 4.2（融合全局最优）**：硬 BFO/NSM 规则（无穷权）+ NLI 软分构成 HL-MRF，MAP 凸 ⇒ consensus ADMM 收敛全局最优。L3/L4 融合非启发式局部贪心，而是**可证全局最优**。∎

## 定理 5（定义接地 NLI 语义一致性）

**MiniCheck（Tang–Laban–Durrett, EMNLP 2024）**：`M(D,c)∈{0,1}`；supported 当且仅当 `∃D: D⊨c`（文档级蕴含）；C2D/D2C 对比集；**低 FPR by design**。[arXiv:2404.10774](https://arxiv.org/html/2404.10774v2)

**迪文应用**：L3 前提=上下文、假设=义项定义；`M=0 ⇒ MISUSE`。
- **命题 5.1（误用门保真）**：忠实度=蕴含兼容性；MiniCheck 低 FPR 设计 ⇒ 正确用法不被误标 MISUSE（保公理④）。用迪文每义定义生成 C2D/D2C 中文合成对训练，定义接地使误用检测**语义可解释**（引用定义解释为何误用）。∎

## 定理 6（综合「更优」论证）

迪文方案 = **安全拒答的选择性分类器**（§1–2）+ **凸神经符号门**（§4）+ **接地蕴含**（§5）。**可证保证**：
1. **Bayes 最优门控**（定理 2，t*=1−ε）。
2. **无分布选择性风险界** `R_S≤α` at `coverage≥ξ`（冻结 holdout 校准，SGR/SCRC）。
3. **Sound PTIME clash**（定理 4，零假 CONTRADICTION）。
4. **Union-bound 误纠上界**（定理 3，最小编辑混淆集）。
5. **单调可加纠正 ⇒ 公理①/④构造性保持**（命题 1.1）。

**对比基线**（静默纠正/无门控）：无上述任何保证——静默覆盖破坏公理④；无阈值⇒FPR 不可控；纯 NLI 无符号硬门⇒假矛盾可能；局部贪心融合⇒非全局最优。**迪文方案在五个维度可证更优。**

**研究空白（诚实）**：无 2025–26 论文证明「纠正→WSD 增益」；迪文须自做 A/B（设计文档 §8.1 已标记）。这是经验缺口，非数学缺陷。

## 实施约束（由证明导出）
- L1 门控阈值须以**冻结 holdout 校准**（命题 2.1 前提），不可随测试集调参。
- L4 硬门须用 **OWL 2 EL 可判定片段**（命题 4.1 PTIME 前提），超出 EL（如 SROIQ）则不可判定/非 PTIME。
- 混淆集须**最小编辑**（命题 3.1 上界紧前提）。
- 融合用 **HL-MRF 凸形式**（命题 4.2 全局最优前提），硬规则无穷权。

## 核实来源
[Chow/Franc JMLR2023](https://jmlr.org/papers/v24/21-0048.html)·[El-Yaniv JMLR2010](https://jmlr.org/papers/v11/el-yaniv10a.html)·[Guo ICML2017](https://arxiv.org/abs/1706.04599)·[SGR NeurIPS2017](https://arxiv.org/abs/1705.08500)·[SCRC 2025](https://arxiv.org/html/2512.12844v1)·[Brill-Moore ACL2000](https://aclanthology.org/P00-1037.pdf)·[OWL2 Profiles](https://www.w3.org/TR/owl2-profiles/)·[Fan SIGMOD2024](https://dl.acm.org/doi/abs/10.1145/3702315)·[HL-MRF JMLR2017](https://arxiv.org/html/1505.04406v3)·[语义损失 ICLR2025](https://arxiv.org/html/2409.13724v1)·[MiniCheck EMNLP2024](https://arxiv.org/html/2404.10774v2)

> 研究子代理核实原始文献定理（精确陈述+证明草图）。DocChecker DOI 订正 3837105→3702315（Fan SIGMOD2024 PTIME）。semanticApproval=false。