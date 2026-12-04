# ROUND252 状态报告

> 2026-12-04 | 交接文档 ROUND251 §6 的三条建议落地 + 分发渠道核对；`diwen@8.16.0` 三包已发

## 一、本轮四项

| 计划（`docs/HANDOVER-ROUND251.md` §6 / ROADMAP P2） | 结果 |
|---|---|
| ① 聚合支持每组样例行 | ✅ `/find?groupBy=…&sample=N` + CLI `--sample`；契约 `1.0.0 → 1.1.0` |
| ② `/schema` 自述端点 | ✅ 6 端点 / 16 参数 / 147 字段，由「契约 + 实测快照」生成，缺说明或类型不符直接生成失败 |
| ③ 发版顺序脚本化 | ✅ `scripts/publish-npm.mjs --with-downstream` 入仓（token 只走环境变量），逐包轮询 registry |
| ④ 分发渠道核对 | ✅ npmjs / npmmirror / gitee 三处一致；三包均已到 8.16.0 |

版本：`diwen@8.16.0`、`diwen-mcp@8.16.0`、`diwen-dsh@8.16.0`（三者同步，下游依赖 `^8.16.0`）。

## 二、聚合的每组例字：把「18 个数字」变成能看懂的东西

`groupBy` 只给计数时，用户还得再猜「这一组到底长什么样」；为了看例子去拉 500 条行又太笨。现在：

```
GET /find?radical=水&groupBy=liushu&sample=2
→ {"groupBy":"liushu","total":1639,"sample":2,
   "groups":[{"value":"形声","count":1300,"sample":["㲸","㲺"]}, …]}
```

三条设计约束：

1. **例字顺序必须与行顺序一致**。都取自同一个已排序的候选桶，所以聚合给的「前两个」和 `/find` 第一页的前两个是同一对字——两处给出不同的「前三个」是最容易让人不信任的地方。测试直接拿 `findChars` 的前 N 个字逐个比对。
2. **`sample=0` 时不出空数组**。声旁轴有 3,444 组，给每组塞一个 `"sample":[]` 就是白加 50KB。所以组的 `sample` 数组只在 `sample>0` 时出现，顶层的 `sample: 0` 说明本次没要例字。
3. **上限 10**。再多就不是「看一眼」而是变相取行了，反而绕过了分页语义。

契约按自己写的规则升到 **1.1.0**（新增可选参数 + 新增可选字段 = 次版本），`tests/snapshots/api/` 同步新增 `find-group-sample`。

## 三、`/schema`：让客户端不必把文档抄进代码

`GET /schema` 返回：每个端点的方法/路径/摘要/参数（类型、必填、枚举、说明），以及响应里每个字段的路径、类型与含义——当前 **147 个字段**。

关键在**它不会悄悄过期**。生成链是：

```
src/api-spec.mjs 的 RESPONSE_FIELDS（手写：类型 + 含义）
        +  tests/snapshots/api/*.json（17 份实测形状快照）
        →  scripts/gen-response-schema.mjs  →  src/response-schema.mjs  →  GET /schema
```

生成脚本会**直接失败**在两种情况下：某个字段在响应里出现过却没写说明；或声明的类型与实际观测不符（比如声明 `string` 而实测 `number`）。所以「有字段没文档」和「文档写错类型」都过不了构建。

一个必须手写的理由写在代码注释里：**类型不能从单次响应推断**。`composition` 在「水」上是 `null`、在「江」上是对象；`meaning` 有义字是字符串、义阙字是 `null`。从一次响应反推只会得到 `null` 这种假类型。所以类型手写、快照反向核对，两边互相钉住。

`tests/api-schema.mjs` 7 项断言，其中三条是防「自述变成摆设」的：

- 快照里出现过的**每个**字段路径都必须在自述里有条目（`undocumented` 必须为空数组）；
- `/schema` 的实际返回必须**就是生成物**（不是运行期另算一份，否则两边会分叉）；
- 反向验证：从副本里删一个字段/改一个类型，检查逻辑必须报错（防止断言空转）。

顺带一处文档改动：`/schema` 的示例响应会把 147 条字段表整个贴进 API 文档站，页面从 31KB 涨到 67.7KB。改成只展示前 3 条并注明总数后回到 **35.0KB**——示例的作用是让人看出形状，不是替代完整数据。

## 四、发版顺序脚本化

之前是手工「核心 → mcp → dsh」，靠记。现在：

```bash
NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream
```

- 按依赖顺序发；每个包发完都**轮询到该版本在 registry 上可查**才继续（下游的 `^x.y.z` 要求核心先落地）；
- 轮询看的是 `versions` 列表而不是 `dist-tags` —— 上一轮实测过：`8.15.1` 已经在 `versions` 里，`latest` 仍指着 `8.15.0`，按 latest 装会拿到旧包；
- 发下游前先校验「本地核心版本 == 下游声明的范围下限」，不一致直接拒绝，不发一个必然解析失败的包；
- token 只从环境变量读，不落盘、不打印、不进命令行参数（命令行参数会出现在进程列表里）。仓库里没有硬编码任何人的凭据路径；本机从凭据文件取 token 的包装脚本留在 `tmp/`（不入仓）。

实测：三个包顺序发布、每个都等到可查，全程 6 分钟左右（大头是 registry 同步等待）。

## 五、分发渠道核对（P2 分发渠道）

| 渠道 | 状态 |
|---|---|
| npmjs.org | `diwen` / `diwen-mcp` / `diwen-dsh` 均 **8.16.0** |
| npmmirror（国内镜像） | 三者均 **8.16.0**，本轮同步很快（发完立刻可查） |
| gitee `pondsi/Diwen` | 代码同步，main 与 delivery 同 ref |
| GitHub `Pondsi/Diwen` + `dsh-diwen` | 同上 |
| GitHub Pages | <https://pondsi.github.io/Diwen/> 由 workflow 自动发布 |
| dsh 插件市场 | 无独立市场入口，走 npm（`diwen-dsh`）+ `dsh plugin add`，本轮无法真机验证（本机无 dsh CLI） |

隔离目录装包实测（`npm install diwen@8.16.0 diwen-mcp@8.16.0 diwen-dsh@8.16.0`）：

- `/schema` → 200，`schemaVersion=1.1.0`，6 端点 147 字段，首字段说明非空
- `groupBy=liushu&sample=2` → 三组各带两个字
- `/` 帮助文本含 `/schema`
- `diwen-mcp` selftest `PASS 45/45`；`diwen-dsh` selftest `ALL PASS`

## 六、Pages 部署的竞态：查清并修掉

本轮推送后 Pages 又失败了一次，报 `No artifacts named "github-pages"` —— 但 artifact 明明是上传成功的（`GET /actions/runs/<id>/artifacts` 里就躺着 `github-pages`）。这不是权限、也不是配置，而是 **`upload-artifact` 收尾与 `deploy-pages` 查元数据之间的竞态**：元数据接口有短暂的不一致窗口，deploy 抢在前面就查不到。

workflow 现在有两道防线：

1. **部署前轮询 artifact 可见性**：用 `gh api` 反复查本 run 的 artifact 列表，最多等 60 秒，看见 `github-pages` 才往下走；
2. **部署后校验站点**：对 `page_url` 最多 60 秒内轮询到 200，否则让 job 失败——部署成功不等于站点可用，CDN 有传播延迟。

另外那条纪律再写一遍（`pages.yml` 文件头也写了）：**失败后不要点 "Re-run jobs"**。重跑会在同一个 run 里再传一份 artifact，而 `deploy-pages` 要求恰好一份，于是必报 `Multiple artifacts named "github-pages"`。要重试用 `workflow_dispatch` 新开一次 run，或者再推一次代码。

修复后本轮重新触发一次：run #6 成功，线上 `https://pondsi.github.io/Diwen/` 与本地 `docs/api/index.html` **逐字符一致**（29,060 字符，含 `/schema` 与「147 个字段」）。

## 七、回归

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | **720 / 0** |
| `tests/run-standalone.mjs` | **71 / 71**（70 → 71，新增 `api-schema`） |
| `tests/api-schema.mjs` | **7 / 7**（新增） |
| `tests/find-index.mjs` | **15 / 15**（14 → 15） |
| `tests/char-server.mjs` | **19 / 19**（18 → 19） |
| `tests/api-snapshot.mjs` | 7 / 7（17 份快照，15 → 17） |
| `tests/publish-smoke.mjs` | 11 / 11 |
| `tests/api-docs.mjs` | 7 / 7（文档站 35.0KB，16 参数，6 端点） |
| `tests/serve-perf.mjs` · `find-export.mjs` | 15 / 15 · 9 / 9 |
| 诚实性闸门 | OK（11,300 无义字全为 STRUCTURAL_ONLY，越界 0） |
| 数据完整性 | OK（主表 99.57%，扩展 60.45%） |

数据文件一个都没动。

## 八、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| 多轴 OR 查询 | 索引能支持并集，但排序与去重语义要想清楚（同一字可能落在多个桶）。宁可先不做，也别做一个分页不一致的版本 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%），脚本留档可复测 |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求；要做必须与索引失效一起设计 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL P1·P2·P4·P5 | ROADMAP P2「已设计未实现」，属设计与数据工作 |
| 扩展区释义补满 | 五源交叉验证确无释义（11,184 字），任何 100% 都是捏造 |
| 义类表外部专家复核 | 无第三方复核 |
| 假借率精确值 | 仍只有区间 **[0.85%, 21.70%]** |
| 六书准确率 100% | 结构规则层 65.63%，说文直读层 1,455 字；API 已可按来源层筛开，但两轨不可合并宣传 |
| dsh 插件真机验证 | 本机无 dsh CLI |

`semanticApproval=false` 全程恒成立。
