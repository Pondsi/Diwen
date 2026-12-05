# ROUND268 状态

> 2026-12-05 | 交接建议全量清查 → 补掉两项挂账：/stats dataQuality 披露（契约 1.5.0）+ 167 对 typed link 表。三包发 8.32.0。

## 交接建议清查（249–267 共 19 轮 §建议 逐项核对）

结论：**两项挂账**，本轮补掉；其余全部已闭环或有据不做：

| 挂账项 | 出处 | 处置 |
|---|---|---|
| 跨概念对 typed link 表 | round263 §六.3（可选） | ✅ 本轮：`data/zh-concept-links.json` |
| kDefinition 覆盖率 `/stats` 披露 | round267 §六.2（可选） | ✅ 本轮：`dataQuality.unihanKdefOnGaps` |

其余逐项核对结果：249 的四条（find 尾延迟/schemaVersion/pretty 默认/Pages）→ 250-251 轮全闭环；250-258 的工程建议（enum/nullable/OR/sort/游标/columns/分仓/徽章/同步/校验等）→ 253-259 轮全闭环；259-267 的数据与合并线（P1/P1.2/噪声四层/合并全链路/dsh/终裁）→ 261-267 轮全闭环；「不要重开」类条目持续有效。

## 本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| /stats 数据质量披露 | `dataQualityInfo()`（grounding.mjs，义阙判据复用 isGapSource 单源）→ `/stats.dataQuality.unihanKdefOnGaps` | covered=72 / total=11300 实测计算不写死；契约 **SCHEMA_VERSION 1.4.0→1.5.0**（加法字段，since: 1.5.0） |
| typed link 表 | `scripts/qa/concept-links.mjs` → `data/zh-concept-links.json`（167 对，CONCEPT-MERGE-DECISION §3「部分重叠类型化链接、不共享 ID」） | 双族（mimo-flash + qwen3:8b）同判定型 **35**（overlap 18 / narrower-a 14 / narrower-b 1 / distinct 2）；**132 分歧**如实留 uncertain + 双票面 |
| 契约测试 | api-schema 11→**12**（披露自洽：covered ≤ total、非负整数、带口径说明） | 生成链重跑（26 快照 / 220 字段 / 1.5.0） |

## 回归终态

run-all **720/0**；standalone **73/73**；api-schema 12/12、api-snapshot 7/7、api-docs 7/7；publish-smoke 14/14。

## 版本与发布

- 四 package **8.32.0**（data.enc 122 文件：含 zh-concept-links.json）
- **`SCHEMA_VERSION = 1.5.0`**（round259 后首次形状版本递增：加法披露字段，符合「新增字段递增次版本」策略）
