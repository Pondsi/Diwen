# 交接文档 · ROUND255 之后

> 写于 2026-12-04 | CLI 与 HTTP 能力对齐、游标稳定性测试、导出游标响应头落地；三包已发 8.19.0
> 下一会话从这里继续，不要重跑构建链

## 一、当前状态一句话

CLI 现在也有 `--fields` / `--after`（与 HTTP 同限制），游标在数据变更下的正确性有了合成索引测试，导出格式能通过 `x-next-cursor` 响应头翻页（游标改纯 ASCII 码位形式）；`diwen@8.19.0` 三包已上线并装包实测。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.19.0**，下游依赖 `diwen ^8.19.0`
- 契约版本：**`SCHEMA_VERSION = '1.4.0'`**
- 发布：`NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream`（本机包装 `tmp/mimo-p1-work/run-publish.mjs`）
- 改字段/参数后的重新生成顺序：`tests/api-snapshot.mjs --write` → `scripts/gen-response-schema.mjs` → `scripts/gen-api-docs.mjs` → 跑 `api-schema` / `api-docs` / `api-snapshot`
- 三仓六处 ref 一致；Pages <https://pondsi.github.io/Diwen/>

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| CLI `--fields` / `--after` | `src/cli.js` 的 find 分支（投影复用 `projectRows`，游标复用 `findChars` 的 after） | `find-export` 10→12 |
| 游标稳定性 | 合成索引数据变更测试（新增字 + 修正笔画） | `find-index` 23→24 |
| 导出游标 | 响应头 `x-next-cursor`；游标字形段改 `U+XXXX`（ASCII） | `char-server` 23→24 |
| 契约 1.4.0 | changelog 记录格式变化与旧游标兼容策略 | `api-schema` 9/9 |

**回归终态**：run-all **720/0**、standalone **71/71**、find-index 24/24、char-server 24/24、find-export 12/12、api-schema 9/9（186 字段）、api-snapshot 7/7（24 份）、api-docs 7/7、publish-smoke 11/11、serve-perf 15/15，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 四、发布状态

`diwen@8.19.0` / `diwen-mcp@8.19.0` / `diwen-dsh@8.19.0` 均已在 npmjs。装包实测：`x-next-cursor` 纯 ASCII、用响应头游标翻页 200、`/schema` 1.4.0、两个下游 selftest 全过。

## 五、下一会话的建议（按价值排序）

1. **dsh-diwen 是否只让主仓部署 Pages**（上轮提出，待裁定）：在 `pages.yml` 的 job 加 `if: github.repository == 'Pondsi/Diwen'`，文件仍三仓一致，dsh 只显示 skipped。不加的话两个仓各部署一份同内容站点（当前两者都在线且一致）。
2. **游标 + 真实数据热更新的端到端测试**：当前用合成索引模拟变更；等有热更新夹具后，可在真数据上做同样的「变更后旧游标仍连续」验证。
3. **`/char` 的 `fields=`**：单字响应才 1.4KB，收益有限——**不建议做**，列在这里是为了下次别顺手加。
4. **聚合响应也走 `x-next-cursor`？** 不需要：`groupBy` 不分页（一次给全部组），没有游标可言。
5. **CLI 的 `--group-by` 输出加 `--out` 时的编码**：已支持 `--json`/`--format json`，表格输出直接落文件；若有人反馈 Excel 打开聚合 CSV 乱码，再考虑给聚合也加 BOM 选项（当前聚合只出表格/JSON，不出 CSV）。

## 六、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| 跨轴布尔组合 | 分页与排序语义会失焦，只做同轴「或」+ 跨轴「且」 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%），证据 `docs/bench-index-persist.json` |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

## 七、这轮踩的坑

1. **HTTP 响应头只允许 ASCII**。游标 `strokes|4|水` 塞进 `x-next-cursor` 会抛 `ERR_INVALID_CHAR` 打死整个响应——Node 不会降级，直接 500 级错误。修法是游标字形段改 `U+XXXX`，解析端兼容旧形式。**教训：任何要进响应头的值，先确认它是 ASCII。**
2. **对照断言的变更量要真正打破对称**。「删一条 + 加一条」在游标之前一进一出正好抵消，offset 与游标重合，测不出差异。改成只增不删才让行号真正位移。
3. PowerShell 的 `node -e` 遇中文/引号会拆参数（本轮又踩一次）；改文件用编辑工具，脚本落 `.mjs` 再跑。
4. 游标格式变更要同时更新三处：`encodeCursor`、`parseCursor`（兼容旧形式）、契约 changelog 与 `nextCursor` 的字段说明——漏任何一处都会让文档与实现分叉。
