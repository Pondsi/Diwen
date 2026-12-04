# ROUND259 状态报告

> 2026-12-04 | 交接文档剩下的四条建议全部落地
> `diwen@8.23.0` / `diwen-mcp@8.23.0` / `diwen-dsh@8.23.0` 三包已发

## 一、本轮四项

| 建议（HANDOVER-ROUND258 §7） | 结果 |
|---|---|
| ① `/schema` 加 `since` | ✅ 每个字段标注引入版本；顺带修 `fields` 同名两义的键冲突 |
| ② 导出列裁剪 `columns=` | ✅ HTTP + CLI，与 `fields` 两套键互斥 |
| ③ dsh 文档站版本徽章 | ✅ 从 `package.json` 派生；sync 先跑 `gen-dsh-docs` 免两步顺序错 |
| ④ sync 正向校验 | ✅ 11 个必需文件逐一核对 + package.json 名字校验 |
| ⑤ 游标 + 进程重启层测试 | ✅ 已被真数据测试覆盖（见第五节） |

## 二、`/schema` 的 `since`：告诉客户端最低兼容版本

每个字段现在带 `since`（首次出现在哪个 `schemaVersion`）：

| 字段 | since |
|---|---|
| `sample`、`groups[].sample` | 1.1.0 |
| `sort`、`filters.sort` | 1.2.0 |
| `fields`、`nextCursor` | 1.3.0 |
| 其余 199 个 | 1.0.0（初版契约即有，含未单列的历史字段） |

客户端可以据此判断"我至少要哪个版本的契约"，而不是看到一个不认识的字段就懵。

**顺带修的键冲突**：`fields` 在 `/find`（投影回显）与 `/schema`（字段表）里同名不同义，`RESPONSE_FIELDS` 里两条同名条目后一条覆盖了前一条——`/find` 那条的 `since`/`mayBeAbsent` 静默丢失。单条歧义不值得造端点级查找机制，合成一条写清两种含义。

## 三、`columns=`：导出列裁剪

`fields=` 只对 json 生效（行键投影），导出格式的列由 `FIND_COLUMNS` 定死。想"导出 CSV 但只要 3 列"此前做不到——得先拉全表再删列。现在：

```
GET /find?radical=水&limit=5&format=csv&columns=char,class,meaning
→ 字,义类,释义（表头与数据列同步收窄）
diwen find --radical 水 --format csv --columns char,class,meaning
```

**两套键互斥**（这条最容易混）：
- `fields` 用**行键**（JSON 顶层字段名，16 个）
- `columns` 用**导出列名**（`FIND_COLUMNS` 的 key，14 个，可能取嵌套值如 `class ← semanticClass.class`）

给 json 传 `columns`、给导出格式传 `fields` 都会 400 并说清该用哪个。默认仍是全列——导出列契约不变，裁剪是显式 opt-in。

## 四、dsh 文档站：版本徽章 + 生成顺序

- 徽章 `diwen-dsh v8.23.0` 从 `package.json` 读——生成物跟版本走，不会过期（这正是前面几轮反复抓的"写死必过期"）。
- **sync 现在先跑 `gen-dsh-docs`**：以前是「改源文档 → gen → sync」三步，漏第二步就同步了旧文档。现在 sync 自己先生成，顺序不会再错。
- 发版流程实测：发布 8.23.0 后自动同步，徽章随之更新，`✓ 自检通过（11 个必需文件齐全）`。

## 五、sync 正向校验：光查"不该有的没有"不够

以前只查「不该出现的目录」（node_modules/data/src…）。但还有一种错它漏掉：**拷贝规则写错导致该有的没拷进去**——仓库依然"干净"，用户 clone 下来却跑不起来。现在逐个点名 11 个必需文件（`index.js`/`package.json`/`cordis.patch.yml`/`selftest.mjs`/`README.md`/`LICENSE`/`skills/diwen/SKILL.md`/`docs/` 三件/`pages.yml`），少一个就中止；外加校验 `package.json` 的 `name === 'diwen-dsh'`（防把主仓的 package.json 拷进来）。

## 六、游标 + 进程重启：已被真数据测试覆盖

上轮遗留的「进程重启后索引重建」这一层——**实际等价于**上上轮已做的真数据测试：索引只在进程内存里，"重启"就是从 `meaningMap` 重建一份新索引，而那项测试正是「建索引 A → 改数据 → 建索引 B → 旧游标在 B 上翻页」。进程边界本身不引入新状态，故此项认定为已覆盖，不再重复建夹具。

## 七、回归与发布

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | **720 / 0** |
| `tests/run-standalone.mjs` | **72 / 72** |
| `tests/find-export.mjs` | **14 / 14**（12 → 14，CLI --columns） |
| `tests/char-server.mjs` | **25 / 25**（24 → 25，HTTP columns） |
| `tests/dsh-docs.mjs` | **9 / 9**（8 → 9，版本徽章） |
| `tests/api-schema.mjs` | 9 / 9（205 字段，21 枚举，全部带 since） |
| `tests/api-snapshot.mjs` | 7 / 7（26 份快照） |
| `tests/api-docs.mjs` | 7 / 7（20 参数） |
| 其余（publish-smoke 14、find-index 26、serve-perf 15） | 全绿 |
| 诚实性闸门 / 数据完整性 | OK / OK |

数据文件一个都没动。

| 包 | 版本 | 备注 |
|---|---|---|
| `diwen` | **8.23.0** | `/schema` 205 字段全部带 since；`columns=` 导出裁剪 |
| `diwen-mcp` | **8.23.0** | — |
| `diwen-dsh` | **8.23.0** | 文档站徽章 v8.23.0（自动同步） |

## 八、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| S1–S6 优美渲染 | 2026-11-21 主人令存档，不作为路线图承诺 |
| 概念链接 overlay | 公理⑤前置未满足（仅中文活跃），被 25 语言排除锁死 |
| 噪声 NL P1/P2/P4/P5 | 需外部模型权重（pycorrector/Erlangshen/SummaC…），设计文档「按需立项」 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 缓存失效与索引失效一起设计 | 数据静态，暂无需求 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

`semanticApproval=false` 全程恒成立。
