# ROUND258 状态报告

> 2026-12-04 | 交接文档剩下的可执行项全部落地；P2 三项经查证均不实施（各有明确依据）
> `diwen@8.22.0` / `diwen-mcp@8.22.0` / `diwen-dsh@8.22.0` 三包已发

## 一、本轮三项

| 项（HANDOVER-ROUND257 §6） | 结果 |
|---|---|
| ① sync 并入发版流程 | ✅ `publish-npm.mjs --with-downstream` 发完 npm 自动同步 dsh 仓（`--no-dsh-sync` 可跳过） |
| ② `/schema` 剩余枚举补全 | ✅ 枚举 14 → 21，字段 185 → 204（含 composition/phoneticCandidate 子字段） |
| ③ dsh 仓历史清理 | ✅ 根提交 `37eee9a` + force-push，历史从插件内容开始 |

## 二、`/schema` 枚举补全：顺带修了一个「混合形状丢子字段」的缺陷

**补枚举**：`composition.confidence`、`phoneticCandidate.method`（3 种推断方法）、`phoneticCandidate.confidence`、`chars[].liushuFinal.from`（3 条轨道）等，枚举字段 14 → 21。

**顺带修的真缺陷**：数组元素「有的是对象、有的是 null」时，形状合并器塌成 `mixed`，walker 就不再下钻——`chars[].composition.confidence` 这类**行级子字段全丢**（字段表 185 → 204 就是它们回来了）。修法：`null`+对象 合并成「对象形状 + `alt` 可空标记」，walker 认 `alt` 补记类型后继续下钻。

这个缺陷有两个观察点值得记：
1. 它只在**同一次响应里对象与 null 混着**时出现——`/char/水` 的 composition 恒为 null，`/char/个` 恒为对象，两者各自合并都是干净的；只有 `/find` 里 6 行有的有构形有的没有，才塌成 `mixed`。
2. 采样也帮了倒忙：只采「水」这类字，子字段就永远进不了快照。补了 `char-full`（/char/个，字段最全）与 `find-row-full`（/find?radical=丨&limit=6）两个快照。

## 三、sync 并入发版

以前 `sync-dsh-repo.mjs` 是手动步骤——发完 npm 忘跑一次，GitHub 仓就还是旧 package.json。现在 `publish-npm.mjs --with-downstream` 的收尾会自动跑它（同步失败则报错退出，因为「npm 新版 + GitHub 旧版」本身就是不一致）。`--no-dsh-sync` 可跳过。

本轮实测：发布 8.22.0 三包后自动同步，dsh 仓 package.json 同步到 8.22.0。

## 四、dsh 仓历史清理

历史里此前残留着旧的 Diwen 全量内容（700+ 提交，含 55,000 字数据文档）。现在换成**无父根提交** `37eee9a`（只有插件内容），旧历史在 GitHub 上不再可达。

- 做法：`scripts/sync-dsh-repo.mjs --fresh-history`——`git write-tree` + `git commit-tree` 造根提交，`git push --force`。
- **不可逆**：已 clone 的人无法 pull；旧历史在 dsh 仓不可达（主仓 `origin`/`gitee` 仍保留全部内容与历史）。
- 此后的同步仍是普通提交（在根提交之上追加），不需要每次都 force。

## 五、P2 三项：查证后均不实施（各有明确依据）

这轮前先核了「已设计未实现」的几项是不是真该做，结果是都不能做：

| 项 | 依据 | 结论 |
|---|---|---|
| S1–S6 优美渲染 | 文档原文：「**2026-11-21 主人令：存档备用，暂不进行句级优美渲染改造；不作为当前路线图承诺**」 | 主人令存档，不做 |
| 概念链接 overlay / 跨语言合并 | 文档原文：「**不立即执行任何跨语言合并（当前仅中文活跃，公理⑤前置未满足）**」 | 25 语言被排除 ⇒ 前提永远不成立，做不了 |
| 噪声 NL 的 P1/P2/P4/P5 | 文档自带「9.2 为什么暂缓：五个实际原因」；P1/P2/P4/P5 需要 pycorrector/MacBERT4CSC/Erlangshen/SummaC 等外部模型权重 | 需外部模型，且文档明确「实施按需立项」 |

P0 符号矛盾门、L1/L2/L3 已是实现状态（文档标注 ✅），不在待办内。

## 六、回归与发布

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | **720 / 0** |
| `tests/run-standalone.mjs` | **72 / 72** |
| `tests/api-schema.mjs` | 9 / 9（204 字段，21 枚举） |
| `tests/api-snapshot.mjs` | 7 / 7（26 份快照，24 → 26） |
| `tests/api-docs.mjs` | 7 / 7 |
| `tests/publish-smoke.mjs` | 14 / 14 |
| 其余（dsh-docs 8、find-index 26、char-server 24、find-export 12、serve-perf 15） | 全绿 |
| 诚实性闸门 / 数据完整性 | OK / OK |

数据文件一个都没动。

| 包 | 版本 | 备注 |
|---|---|---|
| `diwen` | **8.22.0** | `/schema` 204 字段 / 21 枚举 |
| `diwen-mcp` | **8.22.0** | — |
| `diwen-dsh` | **8.22.0** | 同步自动完成（发版流程内） |

dsh 仓：根提交 `37eee9a`，站点 200 / 7,813B。

## 七、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| S1–S6 优美渲染 | 主人令存档（2026-11-21），不作为路线图承诺 |
| 概念链接 overlay | 公理⑤前置未满足（仅中文活跃），被 25 语言排除锁死 |
| 噪声 NL P1/P2/P4/P5 | 需外部模型权重（pycorrector/Erlangshen/SummaC…），设计文档明确「按需立项」 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

`semanticApproval=false` 全程恒成立。
