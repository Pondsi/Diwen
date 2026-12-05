# ROUND267 状态

> 2026-12-05 | 扩展区释义「缺证据」复核（kDefinition 实测排除）+ P5 账本来源标签。三包发 8.31.0。

## 本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| kDefinition 持牌证据复核 | 只读审计：义阙字 11,300（主 116 + 扩展 11,184）对 Unihan `kDefinition` 的覆盖 | **72/11,300（0.6%）**——英文注不仅量上杯水车薪，且不能当「纯中文辞书释义」；**「缺证据」阻塞成立，问题关闭留档**（tmp/mimo-p1-work/audit-unihan-kdef.mjs 可复算） |
| P5 账本来源标签 | `recordNoiseEvent({source})` + `runNoiseLayers({eventSource})`；`noise-evolve` 按来源分组、**阈值判定只认 shadow/prod** | zh-noise-gate 13/13（新增 source 断言）；evolve 报告 bySource 分组正常，测试夹具不再混入阈值统计 |

## 调查过程（负面结果也是结果）

- 假设：字级基已用 Unihan 18.0（Unicode License），`kDefinition` 也许能给扩展区 11,184 个无义字当持牌证据（经 `import-licensed-meanings.mjs` 通道导入）。
- 实测：`l0-zh-chars.json` 的 `definitionEn` 对义阙字覆盖 72/11,300——kDefinition 对生僻扩展字本来就极稀疏（样例：㕽「a phonetic」、㜓「womanly」）。
- 结论：扩展区释义补满**仍然缺证据**。要补满只能引入新的持牌中文辞书源（如汉大全文授权）——工程通道（import-licensed-meanings）现成，缺的只是授权签字。

## 回归终态

run-all **720/0**；standalone **73/73**；publish-smoke 14/14。数据文件本轮零改动。

## 版本与发布

- 四 package **8.31.0**（recordNoiseEvent/runNoiseLayers 增量加 source 字段）
- `SCHEMA_VERSION = 1.4.0` 不变
