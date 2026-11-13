# 迪文真实映射评测报告（基线）

> 映射器：词典最长匹配基线（确定性、零模型调用）。
> 用途：量化词表覆盖率与映射上限，不代表迪文最终映射质量。

| 指标 | 值 |
|---|---|
| 用例数 | 65 |
| 词根 micro precision | 92.6% |
| 词根 micro recall | 100.0% |
| 词根 micro F1 | 96.2% |
| 词根集合完全命中 | 54/65（83.1%） |
| 三态判定正确 | 64/65（98.5%） |
| 期望词根未登记 | 0 |

## 分领域

| 领域 | 用例 | 完全命中 | 三态正确 | 平均覆盖率 |
|---|---|---|---|---|
| agent | 12 | 8 | 12 | 69.1% |
| medical | 9 | 6 | 9 | 61.3% |
| legal | 10 | 9 | 10 | 59.9% |
| engineering | 10 | 9 | 10 | 67.4% |
| perception | 6 | 6 | 6 | 74.4% |
| speech | 4 | 3 | 4 | 65.9% |
| causation | 4 | 4 | 4 | 95.0% |
| negative | 10 | 9 | 9 | 1.4% |

## 逐条

| id | 领域 | 状态 | 期望 | 覆盖率 | 完全命中 |
|---|---|---|---|---|---|
| ag-01 | agent | STRUCTURED | STRUCTURED | 75.0% | ✗ |
| ag-02 | agent | STRUCTURED | STRUCTURED | 53.8% | ✗ |
| ag-03 | agent | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| ag-04 | agent | STRUCTURED | STRUCTURED | 58.3% | ✗ |
| ag-05 | agent | STRUCTURED | STRUCTURED | 75.0% | ✓ |
| ag-06 | agent | STRUCTURED | STRUCTURED | 44.4% | ✓ |
| med-01 | medical | STRUCTURED | STRUCTURED | 38.5% | ✗ |
| med-02 | medical | STRUCTURED | STRUCTURED | 60.0% | ✗ |
| med-03 | medical | STRUCTURED | STRUCTURED | 33.3% | ✓ |
| med-04 | medical | STRUCTURED | STRUCTURED | 60.0% | ✓ |
| law-01 | legal | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| law-02 | legal | STRUCTURED | STRUCTURED | 55.6% | ✗ |
| law-03 | legal | STRUCTURED | STRUCTURED | 45.5% | ✓ |
| law-04 | legal | STRUCTURED | STRUCTURED | 28.6% | ✓ |
| law-05 | legal | STRUCTURED | STRUCTURED | 50.0% | ✓ |
| eng-01 | engineering | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| eng-02 | engineering | STRUCTURED | STRUCTURED | 57.1% | ✓ |
| eng-03 | engineering | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| eng-04 | engineering | STRUCTURED | STRUCTURED | 71.4% | ✗ |
| eng-05 | engineering | STRUCTURED | STRUCTURED | 40.0% | ✓ |
| per-01 | perception | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| per-02 | perception | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| sp-01 | speech | STRUCTURED | STRUCTURED | 50.0% | ✓ |
| cau-01 | causation | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| neg-01 | negative | FALLBACK_TEXT | REJECT | 14.3% | ✗ |
| neg-02 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-03 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-04 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-05 | negative | REJECT | REJECT | 0.0% | ✓ |
| ag-07 | agent | STRUCTURED | STRUCTURED | 100.0% | ✗ |
| ag-08 | agent | STRUCTURED | STRUCTURED | 44.4% | ✓ |
| ag-09 | agent | STRUCTURED | STRUCTURED | 88.9% | ✓ |
| ag-10 | agent | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| ag-11 | agent | STRUCTURED | STRUCTURED | 88.9% | ✓ |
| ag-12 | agent | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| med-05 | medical | STRUCTURED | STRUCTURED | 87.5% | ✗ |
| med-06 | medical | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| med-07 | medical | STRUCTURED | STRUCTURED | 50.0% | ✓ |
| med-08 | medical | STRUCTURED | STRUCTURED | 55.6% | ✓ |
| med-09 | medical | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| law-06 | legal | STRUCTURED | STRUCTURED | 44.4% | ✓ |
| law-07 | legal | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| law-08 | legal | STRUCTURED | STRUCTURED | 88.9% | ✓ |
| law-09 | legal | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| law-10 | legal | STRUCTURED | STRUCTURED | 85.7% | ✓ |
| eng-06 | engineering | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| eng-07 | engineering | STRUCTURED | STRUCTURED | 88.9% | ✓ |
| eng-08 | engineering | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| eng-09 | engineering | STRUCTURED | STRUCTURED | 50.0% | ✓ |
| eng-10 | engineering | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| per-03 | perception | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| per-04 | perception | STRUCTURED | STRUCTURED | 85.7% | ✓ |
| per-05 | perception | STRUCTURED | STRUCTURED | 75.0% | ✓ |
| per-06 | perception | STRUCTURED | STRUCTURED | 85.7% | ✓ |
| sp-02 | speech | STRUCTURED | STRUCTURED | 66.7% | ✗ |
| sp-03 | speech | STRUCTURED | STRUCTURED | 66.7% | ✓ |
| sp-04 | speech | STRUCTURED | STRUCTURED | 80.0% | ✓ |
| cau-02 | causation | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| cau-03 | causation | STRUCTURED | STRUCTURED | 100.0% | ✓ |
| cau-04 | causation | STRUCTURED | STRUCTURED | 80.0% | ✓ |
| neg-06 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-07 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-08 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-09 | negative | REJECT | REJECT | 0.0% | ✓ |
| neg-10 | negative | REJECT | REJECT | 0.0% | ✓ |
