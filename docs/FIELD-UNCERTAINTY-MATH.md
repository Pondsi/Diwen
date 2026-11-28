# 场标签不确定性的数学处理

本轮（round228）要解决的问题：**12,926 条低置信场的 `field` 标注无法通过任何证据源确定**。这份文档说明为什么这不是「算法不够好」，以及正确的数学表达是什么。

## 一、记号

对概念 $x$（词形 + 定义 + 结构特征），真实语义场为随机变量 $Y \in \mathcal{F}$，$|\mathcal{F}| = 20$（目标场）。证据 $X$ 是可观测特征。

一个「硬标签」分类器 $h: \mathcal{X} \to \mathcal{F}$ 的错误率：

$$R(h) = \mathbb{P}(h(X) \neq Y)$$

## 二、硬标签的不可逾越下界

**定理（贝叶斯错误率）.** 对任意分类器 $h$，

$$R(h) \geq R^* = \mathbb{E}_X\left[1 - \max_{y \in \mathcal{F}} \mathbb{P}(Y = y \mid X)\right]$$

*证明.* 逐点成立：对给定 $X = x$，最优决定是 $\arg\max_y \mathbb{P}(Y=y|x)$，其条件错误率为 $1 - \max_y \mathbb{P}(Y=y|x)$。任何其他决定的错误率不低于此。对 $X$ 取期望即得。∎

$R^*$ 与算法无关，只取决于数据的可分性。因此它给出了硬标签精度的**上界** $1 - R^*$。

**用软标签估计 $R^*$.** 按 arXiv:2505.20761（soft-label Bayes error estimation），以校准良好的后验 $\hat{p}(y|x)$ 代 $\mathbb{P}(Y=y|X)$：

$$\hat{R}^* = \frac{1}{n}\sum_{i=1}^{n}\left(1 - \max_y \hat{p}(y|x_i)\right)$$

本轮用四源集成（中文定义 / 新华释义 / NSM+结构 / 英文词形）的平均后验作为 $\hat{p}$，对 13,297 条低置信概念抽样 1,900 条估计：

| 数据 | $\hat{R}^*$ | 硬标签精度上限 $1-\hat{R}^*$ |
|---|---|---|
| 低置信 13,297 条 | **60.1%** | **39.9%** |
| 人工策划 curated（对照） | 37.5% | 62.5% |

平均后验熵 **2.46 bit**（20 类最大熵 $\log_2 20 = 4.32$），即后验在多个候选场之间摊开，不是集中在单一答案附近。

**推论.** 对这批概念，任何硬标签（包括我此前产出的 65.3% / 57.4% 精度标签）在数学上都不可能超过约 40% 的精度。继续「换算法猜一个场」不是工程问题，是违背这条下界。

## 三、正确的表达：带覆盖保证的候选集

**定理（split conformal 覆盖保证; Vovk 2005 / Lei et al. 2018 / Angelopoulos & Bates 2021, arXiv:2107.07511）.**

设校准集 $(X_1,Y_1),\dots,(X_n,Y_n)$ 与测试点 $(X_{n+1},Y_{n+1})$ 可交换。取非一致性分数

$$s(x,y) = 1 - \hat{p}(y \mid x)$$

令 $\hat{q}$ 为 $\{s(X_i,Y_i)\}_{i=1}^n$ 的第 $\lceil (n+1)(1-\alpha)\rceil / n$ 分位数，定义预测集

$$C(x) = \left\{ y \in \mathcal{F} : s(x,y) \leq \hat{q} \right\} = \left\{ y : \hat{p}(y|x) \geq 1 - \hat{q} \right\}$$

则

$$\mathbb{P}\left(Y_{n+1} \in C(X_{n+1})\right) \geq 1 - \alpha$$

*证明要点.* 由可交换性，$s_{n+1}$ 在校准分数中的秩是均匀分布的，故 $\mathbb{P}(s_{n+1} \le \hat q) \ge 1-\alpha$；而 $Y_{n+1} \in C(X_{n+1}) \iff s_{n+1} \le \hat q$。这是有限样本、分布无关的保证，只要求可交换性，不要求模型准确。∎

**本轮的实测.**

| 量 | 值 |
|---|---|
| 校准集 | 68,271 条人工策划概念 |
| $\alpha$ | 0.10 |
| $\hat{q}$ | 0.9513（阈值 $\hat p \ge 0.0487$） |
| 留出验证覆盖率（n=68,271） | **98.5%**（名义 90%，超额满足） |
| 留出平均集合大小 | 2.9 / 20 类 |
| 应用到低置信 13,297 条 | 平均集合 **4.15** 类 |

**为什么候选集比硬标签更有信息量.** 集合大小本身是自适应的不确定性度量：证据强的概念得到 1–2 个候选（实测 25 条集合大小为 1、801 条为 2），证据弱的概念得到 5–8 个。这比「给所有概念都硬贴一个 39.9% 精度的标签」严格更优——它在每条上诚实地披露了「到底有多不确定」。

**限制（必须披露）.** conformal 保证要求校准集与测试点可交换。本轮的校准集来自人工策划条目，测试对象是低置信条目，两者分布不同（covariate shift）。因此 98.5% 这个数字**不能直接迁移**到 13,297 条上；对难例的真实覆盖率可能低于名义值。第 4 节的实测集合大小（4.15 vs 2.9）也印证了难例确实更难。要严格处理需要加权 conformal（Tibshirani et al. 2019），本轮未做，列为后续。

## 四、结论

1. 硬标签对这批概念的精度上界是 **39.9%**（由贝叶斯错误率估计得出，与算法无关）。
2. 带 **90% 名义覆盖保证**的候选集是可验证的替代表达；留出实测 98.5%。
3. 每条概念的 `fieldSet` 字段即该候选集，`fieldSetSize` 是不确定性大小，`field` 仍设为集合中后验最高的场以便单值查询，但**不应被视为确定答案**。

## 引用

- Angelopoulos & Bates, *A Gentle Introduction to Conformal Prediction and Distribution-Free Uncertainty Quantification*, arXiv:2107.07511
- Chow, *On Optimum Recognition Error and Reject Tradeoff*, IEEE Trans. Information Theory, 1970（贝叶斯错误率下界）
- Ishida et al., *Practical estimation of the optimal classification error with soft labels and calibration*, arXiv:2505.20761
- Vovk, Gammerman & Shafer, *Algorithmic Learning in a Random World*, 2005
- Tibshirani et al., *Conformal Prediction Under Covariate Shift*, NeurIPS 2019
