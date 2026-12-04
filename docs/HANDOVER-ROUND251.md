# 交接文档 · ROUND251 之后

> 写于 2026-12-04 | ROADMAP P3 三条待办全部收口（两条落地、一条量测后否决），下游三包已重发
> 下一会话从这里继续，不要重跑构建链

## 一、当前状态一句话

`liushuSource` 进 HTTP、`/find` 有了按轴聚合、索引持久化量测后决定不做；`diwen@8.15.0` / `diwen-mcp@8.15.0` / `diwen-dsh@8.15.1` 三个包已在 npm 上线并做过真实安装实测，三仓六处与 Pages 全部同步。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：`package.json` / `packages/diwen` = **8.15.0**，`packages/diwen-mcp` = **8.15.0**，`packages/diwen-dsh` = **8.15.1**
- 发布脚本（不含 token，只含读取逻辑）：`tmp/mimo-p1-work/publish-npm.mjs --dir packages/<name>`
- 提交信息原文：`tmp/mimo-p1-work/msg-251.txt`
- 三仓六处 ref 一致；Pages 站点 <https://pondsi.github.io/Diwen/>

## 三、本轮做了什么（已完成，勿重做）

| 计划 | 交付物 | 测试 |
|---|---|---|
| ① `liushuSource` 进 HTTP | `src/server.mjs` 的 `PARAM_MAP`（参数名→筛选键统一映射）；`src/api-spec.mjs` 契约与 notes | `char-server` 15→18；3 份新快照 |
| ② 按轴聚合 | `src/find-index.mjs` 的 `pickCandidate` / `makeResidualFilter` / `GROUP_AXES` / `groupFindIndex`；`grounding.groupChars`；HTTP `groupBy=`；CLI `--group-by` | `find-index` 10→14 |
| ③ 索引持久化 | **否决**+证据：`scripts/bench-index-persist.mjs`、`docs/bench-index-persist.json` | 不入库，故无断言 |
| ④ 下游包对齐 + 打包修复 | mcp/dsh 依赖 `^8.15.0`、版本对齐核心；dsh `files` 补 `selftest.mjs` | `publish-smoke` 9→11（新增 README→tarball 反查） |

**回归终态**（全部在本提交内容上跑过）：

- `node tests/run-all.js` → **720 / 0**
- `node tests/run-standalone.mjs` → **70 / 70**
- `char-server` 18/18 · `find-index` 14/14 · `api-snapshot` 7/7（15 份快照）· `publish-smoke` 11/11 · `api-docs` 7/7 · `serve-perf` 15/15 · `find-export` 9/9
- 诚实性闸门 → OK；数据完整性 → OK；`typecheck` 跳过（本机无 tsc）
- 数据文件一个都没动

## 四、发布状态

| 包 | 版本 | registry | 装包实测 |
|---|---|---|---|
| `diwen` | 8.15.0 | latest | `liushuSource=shuowen-marker` → 1455；`radical=水&groupBy=liushu` → 1300/332/7；`groupBy=class` → 55,000 字 18 组 |
| `diwen-mcp` | 8.15.0 | latest | `PASS 45/45 checks` |
| `diwen-dsh` | 8.15.1 | latest | `ALL PASS` |

发版顺序有依赖：先发核心，再发两个下游（下游 `dependencies.diwen` 指 `^8.15.0`）。registry 同步大约 2–3 分钟，`npm view` 轮询确认后再验证装包。

**dsh 为什么是 8.15.1**：8.15.0 的 `files` 里漏了 `selftest.mjs`，而包内 README 让用户跑它。这是「文档承诺了包里没有的东西」，已修并加断言，版本号留痕。

## 五、压测基线（本轮重跑 `docs/bench-serve.json`）

并发 8、每场景 2000ms、5 轮取中位数、Node v24.22.2 / win32 x64、冷启动 333ms、索引建表另计 44.5ms：

| 场景 | QPS（5 轮极差） | P50 | P95 | P99 | 平均字节 |
|---|---|---|---|---|---|
| `char-hot` | 21,180（20,092–22,144） | 0.31 | 0.92 | 1.24 | 1,157 |
| `char-cold` | 14,329（12,240–15,456） | 0.43 | 1.40 | 1.75 | 1,159 |
| `find-hot` | 3,219（1,903–3,381） | 1.78 | 6.31 | 13.57 | 113,541 |
| `find-unique` | 10,722（9,454–11,864） | 0.55 | 1.71 | 2.27 | 20,654 |
| `find-group` | 20,344（18,620–20,865） | 0.32 | 1.00 | 1.33 | 472 |

**跨轮别比绝对值**：同一份代码 round250 测 `char-hot` 13,688、本轮 21,180（+55%），差异全是背景负载。可比的只有同批次内的相对关系。平均字节下降是真实的（默认已改紧凑 JSON）。

## 六、下一会话的建议（按价值排序）

1. **把聚合做成「可选保留行」**：现在 `groupBy` 与行互斥。真实需求常常是「18 组 + 每组的头 3 个字」。改动小（聚合时顺带收每组的 sample），但会改响应形状 → 记得同时递增 `SCHEMA_VERSION` 修订号并更新快照。
2. **`/char` 也加 `groupBy` 式的「可检索字段自述」**：`/char` 现在有 20 多个字段，字段名靠文档记。一个 `/schema` 端点（从 `api-spec` 生成每字段的类型与含义）能让客户端自校验，与已有的形状快照互补。
3. **`find` 的多轴 OR 查询**：现在多轴是 AND。索引的桶结构天然支持「任取几个桶做并集」，但要先想清楚排序与去重（同一记录可能落在多个桶）。别顺手做成分页不一致的实现。
4. **监控 `/health` 的 `findIndex.buildMs`**：目前 44.5ms 稳定。如果哪天跳变，说明数据形态变了（比如大量记录丢了 `strokes` 导致排序退化），这是个免费的健康信号。
5. **下游包发版顺序写进脚本**：现在是手工「核心 → mcp → dsh」，容易漏。可以给 `publish-npm.mjs` 加个 `--with-downstream` 依次发并等 registry 同步。

## 七、仍然没做的（诚实清单，别对外说成做了）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| 索引持久化 | 量测后否决：净省 18.1ms（冷启动 5.4%），首次多付 60.4ms，且引入缓存失效面。证据留档可复测 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL P1·P2·P4·P5 | ROADMAP P2「已设计未实现」，属设计与数据工作 |
| 扩展区释义补满 | 五源交叉验证确无释义（11,184 字），任何 100% 都是捏造 |
| 义类表外部专家复核 | 无第三方复核 |
| 假借率精确值 | 仍只有区间 **[0.85%, 21.70%]** |
| 六书准确率 100% | 结构规则层 65.63%，说文直读层 1,455 字；API 现在可按来源层筛开，但两条轨道仍不可合并宣传 |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求；一旦要做，必须与索引失效一起设计 |

## 八、这轮踩的坑

1. **包内 README 与 `files` 字段是两份互相不知道的真相**。`diwen-dsh` 让用户跑一个没打进去的文件，测试全绿也照样翻车——只有把包真的装一遍才会发现。现在 `publish-smoke` 从 README 反查 tarball，这条漏洞补上了。
2. **`npm view` 的 dist-tags 与 versions 是两个同步节奏**。8.15.1 是先在 `versions` 里出现、`latest` 仍指向 8.15.0；按 `@latest` 装会拿到旧包。发版验证要按**确切版本号**装，或轮询 `versions` 而不是 `dist-tags`。
3. **PowerShell 里 `node -e "..."` 带引号和中文极易被拆成多个参数**，这轮又踩了两次。改文件一律走 edit/write 工具，别在 shell 里做字符串替换。
