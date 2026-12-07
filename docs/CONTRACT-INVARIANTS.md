# 契约不变式清单（CONTRACT-INVARIANTS）

> round273（P7，IntentLang 审计桥思路）。这些是机器可判定的不变量：CI 断言（`tests/contract-audit.mjs`）+ 生成链 fail-fast 双重把关。**不是语义判断，是结构事实。**

## 一、审计桥完备性（哪条规格都有实现，哪条实现都有规格）

| 不变量 | 判据 | 断言 |
|---|---|---|
| 无孤儿字段 | 每个导出字段都有规格条目 | `RESPONSE_SCHEMA.fields` 无 `usedIn` 为空的字段（`see` 是 404 兜底提示，白名单并写明理由） |
| 无死规格 | 每条规格条目都有实现 | 规格键要么在字段表内，要么其块以已发布路径出现（如 `compositions` → `main.compositions`），要么属请求侧元数据命名空间（`params[]`，单独排除并写明理由） |
| 版本只升不降 | 字段 `since` 不得高于当前契约版本 | 全部字段的 `since` ≤ `SCHEMA_VERSION`（semver 字典序） |

## 二、结构不变式（披露自洽、版本一致、规模一致）

| 不变量 | 判据 | 断言 |
|---|---|---|
| 披露自洽 | `covered ≤ total` | `/stats` 的 `dataQuality.unihanKdefOnGaps.covered ≤ total` |
| semanticApproval 恒假 | 机械共识 ≠ 语义批准 | `/stats` 的 `semanticApproval === false` |
| 硬检查全过 | 一致性向量不得被软指标补偿 | `conformance.allHardPass === true`（硬项任一 false 即 false） |
| 版本一致 | 响应头与响应体同版本 | `x-schema-version` 头 === 响应体 `schemaVersion` === `SCHEMA_VERSION` |
| 规模一致 | Merkle 叶数 = 概念数 | `/merkle.leafCount === merkle-manifest.leafCount`；根哈希一致 |
| ID 连续 | 叶序 = id 升序连续 1..N | `/receipt/1` 与 `/receipt/N` 均 200 且 `index = id − 1`；`/receipt/0` → 404 |
| 导出列有据 | 每列有 key 与取值路径 | `exportColumns.columns` 每项有 `key` 与 `from` |
| 端点有快照 | 契约端点不得静默漂移 | `ENDPOINTS` 每项被至少一份形状快照覆盖 |

## 三、合并图不变式（P4，UAL TRS 思路）

见 `tests/merge-graph.mjs`：桩的目标必须是存活概念（不指向桩、不指向断链）；合并图无环；两种应用顺序下 `resolveConcept` 一致（合流性）；词形不动（缺陷 #111）。

## 四、诚实边界

- 不变量只能证明「结构自洽」，不能证明「语义正确」——语义正确性由 gold/holdout 与人工队列负责。
- `params[]` 属请求侧元数据命名空间，审计桥按命名空间排除并写明理由（不假装它也是响应字段）。
- 块级字段（`semanticAnchor.*`、`compositions.*`、`liushu.*`）的规格条目以「块可达」判据视为已实现：块以已发布路径出现（如 `main.compositions`），子条目在该块内。**这是一个已知的粒度缺口**：生成字段表把端点对象当叶子，未展开子字段；展开会让字段表膨胀数百条并影响文档生成，暂以块级判据 + 本文档记录的方式处理。
