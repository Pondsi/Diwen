# 交接文档 · ROUND253 之后

> 写于 2026-12-04 | `/schema` 声明位、同轴多值「或」、`sort` 参数落地；三包已发 8.17.0
> 下一会话从这里继续，不要重跑构建链

## 一、当前状态一句话

服务能按同轴多值筛选（`class=甲,乙`）、能换四种排序（默认笔画序不变），`/schema` 把「可空 / 可缺 / 可数组 / 闭集」拆成四个机器可读的声明位；`diwen@8.17.0` 三包已上线并装包实测。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.17.0**，下游依赖 `diwen ^8.17.0`
- 契约版本：**`SCHEMA_VERSION = '1.2.0'`**
- 发布：`NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream`（本机包装 `tmp/mimo-p1-work/run-publish.mjs`）
- 重新生成顺序（改字段/参数后按此顺序）：`tests/api-snapshot.mjs --write` → `scripts/gen-response-schema.mjs` → `scripts/gen-api-docs.mjs` → 跑 `api-schema` / `api-docs` / `api-snapshot` 三个测试
- 三仓六处 ref 一致；Pages <https://pondsi.github.io/Diwen/>

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| `/schema` 声明位 | `src/api-spec.mjs` 的 `RESPONSE_FIELDS`（185 项）+ 生成器四条校验（null→nullable、absent→mayBeAbsent、array→mayBeArray、类型不符） | `api-schema` 7→9（含枚举取值采样 ≥40 点） |
| 同轴多值「或」 | `find-index.mjs` 的 `toList` / `considerAxis`（并集 + 补排序）；HTTP 逗号分隔；CLI 同 | `find-index` 15→17、`char-server` 19→20 |
| `sort` 参数 | `SORT_KEYS` / `ORDER_COMPARATORS` / `orderArray` / `candidates`；HTTP `sort=`；CLI `--sort` | 同上（含单调性、翻页、非法键） |
| 采集深度修正 | `SCHEMA_DEPTH = 3`（原来 2，漏掉 `endpoints[].params[]` 那一层） | 字段表 161 → 185 |

**回归终态**：run-all **720/0**、standalone **71/71**、find-index 17/17、char-server 20/20、api-schema 9/9、api-snapshot 7/7（21 份快照）、publish-smoke 11/11、api-docs 7/7、serve-perf 15/15、find-export 9/9，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 四、发布状态

`diwen@8.17.0` / `diwen-mcp@8.17.0` / `diwen-dsh@8.17.0` 均已在 npmjs 上（隔离目录装包实测通过）。npmmirror 一般几分钟内跟上，可按 `npm view <pkg> version --registry=https://registry.npmmirror.com` 自查。

## 五、下一会话的建议（按价值排序）

1. **`/find` 的 `fields=` 投影**。现在每行固定 17 个字段、`limit=500` 就有 113KB。允许 `fields=char,pinyin,meaning` 能直接把带宽砍一半以上，而且实现简单（slimFindChar 之后按白名单挑键）。注意列定义目前是 CLI/HTTP 共用的 `FIND_COLUMNS`，投影别把导出列也一起改了。
2. **`offset` 的替代：游标键**。`offset` 深翻页在非默认排序下仍要全表扫描（0.6ms 可接受，但语义上 offset 会随数据变动偏移）。返回 `nextCursor`（上一页最后一条的排序键）更稳，代价是契约要动。
3. **`meaning-first` 的判据显式化**。现在它内部用「来源层是否属于义阙集合」判断，与 `gap` 同一口径；如果将来 `gap` 的定义变了，两处必须一起改。可以把判据抽成一个共享函数并加一条断言。
4. **聚合的 `sort` 影响面**。目前 `groupBy` 的 `sort` 只影响 `sample` 的取样顺序，不影响分组排序（分组按 count 降序）。这条要写进契约 notes，否则有人会以为 `sort` 能改分组顺序。
5. **Pages 部署稳定性**。已加「artifact 可见性轮询 + 部署后 200 校验」，本轮部署一次通过。仍要记住：失败别点 Re-run（会重复 artifact），用 workflow_dispatch 或再推一次。

## 六、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| 跨轴布尔组合 | 分页/排序语义会失焦，只做同轴「或」+ 跨轴「且」 |
| `fields=` 投影 / 游标翻页 | 见第五节 1、2，本轮范围外 |
| 索引持久化 | round251 量测后否决（18.1ms / 冷启动 5.4%），证据 `docs/bench-index-persist.json` |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

## 七、这轮踩的坑

1. **`type: 'string|array'` 这种写法自己打自己的脸**。刚立的规矩是「类型里不许出现 `|`」，转头就想用 `|` 表达「单值是字符串、多值是数组」。正确做法是加 `mayBeArray` 布尔位——同一个信息，可解析。
2. **「声明可空却没观测到 null」是最容易顺手加的反向检查，但它是错的**。快照里的字恰好都有部首，不代表 `chars[].radical` 不可空。缺失观测只能证伪「一定非空」，不能证伪「可能为 null」。
3. **采集深度是个隐形契约**。深度 2 看着够用，结果 `/schema` 自述自己的参数表时整层丢失。加深度会牵出一批需要补说明的字段——这是好事，说明它在起作用。
4. **先切页再排序 = 游标错位**。多值并集与备用排序都会让候选集失去全局序，必须先排序再开窗。第一版我把排序放在开窗之后，测试里的「逐页拼接等于整段」立刻抓到。
5. **PowerShell 的 `node -e` 遇到中文与引号会拆参数**。这轮又浪费了两次；改文件一律用编辑工具，脚本落成 `.mjs` 再跑。
