# 交接文档 · ROUND260 之后

> 写于 2026-12-04 | round259 交接文档 §六 的可执行建议已全部落地；三包已发 8.24.0
> 下一会话从这里继续。**工程侧的可执行计划已收口**——剩下的都是「明确不做」或「缺前提」的项

## 一、当前状态一句话

`/schema` 的 215 个字段都带 `usedIn`（哪些端点实测出现过），并新增 `exportColumns` 行键↔导出列换算表；性能基线复测留档 `docs/bench-serve-2026-12.json`；`diwen@8.24.0` 三包已上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.24.0**，下游 `dependencies.diwen` = `^8.24.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'`（usedIn / exportColumns 是 `/schema` 自述的描述性元数据，沿 round259 对 `since` 的裁定不动形状版本）
- **推送方式**：`origin`/`gitee` 用 `git push <remote> main delivery`；**`dsh` 只能走 `scripts/sync-dsh-repo.mjs`**（发版流程会自动跑）
- 发版一条命令：`NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream`（本地：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`）

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| `/schema` 字段分组 `usedIn` | 生成器按「快照→端点」归并，每个字段标端点路径模板清单 | `api-schema` 第 10 项独立复算 + 篡改检出 |
| `exportColumns` 换算表 | `FIND_COLUMNS[].from` 单一来源；`columns[]` + `rowToColumns[]` 双向 | `api-schema` 第 11 项两种实现互证；`find-export` 第 15 项 from↔get 一致 |
| 性能基线复测 | `docs/bench-serve-2026-12.json`（不覆盖 round253 基线） | 中位数见 ROUND260-STATUS |

**回归终态**：run-all **720/0**、standalone **72/72**、api-schema 11/11、find-export 15/15、api-docs 7/7、api-snapshot 7/7（26 份）、char-server 25/25、dsh-docs 9/9、publish-smoke 14/14、find-index 26/26、serve-perf 15/15，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 四、发布状态

`diwen@8.24.0` / `diwen-mcp@8.24.0` / `diwen-dsh@8.24.0` 均在 npmjs；dsh 仓自动同步（徽章 v8.24.0、自检 11 文件齐全）。

## 五、工程侧计划已收口

逐条清点 ROADMAP 与历轮交接文档：round259 §六 的 5 条建议里，2/3/5（字段分组、换算表、基线复测）本轮做完，1（数据侧）缺模型环境，4（游标热更新验证）本身就没有新状态可测。**可执行的工程项到此做完**。剩下的都在「有明确依据不做」或「缺前提」清单里：

| 项 | 依据 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| S1–S6 优美渲染 | 2026-11-21 主人令存档，不作为路线图承诺（docs/BEAUTIFUL-RENDERING-DESIGN.md） |
| 概念链接 overlay / 跨语言合并 | 「不立即执行任何跨语言合并（当前仅中文活跃，公理⑤前置未满足）」（docs/CONCEPT-MERGE-DECISION.md） |
| 噪声 NL P1/P2/P4/P5 | 需外部模型权重（pycorrector/MacBERT4CSC、Erlangshen、SummaC），设计文档「实施按需立项」 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 缓存失效与索引失效 | 数据静态，暂无需求 |
| P1 语义审定 / P1.2 gold 重建 | 需模型投票（qwen3:8b + mimo 双族复审），本环境无模型可用 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |
| 游标在真实热更新下验证 | 合成索引与真数据重建都验过；「进程重启+数据变更」与已测场景同构（索引落盘已否决），无新状态可测 |

## 六、下一会话的建议（按价值排序）

1. **数据侧推进才是真正的下一步**：P1 语义审定余 67,353 义、P1.2 gold 重建到 792 对——需要模型投票（ollama qwen3:8b + mimo 双族），本环境跑不了。若要推进，先给环境配上可用的本地/云端模型。
2. **若要继续工程打磨**：剩余只有展示层小项，例如把 `exportColumns` 在 docs/api 页面上渲染成独立对照表（现在以字段条目形式出现在字段表里，机器可读但不够直观）。做完这条，工程侧连展示层的余项也没有了。
3. **dsh 真机验证**：装 dsh CLI 后跑一轮插件安装/调用冒烟；没装就继续挂着。
4. **不要再翻已否决项**：索引持久化、缓存失效、跨语言合并、优美渲染都有书面依据，除非用户改判，否则不要重开。

## 七、这轮踩的坑

1. **`from` 与 `get` 会静默漂移**：`FIND_COLUMNS` 的取值路径（from）与取值函数（get）是两份表达同一件事的代码。没有测试逼它们对齐时，`/schema` 教客户端换算出来的列值可能是错的。已加第 15 项：满值行 + 稀疏行上逐列核对，并留了「改错 from 必须对不上」的反向见证。
2. **动态键会撞叶子名查找**：`rowToColumns` 若写成 `{ char: [...], gap: [] }` 的对象，生成器的路径查找会把 `exportColumns.rowToColumns.char` 错落到 RESPONSE_FIELDS 的 `char`（叶子回退）上，类型直接对不上。改成 `[{ rowKey, columns }]` 数组后路径可枚举、无歧义。
3. **混合行尾的文档别用盲目字符串替换**：ROADMAP 里 CRLF 与 LF 混用，Edit 工具匹配不上；换脚本替换时必须「锚点命中次数=1 + 替换后关键后文仍在」双检，否则一次失手就是删掉半份文档（round 早期已经吃过一次亏）。
4. **PowerShell 会吃掉双引号里的 `${...}`**：用 `node -e "…'$SNAP_COUNT'…"` 改文案时，PS 先把 `${SNAP_COUNT}` 展开成空串再交给 node——文件里留下「契约 +  份实测快照」这种残句。含 `$` 的替换一律走 `.mjs` 文件或 Edit 工具，别走 `node -e`。
