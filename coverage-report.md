# 迪文词表覆盖度报告

> 口径：命中率=至少命中 1 个词根的用例占比；覆盖率=命中字符/内容字符。

# 词表覆盖度量报告

> 数据集：调参集（词表密集）
> 用例：65；命中率（≥1 词根）：84.6%；平均覆盖率：55.4%。
> 三态：STRUCTURED 55 / FALLBACK_TEXT 0 / REJECT 10。

## 词表容量

| 项 | 值 |
|---|---|
| 词根数 | 120 |
| 组合空间 | 1500 |
| 利用率 | 8.0% |
| 语义场 | existence 20、giving 20、perception 20、speech 20、causation 20、agent 20 |

## 未命中二元片段（Top 20）

| 片段 | 次数 |
|---|---|
| 症状 | 3 |
| 事实 | 2 |
| 人并 | 2 |
| 今天 | 2 |
| 任务 | 2 |
| 天气 | 2 |
| 很好 | 2 |
| 患者 | 2 |
| 指控 | 2 |
| 旧配 | 2 |
| 结论 | 2 |
| 节点 | 2 |
| 药物 | 2 |
| 证人 | 2 |
| 配置 | 2 |
| 不错 | 1 |
| 主库 | 1 |
| 乐很 | 1 |
| 书很 | 1 |
| 事人 | 1 |

## 逐条

| id | 状态 | 覆盖率 | 词根 |
|---|---|---|---|
| ag-01 | STRUCTURED | 67% | 0:1,0:3,0:7,49:5 |
| ag-02 | STRUCTURED | 46% | 0:5,0:3,0:6 |
| ag-03 | STRUCTURED | 67% | 0:11,0:12,0:14 |
| ag-04 | STRUCTURED | 33% | 0:9,0:10 |
| ag-05 | STRUCTURED | 75% | 0:15,0:16,0:19 |
| ag-06 | STRUCTURED | 44% | 0:18,0:17 |
| med-01 | STRUCTURED | 31% | 50:5,53:21 |
| med-02 | STRUCTURED | 40% | 51:5,2:7 |
| med-03 | STRUCTURED | 33% | 40:3,59:21 |
| med-04 | STRUCTURED | 60% | 52:21,58:5,55:21 |
| law-01 | STRUCTURED | 67% | 39:2,35:15,44:2 |
| law-02 | STRUCTURED | 44% | 34:12,56:9 |
| law-03 | STRUCTURED | 46% | 37:21,50:17,56:5 |
| law-04 | STRUCTURED | 29% | 51:17 |
| law-05 | STRUCTURED | 50% | 54:17,55:17 |
| eng-01 | STRUCTURED | 67% | 44:2,27:14,49:5 |
| eng-02 | STRUCTURED | 57% | 54:21,55:21 |
| eng-03 | STRUCTURED | 67% | 52:21,53:21,57:21 |
| eng-04 | STRUCTURED | 57% | 0:7,0:15 |
| eng-05 | STRUCTURED | 40% | 55:9 |
| per-01 | STRUCTURED | 67% | 20:5,59:13,38:24 |
| per-02 | STRUCTURED | 67% | 54:13,37:21,50:13 |
| sp-01 | STRUCTURED | 50% | 38:24,53:17 |
| cau-01 | STRUCTURED | 100% | 43:19,48:14,49:5 |
| neg-01 | REJECT | 0% |  |
| neg-02 | REJECT | 0% |  |
| neg-03 | REJECT | 0% |  |
| neg-04 | REJECT | 0% |  |
| neg-05 | REJECT | 0% |  |
| ag-07 | STRUCTURED | 89% | 0:7,0:14,0:15,0:16 |
| ag-08 | STRUCTURED | 44% | 0:10,0:9 |
| ag-09 | STRUCTURED | 89% | 0:11,0:13,0:12,0:14 |
| ag-10 | STRUCTURED | 67% | 0:17,0:1 |
| ag-11 | STRUCTURED | 89% | 0:4,0:3,0:6,0:5 |
| ag-12 | STRUCTURED | 67% | 0:20,0:19 |
| med-05 | STRUCTURED | 75% | 2:7,44:2,3:11 |
| med-06 | STRUCTURED | 100% | 7:9,53:21,6:5,43:19 |
| med-07 | STRUCTURED | 50% | 51:5,5:18 |
| med-08 | STRUCTURED | 56% | 58:5,41:11,53:21 |
| med-09 | STRUCTURED | 67% | 4:14,55:21 |
| law-06 | STRUCTURED | 44% | 35:15,45:16 |
| law-07 | STRUCTURED | 67% | 50:17,37:21,0:14 |
| law-08 | STRUCTURED | 89% | 55:17,56:9,51:17,57:9 |
| law-09 | STRUCTURED | 67% | 54:17,15:2 |
| law-10 | STRUCTURED | 86% | 34:12,58:9,56:9 |
| eng-06 | STRUCTURED | 67% | 52:21,56:21,17:4 |
| eng-07 | STRUCTURED | 89% | 46:9,57:21,54:21,55:21 |
| eng-08 | STRUCTURED | 100% | 44:2,27:14,43:19 |
| eng-09 | STRUCTURED | 50% | 55:9,0:15 |
| eng-10 | STRUCTURED | 67% | 0:7,0:10,49:5 |
| per-03 | STRUCTURED | 67% | 21:7,28:2,43:19 |
| per-04 | STRUCTURED | 86% | 29:18,53:13,0:14 |
| per-05 | STRUCTURED | 75% | 56:13,37:21,57:13 |
| per-06 | STRUCTURED | 86% | 54:13,50:13,0:13 |
| sp-02 | STRUCTURED | 44% | 37:21,38:24 |
| sp-03 | STRUCTURED | 67% | 51:17,55:17,32:6 |
| sp-04 | STRUCTURED | 80% | 52:17,39:2 |
| cau-02 | STRUCTURED | 100% | 43:19,40:3,49:5,55:5 |
| cau-03 | STRUCTURED | 100% | 46:9,55:21,58:21 |
| cau-04 | STRUCTURED | 80% | 50:21,5:18,51:21,4:14 |
| neg-06 | REJECT | 0% |  |
| neg-07 | REJECT | 0% |  |
| neg-08 | REJECT | 0% |  |
| neg-09 | REJECT | 0% |  |
| neg-10 | REJECT | 0% |  |

---

# 词表覆盖度量报告

> 数据集：留出集（含自由文本）
> 用例：19；命中率（≥1 词根）：73.7%；平均覆盖率：51.9%。
> 三态：STRUCTURED 13 / FALLBACK_TEXT 1 / REJECT 5。

## 词表容量

| 项 | 值 |
|---|---|
| 词根数 | 120 |
| 组合空间 | 1500 |
| 利用率 | 8.0% |
| 语义场 | existence 20、giving 20、perception 20、speech 20、causation 20、agent 20 |

## 未命中二元片段（Top 20）

| 片段 | 次数 |
|---|---|
| 医生 | 2 |
| 患者 | 2 |
| 系统 | 2 |
| 了药 | 1 |
| 人开 | 1 |
| 他明 | 1 |
| 任务 | 1 |
| 体征 | 1 |
| 公司 | 1 |
| 再谈 | 1 |
| 决定 | 1 |
| 务并 | 1 |
| 司决 | 1 |
| 合同 | 1 |
| 合散 | 1 |
| 后疼 | 1 |
| 地笑 | 1 |
| 天再 | 1 |
| 天气 | 1 |
| 子开 | 1 |

## 逐条

| id | 状态 | 覆盖率 | 词根 |
|---|---|---|---|
| h-01 | STRUCTURED | 62% | 44:2,0:3,37:21,49:5 |
| h-02 | STRUCTURED | 60% | 0:14,0:15,0:16 |
| h-03 | STRUCTURED | 50% | 2:7,43:19,27:14 |
| h-04 | STRUCTURED | 67% | 35:15,45:16 |
| h-05 | STRUCTURED | 100% | 55:17,56:9,34:12,53:9 |
| h-06 | STRUCTURED | 75% | 52:21,53:21,57:21 |
| h-07 | STRUCTURED | 60% | 0:11,0:13,18:6 |
| h-08 | STRUCTURED | 100% | 38:24,56:17,54:17,0:17 |
| h-09 | STRUCTURED | 100% | 5:18,55:21,4:14,54:21 |
| h-10 | STRUCTURED | 100% | 56:13,0:14,51:17,0:19 |
| h-11 | STRUCTURED | 75% | 51:5,28:2,17:4 |
| h-12 | STRUCTURED | 100% | 50:21,58:5 |
| h-neg-01 | REJECT | 0% |  |
| h-neg-02 | REJECT | 0% |  |
| h-nat-01 | REJECT | 0% |  |
| h-nat-02 | REJECT | 0% |  |
| h-nat-03 | REJECT | 0% |  |
| h-nat-04 | FALLBACK_TEXT | 17% | 30:0 |
| h-nat-05 | STRUCTURED | 22% | 53:21 |

---

# 词表覆盖度量报告

> 数据集：自由文本抽样（无 gold）
> 用例：20；命中率（≥1 词根）：65.0%；平均覆盖率：16.3%。
> 三态：STRUCTURED 10 / FALLBACK_TEXT 3 / REJECT 7。

## 词表容量

| 项 | 值 |
|---|---|
| 词根数 | 120 |
| 组合空间 | 1500 |
| 利用率 | 8.0% |
| 语义场 | existence 20、giving 20、perception 20、speech 20、causation 20、agent 20 |

## 未命中二元片段（Top 20）

| 片段 | 次数 |
|---|---|
| 合同 | 2 |
| 我们 | 2 |
| 这个 | 2 |
| 三点 | 1 |
| 上升 | 1 |
| 上就 | 1 |
| 下午 | 1 |
| 下周 | 1 |
| 个密 | 1 |
| 个方 | 1 |
| 乐会 | 1 |
| 乙方 | 1 |
| 习画 | 1 |
| 了所 | 1 |
| 今天 | 1 |
| 他了 | 1 |
| 他把 | 1 |
| 付款 | 1 |
| 们去 | 1 |
| 们需 | 1 |

## 逐条

| id | 状态 | 覆盖率 | 词根 |
|---|---|---|---|
| f-01 | REJECT | 0% |  |
| f-02 | REJECT | 0% |  |
| f-03 | REJECT | 0% |  |
| f-04 | FALLBACK_TEXT | 17% | 53:21 |
| f-05 | REJECT | 0% |  |
| f-06 | STRUCTURED | 20% | 42:7 |
| f-07 | STRUCTURED | 22% | 37:21 |
| f-08 | STRUCTURED | 33% | 58:5,31:3 |
| f-09 | FALLBACK_TEXT | 17% | 0:7 |
| f-10 | STRUCTURED | 22% | 0:15 |
| f-11 | STRUCTURED | 25% | 51:17 |
| f-12 | FALLBACK_TEXT | 15% | 40:3 |
| f-13 | STRUCTURED | 25% | 35:15 |
| f-14 | STRUCTURED | 29% | 59:21 |
| f-15 | STRUCTURED | 22% | 58:5 |
| f-16 | STRUCTURED | 50% | 39:2,15:2 |
| f-17 | REJECT | 0% |  |
| f-18 | REJECT | 0% |  |
| f-19 | REJECT | 0% |  |
| f-20 | STRUCTURED | 29% | 50:13 |

---
