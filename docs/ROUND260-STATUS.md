# ROUND260 状态

> 2026-12-04 | 收掉 round259 交接文档 §六 的全部可执行建议：`/schema` 字段分组（usedIn）+ 行键↔导出列换算表（exportColumns）+ 性能基线复测。三包发 8.24.0。

## 本轮交付

| 项 | 交付物 | 测试 |
|---|---|---|
| `/schema` 字段按端点分组 | `fields[].usedIn`：实测快照观测到该字段的端点路径模板清单（与 `endpoints[].path` 同键） | `api-schema` 9→11 项（第 10 项独立复算 usedIn） |
| 行键↔导出列换算表 | `/schema` 顶层 `exportColumns`：`columns[]`（列名/表头/from 路径）+ `rowToColumns[]`（行键→列名，空数组=无导出列） | `api-schema` 第 11 项：与 `FIND_COLUMNS` 逐列核对；`find-export` 14→15 项（from↔get 一致性） |
| 性能基线复测 | `docs/bench-serve-2026-12.json`（保留 round253 的 `docs/bench-serve.json` 不覆盖） | 3 轮取中位数，无测试依赖数字本身 |

设计要点：

- **usedIn 是下界**：只记录「快照观测到」的端点，没被快照盖住的端点也可能返回该字段。空数组表示只出现在无法归属端点的响应里（如任意未知路径的 404 体的 `see`）。
- **exportColumns 只有一个事实来源**：`src/find-view.mjs` 的 `FIND_COLUMNS[].from`（如 `class` ← `semanticClass.class`）。生成器只做反向归并，测试用两种实现（`split[0]` vs `startsWith`）互证，并有篡改检出的反向验证。
- **SCHEMA_VERSION 仍为 1.4.0**：两项都是 `/schema` 自述的描述性元数据，不动数据端点的响应形状（沿用 round259 对 `since` 的裁定）。npm 包版本升 8.24.0。

## 回归终态

- `node tests/run-all.js` → **720/0**
- `node tests/run-standalone.mjs` → **72/72**（api-schema 11、find-export 15、其余不变）
- 诚实性闸门 `verify-grounding-honest.mjs` OK；数据完整性 `integrity-v9.mjs` OK；**data/ 未改动**
- `gen-response-schema --check` 同步；`api-snapshot` 26 份快照（仅 `schema.json` 因新键更新）

## 性能基线（2026-12-04，中位数）

| 场景 | QPS | P95 | 备注 |
|---|---|---|---|
| char-hot | 22,446 | 0.55ms | 全命中缓存 |
| char-cold | 15,576 | 0.94ms | |
| find-hot | 3,698 | 5.18ms | 响应体 ~111KB |
| find-unique | 12,059 | — | |
| find-group | 21,985 | — | |
| find-sorted | 9,144 | — | |
| find-multi | 8,824 | — | |

冷启动 327.5ms（含读 51MB 释义表），倒排索引建表 40.1ms。
**绝对值跨会话不可比**（同代码后台负载差异可达 ±55%）；本表只作为当次基线留档，不作历史对比结论。

## 版本与发布

- 四个 package.json 全部 **8.24.0**，下游 `dependencies.diwen` = `^8.24.0`
- 契约版本 `SCHEMA_VERSION = 1.4.0` 不变
- 发布：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`（自动同步 dsh 仓）
