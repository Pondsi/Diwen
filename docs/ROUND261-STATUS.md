# ROUND261 状态

> 2026-12-05 | 数据侧收口：P1 语义审定尾批 55 义三族盲审清零（0 拦截）；概念合并候选清单产出；exportColumns 对照表进文档站；ROADMAP 过期数字校准。三包发 8.25.0（data.enc 重建）。

## 本轮背景

评审者授权：**Ollama 全部模型 + MiMo 自族**均可用于双族评审——此前「缺模型环境」的阻塞解除。核实后发现 ROADMAP 的 P1 旧数（余 67,353 义 / 修复队列 5,861）系 round221 前口径，早已过期；真实待收尾是 **55 条 pending**。

## 本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| P1 语义审定尾批 | 55 义三族盲审（gemma3:12b / qwen3:8b / mimo-v2.6-flash）→ consensus v6 升级 | 52 一致 + 2 超多数 + 1 补票 = **55/55 清零**；verified 215,122 义 / 213,900 面 |
| 概念合并候选清单 | `docs/SENSE-MERGE-CANDIDATES.md` + `scripts/qa/sense-merge-candidates.mjs`（可复现三子命令） | A 级机械 3 对定义全等 + B 级单族语义筛查 335 对（覆盖 910/950 多义面）；**只列候选不合并** |
| exportColumns 对照表 | `gen-api-docs` 新增「行键 ↔ 导出列对照」两表（48KB 文档站） | `api-docs` 7/7、`api-schema` 11/11 |
| ROADMAP 校准 | P1/P1.2 过期数字改为当前真相（67,353/5,861/42 句 → 清零口径；P1.2 标注 ±3pp 已达成） | fail-fast 脚本替换（CRLF 行尾教训已防） |

## 回归终态

- `node tests/run-all.js` → **720/0**；`node tests/run-standalone.mjs` → **72/72**（数据变更后全量重跑）
- 数据完整性 `integrity-v9.mjs` OK；诚实性 `verify-grounding-honest.mjs` OK
- consensus-v6 写入前自动备份 + SHA256（`tmp/mimo-p1-work/backup/verified-v5-2026-12-04T*`）

## 数据口径（当前真相）

- verified：**215,122 义 / 213,900 面**（全部 ≥2 非同族票，v5/v6 规则）；bulk content pending **0**
- 剔除台账 214 义（不变）；gold-draft 3,783 句 / 1,471 义面对（多义面 1,260）；holdout 116 冻结未动
- P1.2 ±3pp：round181 已达成（cluster CI ±2.81pp），本轮仅校准记载

## 版本与发布

- 四 package **8.25.0**（data.enc 重建，119 个数据文件加密；verified 新增 55 义入库）
- `SCHEMA_VERSION = 1.4.0` 不变（数据内容变更，响应形状零变化）
- 模型使用授权：Ollama 全部模型 + MiMo 族（本轮实耗 gemma3:12b、qwen3:8b、mimo-v2.6-flash）
