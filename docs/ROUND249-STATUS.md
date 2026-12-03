# ROUND249 状态报告

> 2026-12-04 | 三项计划全部落地 | 响应缓存与压测基线、`find` 导出、静态 API 文档站

## 一、三项计划的完成情况

| 计划项 | 结果 |
|---|---|
| ① `serve` 响应缓存 + 压测基线 | ✅ 进程内 LRU（条目 + 字节双上限）+ ETag/304；`scripts/bench-serve.mjs` 四场景基线；`tests/serve-perf.mjs` 15 项 |
| ② `find` 结果可导出 | ✅ CLI `--format table\|tsv\|csv\|jsonl\|json` + `--out`；HTTP `?format=` 同步；`tests/find-export.mjs` 9 项 |
| ③ 静态 API 文档站 | ✅ `src/api-spec.mjs` 作契约唯一源 → `docs/api/index.html`；`tests/api-docs.mjs` 7 项防漂移 |

## 二、压测基线（本机实测，不是 SLA）

并发 8，每场景 2000ms，Node v24.22.2 / win32 x64。冷启动 **337ms**（首次请求要读 51MB 释义表）。
原始数据在 `docs/bench-serve.json`，可随时重跑 `npm run bench:serve` 覆盖。

| 场景 | 请求数 | QPS | P50 | P95 | P99 | 平均字节 | 缓存命中 |
|---|---|---|---|---|---|---|---|
| `char-hot` | 26,123 | **13,061** | 0.47 | 1.14 | 2.04 | 1,418 | 26,033 / 26,123 |
| `char-cold` | 15,243 | **7,622** | 0.68 | 2.13 | 2.56 | 1,420 | 9 / 15,243 |
| `find-hot` | 1,635 | **810** | 7.04 | 29.47 | 47.74 | 163,903 | 1,630 / 1,635 |
| `find-unique` | 334 | **166** | 6.67 | 135.02 | 142.39 | 30,463 | 215 / 334 |

延迟单位 ms。`char-cold` 是每次取不同字的真冷路径（55,000 字池），命中率 0.06%。

**读数要诚实，别把这三件事混在一起：**

1. `/char` 本身是 Map 查表，命中与未命中都只要 0.5ms 级——**缓存对它不是救命稻草**，13,061 vs 7,622 QPS 的差距主要来自省掉一次 `JSON.stringify` 和 ETag 摘要。
2. `/find` 才是真瓶颈，且瓶颈**不在缓存里**：`findChars` 扫全表只要 ~4.2ms，而 500 条的响应体 164KB，序列化 + 传输占了大头。所以 `find-hot` 命中后 P50 仍有 7ms——省下的是扫描加序列化那半，传输那半省不掉。
3. `find-unique` 的 P95 135ms **不是缓存问题**，是单进程 CPU 串行：8 个并发同时做全表扫描，事件循环排队的代价直接落在尾延迟上。真要压住这条尾，得上多进程或预建索引，本轮没做。

顺带测了 `pretty=0`（紧凑 JSON）能不能救传输：500 条的响应体从 664KB 降到 458KB（−31%），但**延迟差异被本机噪声吞掉了**（交替各跑 80 次，7–12ms 之间乱跳，正反两轮结论相反）。因为测不出稳定收益，**默认值没改**——`pretty` 默认仍是缩进版，需要紧凑就显式传 `pretty=0`。

## 三、`find` 导出的两个设计决定

**① 导出不静默截断。** 表格视图默认 50 条是一屏的习惯，但同样的默认值用在导出上就是灾难——用户会得到一份看起来完整、实际只有前 50 行的文件。所以非 `table`/`json` 格式在不给 `--limit` 时导出**全部命中**，并且在只出单页时往 stderr 打行警告。

**② CSV 默认带 UTF-8 BOM。** Windows 版 Excel 打开无 BOM 的 UTF-8 CSV 会按 GBK 解，中文全是乱码。BOM 对 shell 管道无害（`cut`/`awk` 也只在前 3 字节看到不可见字符），对 Excel 是决定性的。`--no-bom` 可以关掉。

```bash
node src/cli.js find --radical 水 --gap --format csv --out gap.csv   # 76 行，带 BOM
node src/cli.js find --radical 水 --format jsonl --limit 4           # 一行一对象
curl -sOJ "http://127.0.0.1:7788/find?class=...&gap=1&format=csv"    # 附件下载
```

列定义在 `src/find-view.mjs` 的 `FIND_COLUMNS`，CLI 与 HTTP **共用同一份**——两处各写一套的结果是导出列和接口字段慢慢就漂了。`tests/serve-perf.mjs` 断言 CSV/TSV 列数必须等于 `FIND_COLUMNS.length`，`tests/find-export.mjs` 断言落盘文件的 BOM 与行数。

## 四、API 文档站

`src/api-spec.mjs` 现在是端点契约的唯一来源：`server.mjs` 的 `/` 帮助文本、`docs/api/index.html` 都从它生成。改接口只改一处。

**响应示例是实跑抓的，不是手写的。** `gen-api-docs.mjs` 会起一个临时服务、按 `example` 逐条请求、把真响应填进文档（长数组截到 2 条并标注）。上一版手写的样例里 `compositions: {}`、`liushu: {}` 全是占位符，与真实返回不符——这种「文档写得很整齐，内容全是假的」是最该防的。`--offline` 可退回 spec 里的静态样例。

防漂移：`tests/api-docs.mjs` 不重新生成，只核对已提交的 HTML 是否覆盖契约里的每个端点与每个参数名。漏一个就报「请重跑 `node scripts/gen-api-docs.mjs`」。

站点是单文件自包含（27.6KB，无 CDN、无外链字体、无 JS），可直接丢 GitHub Pages。移动端 390px 无横向溢出，宽表格在 `.tw` 容器内独立横滚（这两条用 Playwright + Edge 实测过，截图在 `tmp/mimo-p1-work/docs-*.png`）。

## 五、回归

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | 720 / 0 |
| `tests/char-server.mjs` | 14 / 14 |
| `tests/serve-perf.mjs` | 15 / 15（新增） |
| `tests/find-export.mjs` | 9 / 9（新增） |
| `tests/api-docs.mjs` | 7 / 7（新增） |
| `tests/publish-smoke.mjs` | 9 / 9 |
| 诚实性闸门 | OK（11,300 无义字全为 STRUCTURAL_ONLY，越界 0） |
| 数据完整性 | OK（主表 99.57%，扩展 60.45%，无义 11,300 自洽） |

`serve-perf` 里那条「缓存确实跳过了重活」的断言不用时序，改成**构建次数**：同一路径请求 10 次，`misses` 只能 +1。时序断言在真机上会被噪声翻转（第一版写 `命中至少快一倍`，四次里翻了一次），构建次数不会。

## 六、这轮踩的两个坑（都是 PowerShell 的）

1. `node bench --json > docs/bench-serve.json` 写出来的是 **UTF-16LE**——PowerShell 5.1 的 `>` 不吃 `$OutputEncoding`。修法：bench 自己 `--out` 写 UTF-8，不经 shell 重定向。
2. `Get-Content -Raw | -replace | Set-Content -Encoding utf8` 把一个中文 `.mjs` 读成了 GBK 再写回去，文件直接语法报错。**中文字符串一律走 edit/write 工具，不走 shell 管道。**

## 七、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多进程 / 预索引压 `find` 尾延迟 | 本轮范围外；P95 135ms 已在上面写明，没有掩盖 |
| 25 种语言 | 用户明确排除 |
| 扩展区释义补满 | 五源交叉验证确无释义，任何 100% 都是捏造 |
| 义类表外部专家复核 | 只有我们自己的工作表，没有第三方复核 |
| 假借率精确值 | 仍只有区间 [0.85%, 21.70%]，无可商用假借字表 |
| GitHub Pages 实际部署 | 站点已生成并本地验证，仓库侧 Pages 开关没开——那需要仓库管理员权限 |

`semanticApproval=false` 全程恒成立。
