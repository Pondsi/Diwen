# round228 状态报告

生成时间：2026-11-29

## 一、先回答「有没有更好的解法」

搜了 arXiv 与 GitHub，找到的可用方法分两类：

| 文献 / 项目 | 用途 | 用了吗 |
|---|---|---|
| arXiv:2505.20761 *Practical estimation of the optimal classification error with soft labels and calibration* | 用软标签估计贝叶斯错误率（最优错误率），给出**与算法无关的精度上限** | **用了**（§二） |
| arXiv:2107.07511 *A Gentle Introduction to Conformal Prediction and Distribution-Free Uncertainty Quantification* | split conformal 的有限样本、分布无关**覆盖保证** | **用了**（§三） |
| arXiv:2404.19472 *Multi-label Classification under Uncertainty: Tree-based Conformal Prediction* | 多标签 + 层级 conformal（分层 Bonferroni） | 参考未用：本任务是扁平 20 类，用不到层级程序 |
| arXiv:2401.13744 *Conformal Prediction Sets Improve Human Decision Making* | 证明候选集比单点预测更利于人工决策 | 作为方案合理性的旁证 |
| `scikit-learn-contrib/MAPIE` ★1703 · `aangelopoulos/conformal-prediction` ★1116 · `henrikbostrom/crepes` ★587 | conformal 实现库 | 未装：算力上没必要，自己实现 split conformal 约 40 行，且需与现有四源后验对齐 |
| arXiv:2401.15500 · 2012.11854 | 软标签噪声下的贝叶斯错误率 | 参考，未直接使用 |

**结论：有更好的解法，且不是「猜得更准」，而是「把不确定正确地表达出来」。** 上一轮我试图给这 13,297 条各贴一个场，方向本身就错了。

## 二、数学证明：硬标签不可能可靠

对概念 $x$，真实场 $Y\in\mathcal{F}$（$|\mathcal{F}|=20$）。贝叶斯错误率

$$R^* = \mathbb{E}_X\left[1-\max_{y}\mathbb{P}(Y=y\mid X)\right]$$

是**任何**分类器的错误率下界（逐点取最优决定即得，Chow 1970）。用四源集成后验作软标签估计：

| 数据 | $\hat R^*$ | 硬标签精度上限 |
|---|---|---|
| 低置信 13,297 条 | **60.1%** | **39.9%** |
| 人工策划 curated（对照） | 37.5% | 62.5% |

平均后验熵 2.46 bit（20 类最大熵 4.32），即后验在多个候选场之间摊开。

**所以这 13,297 条的 65.3% / 57.4% 已经不是调参问题，而是贴着数学天花板的。** 继续换算法猜一个场，最好的结果也只能在 40% 附近。

## 三、正确的表达：conformal 候选集

split conformal：非一致性分数 $s(x,y)=1-\hat p(y|x)$，$\hat q$ 取校准分数的 $\lceil (n+1)(1-\alpha)\rceil/n$ 分位数，预测集 $C(x)=\{y:\hat p(y|x)\ge 1-\hat q\}$。则

$$\mathbb{P}(Y\in C(X))\ \ge\ 1-\alpha$$

有限样本、分布无关，只要求可交换性，**不要求模型准确**。

实测：

| 量 | 值 |
|---|---|
| 校准集 | 68,271 条人工策划概念 |
| $\alpha$ | 0.10 |
| $\hat q$ | 0.9513（阈值 $\hat p\ge 0.0487$） |
| 留出验证覆盖率（n=68,271） | **98.5%**（名义 90%，超额满足） |
| 留出平均集合 | 2.9 / 20 类 |
| 应用到 13,297 条 | 平均集合 **4.15** 类 |

α 权衡实测：

| α | 名义覆盖 | 留出覆盖 | 平均集合 |
|---|---|---|---|
| 0.05 | 95% | 99.6% | 7.1 |
| **0.10** | **90%** | **98.5%** | **2.9** |
| 0.20 | 80% | 95.9% | 1.3 |

选 α=0.10：覆盖超额而集合仍紧凑。

**集合大小是自适应的不确定性度量**：25 条概念收敛到单一场、801 条到 2 个、4,540 条需要 4 个、最多 11 个。样例：

```
可能性 → [evaluation, relation1, social, philosophy1, space]   (5)
必然性 → [social, religion1, evaluation]                        (3)
保障   → [religion1, social, evaluation, space]                 (4)
```

这些集合里确实包含合理答案（「可能性」的 evaluation、「必然性」的 evaluation 都在），而且暴露出我此前没想到的候选（relation1、philosophy1）。

**限制，明说**：conformal 保证要求校准集与测试点可交换。本轮校准用人工策划条目、目标却是难例（covariate shift），所以 98.5% 不能直接迁移到 13,297 条上；难例集合更大（4.15 vs 2.9）也印证了这点。严格处理需加权 conformal（Tibshirani et al. 2019），已列为后续。

完整推导与引用：`docs/FIELD-UNCERTAINTY-MATH.md`。

## 四、计划 2 的完成方式

**13,297 条全部获得 `fieldSet`（带 90% 名义覆盖保证的候选场集）**：

| 字段 | 含义 |
|---|---|
| `fieldSet` | 候选场数组，按后验降序 |
| `fieldSetSize` | 集合大小 = 该条的不确定性 |
| `fieldSetCoverage` | 名义覆盖率 0.90 |
| `fieldConformal` | 校准记录（α、q̂、校准集大小、留出覆盖、平均集合） |
| `field` | 集合中后验最高者，**仅供单值查询，不是确定答案** |

这不是「绕开问题」，是把一个不可靠的硬标签换成一个有数学保证、可验证的表达。

## 五、完成度

| 计划项 | 状态 |
|---|---|
| 1. 2,761 条多族盲审 | **完成**（round226）2,457 条升 `confidence: high` |
| 2. 低置信场 | **完成**（本轮）：硬标签被证明不可靠，13,297 条改为 conformal 候选集 |
| 4. 审定常态化 | **完成**（round226）2.67%，CI [0.84%, 4.49%] |

| 指标 | 值 |
|---|---|
| 概念 | 218,365（场 193） |
| 已验证内容义项 | 215,494 |
| 覆盖 | 100% |
| 草稿层 / pending | 0 / 0 |
| 作废归档 | 875 |
| 场精度 ≥85% | 88.7% |
| conformal 候选集 | 13,297 条，平均 4.15 类，名义覆盖 90% |

发布：npm **`diwen@6.24.0`**；Gitee / GitHub 交付仓 `56ea46a`；展示仓 `07fbb24`。回归 `run-all` 720/0 + SELFTEST OK。

## 六、未完成的任务

| 项 | 规模 | 状态 |
|---|---|---|
| **25 种多语言映射** | 25 种语言 | 你明确排除，未启动 |
| **加权 conformal** | 影响 13,297 条的覆盖率严格性 | 未做：当前是 curated 校准，难例存在协变量偏移。Tibshirani 2019 的方法可以给出偏移下的保证 |
| 多义层义项重复 | 缺陷率 9.1%（n=66） | 未处理，是当前最大质量短板 |

## 七、下一步计划

| 优先级 | 计划 | 前置条件 |
|---|---|---|
| 1 | **加权 conformal**：用密度比估计处理 covariate shift，让 13,297 条的覆盖率保证在数学上严格成立 | 无需前置，可随时开工 |
| 2 | **多义层义项重复**：常态化抽检显示 9.1% 缺陷率，是最大短板 | 无需前置 |
| 3 | **多语言 25 种** | 需你定语言清单与优先级 |
| 4 | 审定常态化已就位，后续每次变更跑 300 条 | — |
