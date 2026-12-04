# ROUND254 状态报告

> 2026-12-04 | ROUND253 交接文档 §5 的四条建议全部落地：`fields=` 投影、游标翻页、判据收敛、聚合说明
> `diwen@8.18.0` / `diwen-mcp@8.18.0` / `diwen-dsh@8.18.0` 三包已发

## 一、本轮四项

| 计划（`docs/HANDOVER-ROUND253.md` §5） | 结果 |
|---|---|
| ① `fields=` 行投影 | ✅ `fields=char,pinyin,meaning` 只回要的键、按请求顺序；限 `format=json` |
| ② 游标翻页 | ✅ `after=` 排序键游标 + 响应 `nextCursor`；与 `offset` 互斥 |
| ③ 判据收敛 | ✅ `NO_MEANING_SOURCES` / `isGapSource` 全仓库只剩一份定义 |
| ④ 聚合 `sort` 说明 | ✅ 写进契约 notes：`groupBy` 的 `sort` 只影响例字取样，不影响分组排序 |

契约 `1.2.0 → 1.3.0`（新增可选参数与可选字段 = 次版本）。顺带修了两个真 bug（见第六节）。

## 二、`fields=` 投影：把 404KB 砍到 7.7KB

`limit=500` 的全字段响应实测 **403,792B**；只要三个键降到 **55,156B（−86.3%）**，只要 `char` 是 **7,725B（−98.1%）**。

三条约束：

1. **只对 `format=json` 生效**。导出格式（tsv/csv/jsonl）的列由共享列定义 `FIND_COLUMNS` 定死——投影会把表头和数据列搞成两回事，而导出的列契约不能被一个可选参数打乱。给 `fields=…&format=csv` 直接 400 并说明原因。
2. **按请求顺序返回键**。「我要 `meaning,char`」就是想要那个顺序，替调用方重排反而更难预测。响应里回显 `fields` 数组。
3. **白名单是 `FIND_ROW_KEYS`（16 个行键），不是 `FIND_COLUMNS`（14 个导出列）**。这两者不同：列可能取嵌套值（`class ← semanticClass.class`），按列键投影会拼错路径。`tests/find-export.mjs` 第 10 项把白名单钉在 `slimFindChar` 的真实键上——谁给行加字段忘了更新白名单，测试就红（否则新键永远请求不到，报「未知的字段名」）。

未知键 → 400 并回 `available` 清单。

## 三、游标翻页：`after` 与 `nextCursor`

`offset` 是「第几行」，数据一变（新字入库、排序键改变）行号就会指错位置。`after` 记的是**上一页最后一条的排序键**，翻页时按键找位置，不受行数变动影响。

```
GET /find?radical=水&limit=3            → nextCursor: "strokes|4|㲸"
GET /find?radical=水&limit=3&after=…    → 下一页；nextOffset 为 null（两种游标不能混用）
```

设计要点：

- **游标带排序前缀**（`strokes|` / `char|` / `cp|` / `meaning-first|`）。客户端换排序后拿旧游标来，直接 400，而不是静默翻到奇怪的位置。
- **`total` 不随游标变化**——它是筛选条件的总数，游标只推后窗口起点。
- **与 `offset` 互斥**，混用返回 400（行号游标与排序键游标语义不同，混着用会让「第几页」失去意义）。
- **坏游标 400**，不静默回默认序。

验证：四种排序各自用游标翻完全量（1,639 条 / 236 页），与全量序列**逐条一致且无重复**；HTTP 层游标翻页与 offset 翻页结果完全相同（18 页 vs 17 页，条数一致）。

**游标比 offset 更稳的代价**：默认排序下单轴查询仍走索引桶的 O(1) 切片；非默认排序要在有序序列上定位起点（O(55,000) ≈ 0.6ms，与该排序的固定成本同级）。

## 四、判据收敛：`gap` 只有一个定义

`NO_MEANING_SOURCES`（义阙来源集合）此前在 `find-index.mjs` 与 `grounding.mjs` 各抄一份，`meaning-first` 的分组、`gap` 聚合、`/char` 的 `gap` 标志分别用不同拷贝——只改一处就会让「检索说有义、`/char` 说义阙」，而数据看起来仍然自洽，只是互相矛盾。

现在：定义只在 `src/find-index.mjs`（`export const NO_MEANING_SOURCES` + `export function isGapSource`），`grounding` 导入使用。

**测试侧故意保留独立拷贝**：`tests/find-index.mjs` 的参照实现与 `scripts/bench-find.mjs` 的扫描版各自带一份定义——差分测试的价值就在于两边独立，引用实现的 `isGapSource` 等于自己证明自己。

新增测试第 15 项钉住三处同源：`gap` 聚合计数 == `isGapSource` 的计数 == `findChars({gap:true}).total`；`meaning-first` 的分段线 == 「有义」分组计数；抽 40 个字对拍 `/char` 的 `gap` 标志。

## 五、回归与发布

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | **720 / 0** |
| `tests/run-standalone.mjs` | **71 / 71** |
| `tests/find-index.mjs` | **23 / 23**（18 → 23：游标四排序 + 游标语义 + 比较器相等） |
| `tests/char-server.mjs` | **23 / 23**（20 → 23：投影两组 + 游标一组） |
| `tests/find-export.mjs` | **10 / 10**（9 → 10：白名单与 `slimFindChar` 对齐） |
| `tests/api-schema.mjs` | 9 / 9（186 字段，schemaVersion 1.3.0） |
| `tests/api-snapshot.mjs` | 7 / 7（24 份快照，21 → 24） |
| `tests/api-docs.mjs` | 7 / 7（37.4KB，19 参数） |
| `tests/publish-smoke.mjs` | 11 / 11 |
| `tests/serve-perf.mjs` | 15 / 15 |
| 诚实性闸门 | OK（11,300 无义字全为 STRUCTURAL_ONLY） |
| 数据完整性 | OK（主表 99.57%，扩展 60.45%） |

数据文件一个都没动。

| 包 | 版本 | 装包实测 |
|---|---|---|
| `diwen` | **8.18.0** | `fields=char,pinyin` → 只回两键 + 回显；游标翻页 total 恒定、`nextOffset=null`；`after+offset` → 400；`/schema` 1.3.0 / 186 字段 |
| `diwen-mcp` | **8.18.0** | `PASS 45/45` |
| `diwen-dsh` | **8.18.0** | `ALL PASS` |

## 六、这轮修掉的两个真 bug

1. **`compareRecord` 在相等时返回 `1` 而不是 `0`**。旧写法 `a.char < b.char ? -1 : 1` 没有相等分支——排序时看不出来（同一字表里没有两条同笔画同字的记录），但游标拿它判「严格在后」时，会把**游标行自己**判成「在后」，于是下一页重复第一页的最后一条。改成三段比较后四种排序的游标翻页都逐条一致。测试第 16 项显式断言 `compareRecord(rec, rec) === 0`。
2. **`windowed` 的早退 `break` 截断了 `total`**。为了标 `more` 而在窗口填满后立刻退出，结果 `limit=1` 时 `total` 变成 2（数到 1 条 + 1 条溢出就停）。契约要求「total 不随 limit 变化」，必须数完全部命中。改成过窗只标 `more` 不退出。`serve-perf` 第 11 项（导出全部命中）当场抓到：`77 !== 3`。

两个都是「为了省一点时间换正确性」的典型，且都被既有测试在改完当轮抓到——测试集在这两处是有效的。

## 七、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| 跨轴布尔组合 | 分页与排序语义会失焦，只做同轴「或」+ 跨轴「且」 |
| CLI 的 `--fields` / `--after` | 本轮只做了 HTTP（带宽是 HTTP 的痛点）；CLI 输出本就是本地，没有同样的带宽压力 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%），证据留档 |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

`semanticApproval=false` 全程恒成立。
