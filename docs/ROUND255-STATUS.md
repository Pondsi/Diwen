# ROUND255 状态报告

> 2026-12-04 | ROUND254 交接文档 §5 的三条全部落地；顺带修掉一个「游标进响应头会打死响应」的隐患
> `diwen@8.19.0` / `diwen-mcp@8.19.0` / `diwen-dsh@8.19.0` 三包已发

## 一、本轮三项

| 计划（`docs/HANDOVER-ROUND254.md` §5） | 结果 |
|---|---|
| ① CLI 补 `--fields` / `--after` | ✅ 与 HTTP 同一套白名单、同一条限制；游标提示替代 offset 提示 |
| ② 游标在数据变更下的稳定性 | ✅ 合成索引测试：新增字 + 修正笔画后旧游标仍正确，且证明 offset 会错位 |
| ③ 游标与导出格式的组合 | ✅ 导出响应加 `x-next-cursor` 响应头；每页带表头的行为写进契约 |
| 顺带修 | 游标字形段改 `U+XXXX`（纯 ASCII）——含中文的游标进响应头会抛 `ERR_INVALID_CHAR` 打死响应 |

契约 `1.3.0 → 1.4.0`。

## 二、CLI 与 HTTP 能力对齐

```
diwen find --radical 水 --limit 2 --fields meaning,char --format json
diwen find --radical 水 --after 'strokes|4|U+6C34'
```

- **`--fields` 只对 `--format json` 生效**，给 table/tsv/csv/jsonl 会报错——与 HTTP 完全一致（导出列由 `FIND_COLUMNS` 定死）。白名单同为 `FIND_ROW_KEYS`，未知键报错并回可用清单。
- **`--after` 与 `--offset` 互斥**，混用报错。
- **翻页提示跟着游标走**：用游标翻页时提示 `用 --after <cursor> 取下一页`，不再打印 `--offset null`（游标模式下 `nextOffset` 恒为 null，旧提示会指到 null 上）。
- json 输出补上 `sort` / `nextCursor` / `fields` 回显，与 HTTP 响应对齐。

CLI 游标翻完 1,639 字（236 页）与 offset 翻完的结果**逐条一致、无重复**。

## 三、游标稳定性：数据变更后仍正确（合成索引测试）

真实场景：客户端拿走 page1 的游标 → 服务端重启（索引重建）且数据变了 → 客户端拿旧游标取 page2。

`tests/find-index.mjs` 第 17 项用 12 条合成记录造可控数据集（不动真数据——真数据改了还得还原，断言失败就脏了）：

1. 在 A 上翻页，取「大」之后的游标；
2. 数据变更：新字「川」入库（笔画 1，插到队首）+「一」笔画修正为 6（挪到队尾），重建索引 B；
3. 用 A 的旧游标在 B 上翻页 → 必须给出「B 中严格在该键之后」的全部记录，顺序为 B 的顺序，游标行本身不再出现，无重复；
4. **对照断言**：同场景下 `offset=4` 给出的是另一批字——这正是要用游标的理由。

第 4 点有个实现细节值得记：第一版变更同时「删乙、加川」，行号位移一进一出**正好抵消**，offset 与游标重合，对照断言测不出东西。改成只增不删后才真正分叉。

## 四、游标进响应头：一个差点上线的崩溃

`x-next-cursor` 的本意是让导出格式（CSV/TSV 体里没有地方放游标）也能一次请求翻页。但 Node 的 HTTP 响应头**只允许 ASCII**，游标是 `strokes|4|水`——`writeHead` 直接抛 `ERR_INVALID_CHAR`，把整个响应打死。`char-server` 的新测试当场抓到。

修法：**游标的字形段改成 `U+XXXX` 码位**（`strokes|4|U+6C34`），头和体都是纯 ASCII，且两者是同一个字符串。解析端同时接受旧的原字形形式，所以 8.18.0 发出的游标仍能在 8.19.0 上继续用（`decodeChar` 认 `U+` 前缀，否则按原字形处理）。

契约因此升 1.4.0 并在 changelog 里写明格式变化与兼容策略。四种排序（`strokes` / `char` / `cp` / `meaning-first`）的编码都验证过：纯 ASCII、回环一致、旧形式兼容。

**为什么不在响应体里保留原字形、头里用码位**：两处格式不一致会让客户端「把头里的值直接丢进 `after`」这条最自然的路径要多想一步。统一成一种格式更不容易用错。

## 五、导出 + 游标的用法（已写进契约 notes）

```
GET /find?radical=水&limit=3&format=tsv
  → 表头 + 3 行，响应头 x-next-cursor: strokes|4|U+3CB8
GET /find?radical=水&limit=3&format=tsv&after=strokes|4|U+3CB8
  → 表头 + 3 行（第 2 页起的表头客户端拼接时要去掉），响应头继续给游标
```

两条都写进了 api-spec 的 notes，并由 `char-server` 第 21 项钉住（表头一致、数据行不重叠、响应头有游标）。

## 六、回归与发布

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | **720 / 0** |
| `tests/run-standalone.mjs` | **71 / 71** |
| `tests/find-index.mjs` | **24 / 24**（23 → 24，合成索引游标稳定性） |
| `tests/char-server.mjs` | **24 / 24**（23 → 24，导出+游标响应头） |
| `tests/find-export.mjs` | **12 / 12**（10 → 12，CLI --fields / --after） |
| `tests/api-schema.mjs` | 9 / 9（186 字段，1.4.0） |
| `tests/api-snapshot.mjs` | 7 / 7（24 份快照） |
| `tests/api-docs.mjs` | 7 / 7（37.7KB，19 参数） |
| `tests/publish-smoke.mjs` | 11 / 11 |
| `tests/serve-perf.mjs` | 15 / 15 |
| 诚实性闸门 | OK |
| 数据完整性 | OK |

数据文件一个都没动。

| 包 | 版本 | 装包实测 |
|---|---|---|
| `diwen` | **8.19.0** | `x-next-cursor` 纯 ASCII（`strokes|4|U+3CB8`）、用响应头游标翻页 200、`/schema` 1.4.0 |
| `diwen-mcp` | **8.19.0** | `PASS 45/45` |
| `diwen-dsh` | **8.19.0** | `ALL PASS` |

## 七、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| 跨轴布尔组合 | 分页与排序语义会失焦，只做同轴「或」+ 跨轴「且」 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求；游标稳定性测试用合成数据模拟了变更 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |
| dsh-diwen 是否只让主仓部署 Pages | 上轮提出、待主人裁定（加一行 `if: github.repository == 'Pondsi/Diwen'` 即可） |

`semanticApproval=false` 全程恒成立。
