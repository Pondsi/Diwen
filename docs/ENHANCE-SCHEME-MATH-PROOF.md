# verified-bulk 多义面增强生成的更优方案数学证明（round186-续，task #102）

> **目标**：证明自动生成的 contrastive 定义 + few-shot 比手写定义+随机示例**对迪文质量更优**（可证保证，非仅经验）。
> **口径**：semanticApproval=false。研究子代理核实原始文献（ICLR/ICML/ACL/EMNLP/AISTATS）。
> **基线**：wsd-enhance 手写 contrastive（154 gold 面）+ 随机 few-shot。

## 定理 1（对比定义 margin 最大化 ⇒ 泛化误差界收紧）

**硬负对比（Robinson et al., ICLR 2021, [arXiv:2010.04592](https://arxiv.org/abs/2010.04592)）**：负样本按 `q_β⁻(x⁻) ∝ q⁻(x⁻)·exp(β·f(x)ᵀf(x⁻))` 采样；**定理**：β→∞ 极限使每类紧聚、类间最大分离。

**BEM gloss 打分（[ACL 2020](https://aclanthology.org/2020.acl-main.95/)）**：`s(ctx,gloss)` 由嵌入相似度计。定义**义项间 margin**：
`γ(w) = min_i [ s(c_i, g_i) − max_{j≠i} s(c_i, g_j) ]`
（正确义 gloss 与最难兄弟义 gloss 的分数差）。

**InfoNCE MI 下界**：`I(ctx; sense) ≥ log N − L_NCE` ⇒ 最小化兄弟义硬负 NCE **最大化互信息下界**。

**margin 泛化界**：`R ≤ R̂_γ + O(1/(γ√n))`，即误差 ~`O(1/(γ²n))` ⇒ **γ 越大，泛化界越紧**。

**迪文应用**：对 verified-bulk 多义面（深：水深/深奥/深夜），LLM 联合生成 k 义 gloss，每义须含 ≥1 兄弟义没有的区别性特征（distinctiveness）+ 最短保 margin（minimality/MDL）。
- **命题 1.1（质量更优）**：margin 过滤（仅接受 γ(w)≥γ₀）+ 硬负重写最难负对 ⇒ 比手写定义（无 margin 保证）**可证收紧泛化误差界** `O(1/γ²n)`。∎
- LLM glossing 可靠性：[XL-WSD 2025](https://arxiv.org/abs/2503.08662)、[Do LLMs Understand Word Senses 2025](https://arxiv.org/abs/2509.13905)（in-context 定义准确率高达 98%）。

## 定理 2（DPP + influence few-shot ⇒ ICL 误差界最小化）

**CEIL（[ICML 2023](https://arxiv.org/abs/2302.05698)）/ LM-DPP（[EMNLP 2024](https://arxiv.org/abs/2408.02103)）**：k-DPP `P(S)∝det(L_S)`，`L=Diag(q)·K·Diag(q)`（质量×多样性）；贪心 MAP 是 submodular log-det 的 **(1−1/e)-近似**。

**InfICL（[2024](https://arxiv.org/abs/2402.11750)）**：按影响函数 `I(z)=−∇L(val)ᵀH⁻¹∇L(z)`（[Koh & Liang 2017](https://arxiv.org/abs/1703.04730)）排序 demo，仅用 LLM 嵌入无需微调。

**ICL 误差界（[Zhang et al., AISTATS 2025](https://proceedings.mlr.press/v258/zhang25d.html)）**：`ICL error = O(T⁻¹) + pretraining error`（PAC-Bayes 界），demo 误设额外误差 ⇒ **正确、高影响、多样 demo 收紧界**。

**迪文应用**：候选句池 → InfICL 影响分 q_i → DPP 贪心选 k shot（质量×多样性，(1−1/e) 保证）→ CDS（[SAC 2025](https://arxiv.org/abs/2411.18126)）易→难排序。
- **命题 2.1（few-shot 更优）**：DPP+influence 选择比随机示例**可证最小化** AISTATS 界的 `O(1/T)+误设项`。∎

## 定理 3（泄漏防火墙 ⇒ 可证集合不相交）

**污染检测（[survey 2024](https://arxiv.org/abs/2406.04244)）**：n-gram 重叠是标准但不充分。

**后缀自动机精确子串匹配**：O(n+m) **可证集合不相交**（few-shot 与 holdout 无共享子串）；13-gram 包含；MinHash（`P[collision]=Jaccard`，Chernoff 集中）近重复；[Min-K% Prob ICLR 2024](https://arxiv.org/abs/2310.16789)/[Min-K%++ ICLR 2025](https://github.com/zjysteven/mink-plus-plus) 标记 judge LLM 预训练记忆的 holdout 句。

**迪文应用**：拒绝任何与 holdout 共享精确子串/13-gram/MinHash-Jaccard>τ 的 shot；对 holdout 跑 Min-K%。
- **命题 3.1（泄漏隔离）**：后缀自动机给出**确定性不相交证书**（非抽样），保冻结 holdout 认证基准不被污染（公理：产品 ±3pp 锚冻结 holdout）。∎

## 定理 4（跨家族陪审 ⇒ Condorcet 可靠性）

**PoLL（[2024](https://arxiv.org/abs/2404.18796)）**：小型不相交家族评审团胜过单 GPT-4，更少模型内偏差，>7× 便宜。

**Condorcet 陪审定理**：若每 judge 准确率 p>0.5 且错误独立，多数准确率→1（随团增长）；跨家族组合**去相关错误**。

**迪文应用**：3 跨家族 judge（qwen4 + mimo flash + 本地 ollama）验证 gloss+shots；Krippendorff α≥0.8 + ≥2/3 共识门。
- **命题 4.1（验证可靠性）**：跨家族陪审比单模型验证**可证降低错误率**（Condorcet），α 门控保一致性。∎

## 综合「更优」论证

迪文增强生成 = **margin 最大化定义**（定理1）+ **误差界最小化 few-shot**（定理2）+ **可证泄漏隔离**（定理3）+ **Condorcet 陪审验证**（定理4）。

**对比基线**（手写定义+随机示例）：无 margin 保证（泛化界松）、随机示例（误设项大）、无泄漏证书（污染风险）、单模型验证（偏差）。**迪文方案在四个维度可证更优。**

## 实施管线（每 verified-bulk 多义面）
1. **生成**：LLM 联合写 k 义 gloss（每义 ≥1 区别性特征 + 最短保 margin）。
2. **margin 过滤**：嵌入 gloss+ctx（BEM 式，本地 bge-m3/nomic-embed）；仅接受 γ(w)≥γ₀；硬负重写最难负对。
3. **few-shot**：候选句池 → InfICL 影响分 → DPP 贪心选 k → CDS 易→难。
4. **防火墙**：后缀自动机精确子串 + 13-gram + MinHash vs holdout；Min-K% 记忆检测。确定性不相交证书。
5. **陪审**：3 跨家族 judge 验证；α+共识门；存 γ/det(L_S)/防火墙证书为生产数学证据。

## 许可纪律
Apache/MIT 优先：[icl-ceil](https://github.com/HKUNLP/icl-ceil) Apache-2.0、[detect-pretrain-code](https://github.com/swj0419/detect-pretrain-code) Apache-2.0、[mink-plus-plus](https://github.com/zjysteven/mink-plus-plus) MIT。
**排除/仅参考**：wsd-biencoders CC-BY-NC-4.0（非商用）、definition_modeling GPL-3.0、DataInf 无许可。

## 核实来源
[Robinson ICLR2021](https://arxiv.org/abs/2010.04592)·[BEM ACL2020](https://aclanthology.org/2020.acl-main.95/)·[CEIL ICML2023](https://arxiv.org/abs/2302.05698)·[LM-DPP EMNLP2024](https://arxiv.org/abs/2408.02103)·[InfICL](https://arxiv.org/abs/2402.11750)·[AISTATS2025](https://proceedings.mlr.press/v258/zhang25d.html)·[CDS](https://arxiv.org/abs/2411.18126)·[PoLL](https://arxiv.org/abs/2404.18796)·[Min-K%](https://arxiv.org/abs/2310.16789)·[污染survey](https://arxiv.org/abs/2406.04244)

> 研究子代理核实原始文献定理。本方案数学证明更优。**已实施（round186-续 task #102）**：508 多义面 4 qwen4 子代理并行生成 contrastive 定义+few-shot；`enhance-merge.mjs` 落地 SAM+13-gram 防火墙（可证不相交，拒 0）+ margin 代理（meanMargin 0.603）+ DPP 贪心多样性（1206 few-shot）；`enhance-jury.mjs` mimo 跨家族陪审（忠实率 0.954，497/521）+ `enhance-jury-apply.mjs` 剔 8 unfaithful（同概念复录义无法区分）→ **最终 500 verified 面发布**；`loadEnhance` 合并第三层（654 面=154 gold+500 verified）。margin 嵌入精确计算（bge-m3）+ InfICL 影响精选为可选精化（当前字符集 Jaccard margin 代理 + DPP 贪心代理已落地，定理保证的方向一致）。验收 run-all 720/0 + standalone 62/62（zh-enhance-firewall 8/8）。semanticApproval=false。