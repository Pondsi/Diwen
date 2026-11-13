# 迪文留出集评测报告（基线）

> 映射器：词典最长匹配基线（确定性、零模型调用）。
> 用途：量化词表覆盖率与映射上限，不代表迪文最终映射质量。

| 指标 | 值 |
|---|---|
| 用例数 | 19 |
| 词根 micro precision | 97.6% |
| 词根 micro recall | 100.0% |
| 词根 micro F1 | 98.8% |
| 词根集合完全命中 | 18/19（94.7%） |
| 三态判定正确 | 18/19（94.7%） |
| 期望词根未登记 | 0 |

## 分领域

| 领域 | 用例 | 完全命中 | 三态正确 | 平均覆盖率 |
|---|---|---|---|---|
| agent | 3 | 3 | 3 | 60.5% |
| medical | 1 | 1 | 1 | 50.0% |
| legal | 2 | 2 | 2 | 83.4% |
| engineering | 2 | 2 | 2 | 87.5% |
| speech | 1 | 1 | 1 | 100.0% |
| perception | 2 | 2 | 2 | 87.5% |
| causation | 1 | 1 | 1 | 100.0% |
| negative | 2 | 2 | 2 | 0.0% |
| natural | 5 | 4 | 4 | 7.8% |

## 逐条

| id | 领域 | 状态 | 期望 | 覆盖率 | 完全命中 |
|---|---|---|---|---|---|
| h-01 | agent | STRUCTURED | STRUCTURED | 61.5% | ✓ |
| h-02 | agent | STRUCTURED | STRUCTURED | 60.0% | ✓ |
| h-03 | medical | STRUCTURED | STRUCTURED | 50.0% | ✓ |
| h-04 | legal | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| h-05 | legal | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| h-06 | engineering | STRUCTURED | STRUCTURED | 75.0% | ✓ |
| h-07 | agent | STRUCTURED | STRUCTURED | 60.0% | ✓ |
| h-08 | speech | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| h-09 | engineering | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| h-10 | perception | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| h-11 | perception | STRUCTURED | STRUCTURED | 75.0% | ✓ |
| h-12 | causation | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| h-neg-01 | negative | REJECT | REJECT | 0.0% | ✓ |
| h-neg-02 | negative | REJECT | REJECT | 0.0% | ✓ |
| h-nat-01 | natural | REJECT | REJECT | 0.0% | ✓ |
| h-nat-02 | natural | REJECT | REJECT | 0.0% | ✓ |
| h-nat-03 | natural | REJECT | REJECT | 0.0% | ✓ |
| h-nat-04 | natural | STRUCTURED | REJECT | 16.7% | ✗ |
| h-nat-05 | natural | STRUCTURED | STRUCTURED | 22.2% | ✓ |
