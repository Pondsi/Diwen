# 迪文真实映射评测报告（基线）

> 映射器：词典最长匹配基线（确定性、零模型调用）。
> 用途：量化词表覆盖率与映射上限，不代表迪文最终映射质量。

| 指标 | 值 |
|---|---|
| 用例数 | 29 |
| 词根 micro precision | 98.3% |
| 词根 micro recall | 100.0% |
| 词根 micro F1 | 99.2% |
| 词根集合完全命中 | 28/29（96.5%） |
| 三态判定正确 | 29/29（100.0%） |
| 期望词根未登记 | 0 |

## 分领域

| 领域 | 用例 | 完全命中 | 三态正确 | 平均覆盖率 |
|---|---|---|---|---|
| agent | 6 | 6 | 6 | 55.4% |
| medical | 4 | 3 | 4 | 43.1% |
| legal | 5 | 5 | 5 | 47.0% |
| engineering | 5 | 5 | 5 | 57.5% |
| perception | 2 | 2 | 2 | 61.2% |
| speech | 1 | 1 | 1 | 50.0% |
| causation | 1 | 1 | 1 | 100.0% |
| negative | 5 | 5 | 5 | 0.0% |

## 逐条

| id | 领域 | 状态 | 期望 | 覆盖率 | 完全命中 |
|---|---|---|---|---|---|
| ag-01 | agent | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| ag-02 | agent | STRUCTURED | STRUCTURED | 46.2% | ✓ |
| ag-03 | agent | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| ag-04 | agent | STRUCTURED | STRUCTURED | 33.3% | ✓ |
| ag-05 | agent | STRUCTURED | STRUCTURED | 75.0% | ✓ |
| ag-06 | agent | STRUCTURED | STRUCTURED | 44.4% | ✓ |
| med-01 | medical | STRUCTURED | STRUCTURED | 30.8% | ✓ |
| med-02 | medical | STRUCTURED | STRUCTURED | 40.0% | ✓ |
| med-03 | medical | STRUCTURED | STRUCTURED | 41.7% | ✗ |
| med-04 | medical | STRUCTURED | STRUCTURED | 60.0% | ✓ |
| law-01 | legal | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| law-02 | legal | STRUCTURED | STRUCTURED | 44.4% | ✓ |
| law-03 | legal | STRUCTURED | STRUCTURED | 45.5% | ✓ |
| law-04 | legal | STRUCTURED | STRUCTURED | 28.6% | ✓ |
| law-05 | legal | STRUCTURED | STRUCTURED | 50.0% | ✓ |
| eng-01 | engineering | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| eng-02 | engineering | STRUCTURED | STRUCTURED | 57.1% | ✓ |
| eng-03 | engineering | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| eng-04 | engineering | STRUCTURED | STRUCTURED | 57.1% | ✓ |
| eng-05 | engineering | STRUCTURED | STRUCTURED | 40.0% | ✓ |
| per-01 | perception | STRUCTURED | STRUCTURED | 55.6% | ✓ |
| per-02 | perception | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| sp-01 | speech | STRUCTURED | STRUCTURED | 50.0% | ✓ |
| cau-01 | causation | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| neg-01 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-02 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-03 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-04 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-05 | negative | REJECT | REJECT | 0.0% | ✓ |
