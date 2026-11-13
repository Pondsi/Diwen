# 迪文词表覆盖度报告

> 口径：命中率=至少命中 1 个词根的用例占比；覆盖率=命中字符/内容字符。

# 词表覆盖度量报告

> 数据集：调参集（词表密集）
> 用例：65；命中率（≥1 词根）：86.2%；平均覆盖率：57.8%。
> 三态：STRUCTURED 55 / FALLBACK_TEXT 1 / REJECT 9。

## 词表容量

| 项 | 值 |
|---|---|
| 词根数 | 300 |
| 组合空间 | 1500 |
| 利用率 | 20.0% |
| 语义场 | existence 20、giving 20、perception 20、speech 20、causation 20、agent 20、space 20、time 20、quantity 20、evaluation 20、social 20、technology 20、education 20、commerce 20、governance 20 |

## 未命中二元片段（Top 20）

| 片段 | 次数 |
|---|---|
| 症状 | 3 |
| 事实 | 2 |
| 人并 | 2 |
| 今天 | 2 |
| 任务 | 2 |
| 天气 | 2 |
| 患者 | 2 |
| 指控 | 2 |
| 旧配 | 2 |
| 结论 | 2 |
| 节点 | 2 |
| 药物 | 2 |
| 证人 | 2 |
| 配置 | 2 |
| 不错 | 1 |
| 丛鸣 | 1 |
| 主库 | 1 |
| 乐很 | 1 |
| 事人 | 1 |
| 云在 | 1 |

## 逐条

| id | 状态 | 覆盖率 | 词根 |
|---|---|---|---|
| ag-01 | STRUCTURED | 75% | 0:1,1:6,0:3,0:7,49:5 |
| ag-02 | STRUCTURED | 54% | 0:5,0:3,1:6,0:6 |
| ag-03 | STRUCTURED | 67% | 0:11,0:12,0:14 |
| ag-04 | STRUCTURED | 58% | 0:9,5:16,1:6,0:10 |
| ag-05 | STRUCTURED | 75% | 0:15,0:16,0:19 |
| ag-06 | STRUCTURED | 44% | 0:18,0:17 |
| med-01 | STRUCTURED | 39% | 50:5,1:6,53:21 |
| med-02 | STRUCTURED | 60% | 51:5,2:7,5:8 |
| med-03 | STRUCTURED | 33% | 40:3,59:21 |
| med-04 | STRUCTURED | 60% | 52:21,58:5,55:21 |
| law-01 | STRUCTURED | 67% | 39:2,35:15,44:2 |
| law-02 | STRUCTURED | 56% | 34:12,6:20,56:9 |
| law-03 | STRUCTURED | 46% | 37:21,50:17,56:5 |
| law-04 | STRUCTURED | 29% | 51:17 |
| law-05 | STRUCTURED | 50% | 54:17,55:17 |
| eng-01 | STRUCTURED | 67% | 44:2,27:14,49:5 |
| eng-02 | STRUCTURED | 57% | 54:21,55:21 |
| eng-03 | STRUCTURED | 67% | 52:21,53:21,57:21 |
| eng-04 | STRUCTURED | 71% | 0:7,1:6,0:15 |
| eng-05 | STRUCTURED | 40% | 55:9 |
| per-01 | STRUCTURED | 67% | 20:5,59:13,38:24 |
| per-02 | STRUCTURED | 67% | 54:13,37:21,50:13 |
| sp-01 | STRUCTURED | 50% | 38:24,53:17 |
| cau-01 | STRUCTURED | 100% | 43:19,48:14,49:5 |
| neg-01 | FALLBACK_TEXT | 14% | 3:8 |
| neg-02 | REJECT | 0% |  |
| neg-03 | REJECT | 0% |  |
| neg-04 | REJECT | 0% |  |
| neg-05 | REJECT | 0% |  |
| ag-07 | STRUCTURED | 100% | 0:7,0:14,1:6,0:15,0:16 |
| ag-08 | STRUCTURED | 44% | 0:10,0:9 |
| ag-09 | STRUCTURED | 89% | 0:11,0:13,0:12,0:14 |
| ag-10 | STRUCTURED | 67% | 0:17,0:1 |
| ag-11 | STRUCTURED | 89% | 0:4,0:3,0:6,0:5 |
| ag-12 | STRUCTURED | 67% | 0:20,0:19 |
| med-05 | STRUCTURED | 88% | 2:7,44:2,1:6,3:11 |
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
| sp-02 | STRUCTURED | 67% | 37:21,38:24,3:24 |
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
> 用例：19；命中率（≥1 词根）：68.4%；平均覆盖率：54.2%。
> 三态：STRUCTURED 13 / FALLBACK_TEXT 0 / REJECT 6。

## 词表容量

| 项 | 值 |
|---|---|
| 词根数 | 300 |
| 组合空间 | 1500 |
| 利用率 | 20.0% |
| 语义场 | existence 20、giving 20、perception 20、speech 20、causation 20、agent 20、space 20、time 20、quantity 20、evaluation 20、social 20、technology 20、education 20、commerce 20、governance 20 |

## 未命中二元片段（Top 20）

| 片段 | 次数 |
|---|---|
| 医生 | 2 |
| 患者 | 2 |
| 了药 | 1 |
| 人开 | 1 |
| 任务 | 1 |
| 体征 | 1 |
| 光映 | 1 |
| 公司 | 1 |
| 决定 | 1 |
| 务并 | 1 |
| 司决 | 1 |
| 合散 | 1 |
| 地笑 | 1 |
| 天气 | 1 |
| 子开 | 1 |
| 孩子 | 1 |
| 定裁 | 1 |
| 容量 | 1 |
| 山峦 | 1 |
| 已生 | 1 |

## 逐条

| id | 状态 | 覆盖率 | 词根 |
|---|---|---|---|
| h-01 | STRUCTURED | 77% | 5:10,44:2,0:3,37:21,49:5 |
| h-02 | STRUCTURED | 60% | 0:14,0:15,0:16 |
| h-03 | STRUCTURED | 50% | 2:7,43:19,27:14 |
| h-04 | STRUCTURED | 100% | 7:4,35:15,45:16 |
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
| h-nat-04 | REJECT | 0% |  |
| h-nat-05 | STRUCTURED | 33% | 1:6,53:21 |

---

# 词表覆盖度量报告

> 数据集：自由文本抽样（无 gold）
> 用例：20；命中率（≥1 词根）：95.0%；平均覆盖率：29.7%。
> 三态：STRUCTURED 14 / FALLBACK_TEXT 5 / REJECT 1。

## 词表容量

| 项 | 值 |
|---|---|
| 词根数 | 300 |
| 组合空间 | 1500 |
| 利用率 | 20.0% |
| 语义场 | existence 20、giving 20、perception 20、speech 20、causation 20、agent 20、space 20、time 20、quantity 20、evaluation 20、social 20、technology 20、education 20、commerce 20、governance 20 |

## 未命中二元片段（Top 20）

| 片段 | 次数 |
|---|---|
| 我们 | 2 |
| 这个 | 2 |
| 三点 | 1 |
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
| 件放 | 1 |
| 会很 | 1 |
| 假设 | 1 |
| 公司 | 1 |
| 公园 | 1 |

## 逐条

| id | 状态 | 覆盖率 | 词根 |
|---|---|---|---|
| f-01 | STRUCTURED | 25% | 0:22,7:11 |
| f-02 | FALLBACK_TEXT | 8% | 0:21 |
| f-03 | STRUCTURED | 27% | 0:22,5:15 |
| f-04 | FALLBACK_TEXT | 17% | 53:21 |
| f-05 | STRUCTURED | 23% | 7:4,0:23 |
| f-06 | STRUCTURED | 60% | 7:8,42:7,5:16 |
| f-07 | STRUCTURED | 22% | 37:21 |
| f-08 | STRUCTURED | 44% | 58:5,6:15 |
| f-09 | FALLBACK_TEXT | 17% | 0:7 |
| f-10 | STRUCTURED | 44% | 5:10,0:15 |
| f-11 | STRUCTURED | 25% | 51:17 |
| f-12 | STRUCTURED | 31% | 0:21,2:21,40:3 |
| f-13 | STRUCTURED | 75% | 8:0,35:15,7:4 |
| f-14 | STRUCTURED | 29% | 59:21 |
| f-15 | STRUCTURED | 22% | 58:5 |
| f-16 | STRUCTURED | 75% | 39:2,15:2,5:11 |
| f-17 | FALLBACK_TEXT | 9% | 3:8 |
| f-18 | FALLBACK_TEXT | 13% | 5:21 |
| f-19 | REJECT | 0% |  |
| f-20 | STRUCTURED | 29% | 50:13 |

---
