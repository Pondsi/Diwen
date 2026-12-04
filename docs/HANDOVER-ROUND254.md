# 交接文档 · ROUND254 之后

> 写于 2026-12-04 | `fields=` 投影、游标翻页、判据收敛落地；三包已发 8.18.0
> 下一会话从这里继续，不要重跑构建链

## 一、当前状态一句话

`/find` 现在能按需投影字段（404KB → 7.7KB）、能用排序键游标翻页（数据变动也不怕行号错位），义阙判据全仓库只剩一份定义；`diwen@8.18.0` 三包已上线并装包实测。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.18.0**，下游依赖 `diwen ^8.18.0`
- 契约版本：**`SCHEMA_VERSION = '1.3.0'`**
- 发布：`NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream`（本机包装 `tmp/mimo-p1-work/run-publish.mjs`）
- 改字段/参数后的重新生成顺序：`tests/api-snapshot.mjs --write` → `scripts/gen-response-schema.mjs` → `scripts/gen-api-docs.mjs` → 跑 `api-schema` / `api-docs` / `api-snapshot`
- 三仓六处 ref 一致；Pages <https://pondsi.github.io/Diwen/>

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| `fields=` 投影 | `find-view.mjs` 的 `FIND_ROW_KEYS` / `projectRows`；HTTP `fields=`（限 json） | `char-server` +2、`find-export` +1（白名单对齐 `slimFindChar`） |
| 游标翻页 | `find-index.mjs` 的 `encodeCursor` / `parseCursor` / `startAfter`；HTTP `after=` + 响应 `nextCursor` | `find-index` +5（四排序逐条比对）、`char-server` +1 |
| 判据收敛 | `NO_MEANING_SOURCES` / `isGapSource` 只在 `src/find-index.mjs` | `find-index` 第 15 项（三处同源对拍） |
| 聚合 `sort` 说明 | 契约 notes：只影响 `sample` 取样，不影响分组排序 | 无需断言（文档项） |

**回归终态**：run-all **720/0**、standalone **71/71**、find-index 23/23、char-server 23/23、find-export 10/10、api-schema 9/9（186 字段）、api-snapshot 7/7（24 份）、api-docs 7/7、publish-smoke 11/11、serve-perf 15/15，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 四、发布状态

`diwen@8.18.0` / `diwen-mcp@8.18.0` / `diwen-dsh@8.18.0` 均已在 npmjs。隔离目录实测：投影只回请求的键且顺序一致、游标翻页 total 恒定且 `nextOffset=null`、`after+offset` 400、`/schema` 1.3.0。

## 五、下一会话的建议（按价值排序）

1. **CLI 补 `--fields` / `--after`**。HTTP 已有，CLI 的 `--json` 输出与表格输出都还只能全字段 + offset。实现位置：`src/cli.js` 的 `find` 分支（投影复用 `projectRows`，游标复用 `encodeCursor`）。本轮没做是因为 CLI 没有带宽压力，但两边能力不对称本身是个坑。
2. **`/find` 聚合也接受 `fields`**？不要。聚合的 `groups[].sample` 已经是精简形态，再投影会让「组」的含义变复杂。
3. **游标 + 导出格式**。现在 `after` 可以与 `format=tsv` 一起用（分页对导出同样成立），但导出场景几乎总是「一次拿全部」，游标价值有限；真要用，先确认 CSV 跨页拼接的表头处理。
4. **`nextCursor` 的稳定性测试**：在数据变更（注入一条新字）后翻页，验证游标仍连续、offset 会错位。当前没有「数据热更新」的测试夹具，等有热更新需求时一起做。
5. **Pages 已稳定**（artifact 可见性轮询 + 部署后 200 校验，连续两轮一次通过）。失败别点 Re-run，用 workflow_dispatch 或再推一次。

## 六、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| 跨轴布尔组合 | 分页与排序语义会失焦，只做同轴「或」+ 跨轴「且」 |
| CLI `--fields` / `--after` | 见第五节 1，本轮范围外 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

## 七、这轮踩的坑（两个都是真 bug）

1. **`compareRecord` 相等时返回 1 而非 0**。`a.char < b.char ? -1 : 1` 没有相等分支；排序时无害，但游标判「严格在后」会把游标行自己放进来 → 下一页重复最后一条。修法：三段比较。**教训：给比较器加「严格在后」用法前，先确认它在相等时返回 0。**
2. **为了标 `more` 而提前 `break`，把 `total` 截断了**。`limit=1` 时 `total` 变成 2。契约「total 不随 limit 变化」要求数完全部命中。`serve-perf` 第 11 项当场抓到（`77 !== 3`）。**教训：任何「窗口填满就退出」的优化，先问 total 是不是还要精确。**
3. PowerShell 的 `node -e` 遇中文/引号会拆参数（本轮又踩一次）；改文件用编辑工具，脚本落 `.mjs` 再跑。
4. 快照采集深度是隐形契约（上轮 2 层漏掉 `params[]`，这轮没再动，但加字段时记得深度够不够）。
