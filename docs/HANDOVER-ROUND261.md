# 交接文档 · ROUND261 之后

> 写于 2026-12-05 | 数据侧收口（P1 清零 + P1.2 已达成 + 合并候选清单）+ 工程尾巴（exportColumns 对照表）；三包发 8.25.0
> 下一会话从这里继续。**计划内任务已收口**——剩余项全部有「明确不做 / 缺前提 / 已达成」依据

## 一、当前状态一句话

P1 语义审定队列清零（尾批 55 义三族盲审全过），P1.2 ±3pp 早已达成（round181），概念合并候选清单已出且明确不合并；`diwen@8.25.0` 三包已上线（data.enc 重建，verified 215,122 义）。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.25.0**，下游 `dependencies.diwen` = `^8.25.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'` 不变（本轮只动数据内容与文档，响应形状零变化）
- **推送方式**：`origin`/`gitee` 用 `git push <remote> main delivery`；**`dsh` 只能走 `scripts/sync-dsh-repo.mjs`**（发版流程会自动跑）
- 发版一条命令：`NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream`（本地：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`）
- **数据变更纪律**：consensus-v6 写入前自动备份 + SHA256；改 data/ 前必须确认备份（见 tmp/mimo-p1-work/backup/）

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| P1 尾批 55 义 | gemma3:12b + qwen3:8b + mimo-v2.6-flash 三族盲审（review-pass.mjs / tail55-mimo.mjs）→ consensus-v6 升级 55/55 | 写入后 run-all 720/0 + standalone 72/72 + integrity OK |
| 概念合并候选清单 | `docs/SENSE-MERGE-CANDIDATES.md`（A 级 3 对 + B 级 335 对，覆盖 910/950 多义面）+ `scripts/qa/sense-merge-candidates.mjs` | 只读分析，零数据变更 |
| exportColumns 对照表 | `scripts/gen-api-docs.mjs` 新增两表（行键↔导出列），文档站 43.9→48.0KB | api-docs 7/7 |
| ROADMAP 校准 | P1/P1.2 过期数字（67,353/5,861/42 句）改为当前真相 | fail-fast 锚点替换 |

**回归终态**：run-all **720/0**、standalone **72/72**、integrity OK、grounding honest OK、publish-smoke 14/14、dsh-docs 9/9。

## 四、发布状态

`diwen@8.25.0` / `diwen-mcp@8.25.0` / `diwen-dsh@8.25.0` 均在 npmjs；data.enc 重建（119 个数据文件，verified 215,122 义入库）；dsh 仓自动同步（徽章 v8.25.0）。

## 五、计划收口依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言独立映射 | 不做 | 用户明确排除 |
| S1–S6 优美渲染 | 存档 | 2026-11-21 主人令「不作为路线图承诺」 |
| 概念链接 overlay / 跨语言合并 | 不做 | 公理⑤前置未满足（仅中文活跃） |
| 噪声 NL P1/P2/P4/P5 | 缺前提 | 需外部模型权重（pycorrector/MacBERT4CSC、Erlangshen、SummaC），「按需立项」 |
| 索引持久化 | 已否决 | round251 量测（净省 18.1ms / 冷启动 5.4%） |
| 缓存/索引失效设计 | 无需求 | 数据静态 |
| P1 语义审定 | ✅ 清零 | round261 尾批三族盲审 55/55（本会话） |
| 修复队列重投 | ✅ 清零 | round221 收尾 + round261 共识重算 repairedWaiting=0 |
| P1.2 gold ±3pp | ✅ 已达成 | round181：cluster CI ±2.81pp，产品 ±3.07pp（docs/DIWEN-ZH-USABILITY-PROOF.md） |
| 概念合并候选清单 | ✅ 已出 | docs/SENSE-MERGE-CANDIDATES.md（候选而已，不合并） |
| 扩展区释义补满 / 义类表外核 / 假借率 / 六书 100% | 缺前提 | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机再验证 | 待环境 | 本机 dsh CLI 不在 PATH（F:\DeepSeek Harness 源码仓在，README 记录曾验证过；再验证需构建/安装 dsh） |
| 游标热更新验证 | 无新状态 | 与已测场景同构（索引落盘已否决） |

## 六、下一会话的建议（按价值排序）

1. **合并候选清单双族复筛**：B 级 335 对目前是 mimo-v2.6-flash 单族筛查（已知可能过度敏感）。用 gemma3:12b 复筛取交集可显著提纯；再按 CONCEPT-MERGE-DECISION 走「双族裁定 + 主人批准」才会真正合并（本轮一个都没合）。
2. **模型策略升级**：本会话证实 Ollama 全家（gemma3:12b / qwen3:8b / qwen3.8-27b / d3:4b 等 30+ 模型）+ MiMo 族（api.xiaomimimo.com，mimo-v2.6-flash）都可用。噪声 NL 的 P1/P2/P4/P5 若把「外部权重」放宽为「本地任意模型」，可以从「缺前提」转为可立项——请主人裁定是否放宽口径。
3. **dsh 真机再验证**：`F:\DeepSeek Harness` 源码仓在本机；若把其构建产物加入 PATH，可跑 `diwen-dsh@8.25.0` 安装/调用冒烟（README 记录过 headless 验证通过，但那是旧版本）。
4. **不要重开已否决项**：索引持久化、缓存失效、跨语言合并、优美渲染都有书面依据；改判请明示。

## 七、这轮踩的坑

1. **ROADMAP 的进度数字会烂掉**：「余 67,353 义」这种单点数字写进路线图后无人更新，三个版本交接文档都照抄，直到直接数数据才发现 pending 只剩 55。以后路线图记进度要么带「截至某轮」的戳，要么指向可重算的脚本（本轮的 `tmp/mimo-p1-work/left4458.mjs` / `audit-p1-panel.mjs` 就是为此写的）。
2. **`verifiedBy` 双形态污染**：21.5 万义里有 19.3 万条 `verifiedBy` 被写成字符串 `"fam:verdict,fam:verdict"` 而非对象，`Object.keys()` 拿到的是字符下标，票数统计直接失真（单族/双族分布全错）。审计脚本必须两种形态都吃。根因是早期合并脚本 stringify 后写回；已在本轮审计脚本里兼容，但数据本体未动（动它要另立项）。
3. **后台进程能活，但要自证进度**：`Start-Process` 拉起的扫描进程被工具层报 kill 但实际活着——判断后台任务死活要看它的增量产物（processed 计数）而不是进程表；失败批不要标记 done，否则断点续跑会永远跳过它们。
