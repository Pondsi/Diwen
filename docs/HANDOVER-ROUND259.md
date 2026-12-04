# 交接文档 · ROUND259 之后

> 写于 2026-12-04 | 交接文档剩下的建议全部落地；三包已发 8.23.0
> 下一会话从这里继续。**工程侧的可执行计划已基本收口**——剩下的都是有明确依据不做的项

## 一、当前状态一句话

`/schema` 的每个字段都有引入版本（客户端可判最低兼容）；导出能裁列；dsh 文档站带版本徽章且生成顺序不会再错；`diwen@8.23.0` 三包已上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.23.0**，下游 `dependencies.diwen` = `^8.23.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'`（`since` 是描述性字段，不动形状版本）
- **推送方式**：`origin`/`gitee` 用 `git push <remote> main delivery`；**`dsh` 只能走 `scripts/sync-dsh-repo.mjs`**（发版流程会自动跑）
- 发版一条命令：`NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| `/schema` `since` | `RESPONSE_FIELDS` 加 `since`（6 个非初版字段）；生成器输出 | `api-schema` 9/9（205 字段全带 since） |
| `columns=` 导出裁剪 | `serializeRows` 支持列子集；HTTP + CLI；与 `fields` 互斥 | `find-export` 12→14、`char-server` 24→25 |
| dsh 版本徽章 | `gen-dsh-docs` 从 `package.json` 读版本；sync 先跑 gen | `dsh-docs` 8→9 |
| sync 正向校验 | 11 个必需文件 + package.json name 校验 | 发版流程实测通过 |

**回归终态**：run-all **720/0**、standalone **72/72**、find-export 14/14、char-server 25/25、dsh-docs 9/9、api-schema 9/9、api-snapshot 7/7（26 份）、api-docs 7/7、publish-smoke 14/14、find-index 26/26、serve-perf 15/15，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 四、发布状态

`diwen@8.23.0` / `diwen-mcp@8.23.0` / `diwen-dsh@8.23.0` 均在 npmjs；dsh 仓自动同步（徽章 v8.23.0、自检 11 文件齐全）。

## 五、工程侧计划基本收口

逐条清点 ROADMAP 与历轮交接文档，**可执行的工程项已做完**。剩下的都在「有明确依据不做」或「缺前提」清单里：

| 项 | 依据 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| S1–S6 优美渲染 | 2026-11-21 主人令存档，不作为路线图承诺 |
| 概念链接 overlay | 公理⑤前置未满足（仅中文活跃） |
| 噪声 NL P1/P2/P4/P5 | 需外部模型权重，设计文档「按需立项」 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 缓存失效与索引失效 | 数据静态，暂无需求 |
| P1 语义审定 / P1.2 gold 重建 | 需模型投票（qwen3:8b + mimo 双族复审），本环境无模型可用 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

## 六、下一会话的建议（按价值排序）

1. **数据侧推进才是真正的下一步**：P1 语义审定余 67,353 义、P1.2 gold 重建到 792 对——这些需要模型投票（ollama qwen3:8b + mimo 双族），本环境跑不了。若要推进，先给环境配上可用的本地/云端模型。
2. **`/schema` 的字段分组**：205 个字段现在是平铺列表。按端点分组（或标 `usedIn: ['/char','/find']`）会更好读——但这属于展示层优化，不影响正确性。
3. **`columns` 与 `fields` 的自动换算**：用户可能想「我要 JSON 里的 meaning 和 semanticClass，导出时就要 meaning 和 class 两列」。可以在 `/schema` 里加一张「行键 → 导出列」映射表，客户端自己换算。
4. **游标在真实热更新下的验证**（仍是遗留）：合成索引与真数据重建都验过；「进程重启 + 数据变更」这个组合严格说是同一场景，除非将来索引落盘（当前已否决），否则没有新状态可测。
5. **性能基线复测**：`docs/bench-serve.json` 是 round253 的（含 find-sorted/find-multi 场景）。若要最新数字可重跑 `npm run bench:serve`，但要记住绝对值跨会话不可比（后台负载差异 55%）。

## 七、这轮踩的坑

1. **同名字段不同义会被静默覆盖**：`RESPONSE_FIELDS` 是对象字面量，`fields` 写了两条，后一条覆盖前一条——`/find` 那条的 `since`/`mayBeAbsent` 丢了而没有任何报错。JS 对象的重复键是运行期合法、语义期致命的。已合成一条写清两种含义。
2. **改 api-spec 后必须重跑生成链**（`api-snapshot --write` → `gen-response-schema` → `gen-api-docs`），否则 `/schema` 的生成物落后于契约——`api-schema` 测试当场抓到（它核对端点/参数数与契约一致）。
3. **`FIND_COLUMNS` 要在用它的两个文件里都导入**：server.mjs 与 cli.js 各自校验列名，漏一处就是运行期 `ReferenceError`（测试当场抓到两次）。
