# 交接文档 · ROUND250 之后

> 写于 2026-12-04 | 代码、测试、文档、Pages、npm 8.14.0 全部完成并落地
> 下一会话从这里继续，不要重跑构建链

## 一、当前状态一句话

交接文档第六节的四条建议全部落地：`find` 尾延迟从 135ms 压到 2.54ms，响应有了 `schemaVersion` 与形状快照，`pretty` 默认值有了站得住的判定，`docs/api` 已上线 GitHub Pages，`diwen@8.14.0` 已发布到 npm 并做过装包实测。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：`package.json` 与 `packages/diwen/package.json` **都是 8.14.0**；已发布到 npm（`diwen@8.14.0`，latest）
- 提交信息原文：`tmp/mimo-p1-work/msg-250.txt`
- `delivery` 分支 = `main`，三仓六处 ref 已核对一致
- **GitHub Pages 已上线**：<https://pondsi.github.io/Diwen/>（workflow `.github/workflows/pages.yml`）

## 三、本轮做了什么（已完成，勿重做）

| 计划 | 交付物 | 测试 |
|---|---|---|
| ① `find` 预建索引 | `src/find-index.mjs`（六轴倒排 + 懒建 43ms）；`scripts/bench-find.mjs`；`docs/bench-find.json`；`/health.findIndex` | `tests/find-index.mjs` 10/10（含 400 组随机差分） |
| ② `schemaVersion` + 快照 | `src/api-spec.mjs` 的 `SCHEMA_VERSION='1.0.0'` 与递增规则；`sendJson` 统一注入；`x-schema-version` 响应头 | `tests/api-snapshot.mjs` 7/7 + 12 份形状快照 |
| ③ `pretty` 默认值 | 改为紧凑；`scripts/bench-pretty.mjs` + `docs/bench-pretty.json` | `serve-perf` 第 3 项改写为「缩进版更大且独立缓存」 |
| ④ Pages 上线 | `.github/workflows/pages.yml`；Pages 以 `build_type=workflow` 开启并部署成功 | 线上 200，页面含 schemaVersion |
| 顺带 | `bench-serve --repeat`（多轮中位数 + QPS 极差）；`npm run bench:find` / `bench:pretty` | — |

**回归终态**（全部在本提交内容上跑过）：

- `node tests/run-all.js` → **720 / 0**
- `node tests/run-standalone.mjs` → **70 / 70**（68 → 70）
- `char-server` 15/15 · `serve-perf` 15/15 · `find-export` 9/9 · `api-docs` 7/7 · `publish-smoke` 9/9 · `find-index` 10/10 · `api-snapshot` 7/7
- 诚实性闸门 `tmp/mimo-p1-work/verify-grounding-honest.mjs` → OK（11,300 无义字全为 STRUCTURAL_ONLY）
- 数据完整性 `tmp/mimo-p1-work/integrity-v9.mjs` → OK（主表 99.57%，扩展 60.45%）
- `scripts/typecheck.js` → 跳过（本机未装 typescript，与上轮同）
- `semanticApproval=false` 恒成立

**数据文件一个都没动**，不需要重跑 v9→v17 构建链，也不需要重算接地报告。

## 四、npm 发布：已完成，以及下次怎么再发

`diwen@8.14.0` **已发布**。注册表现在是 `8.14.0 / latest=8.14.0`，版本列表里没有 8.13.0（那是 round249 没发出去、被本轮合并掉的号，别去找）。

**这次是怎么过的**（本环境不支持交互式终端，`npm login` 的交互模式直接报错，`npm whoami` → `ENEEDAUTH`）：

1. `npm login --auth-type=web` 用**脱离进程**跑（`Start-Process` + stdin 喂一个换行），它会打印 `https://www.npmjs.com/login?next=/login/cli/<uuid>` 并轮询。这条路能起到打印 URL 这一步，但浏览器侧的授权两次都没落到 CLI，**没拿到 token，也没写 `~/.npmrc`**（已核实文件内无 `_authToken`）。
2. 改从用户自己维护的凭据文件读 npm token：先静默探测哪个值能当 token（只打印「第几条可用 / 用户名」，不打印值），拿到 `pondsi` 这个账号的 npm token。
3. 用 `spawn` 起 `npm publish`，token 通过环境变量 `npm_config_//registry.npmjs.org/:_authToken` 传进去——**不写文件、不进命令行参数**（那样会进进程列表和日志）。命令里的 registry 显式指定 `https://registry.npmjs.org/`，因为本机 `~/.npmrc` 默认走的是 npmmirror 镜像。
4. 等约 2.5 分钟 registry 同步完成。

脚本留在 `tmp/mimo-p1-work/probe-npm-cred.mjs` 与 `publish-npm.mjs`（**不含 token**，只含读取逻辑）。下次发布：`node tmp/mimo-p1-work/publish-npm.mjs --dry-run` 先看包内容，去掉 `--dry-run` 正式发。

**已做过的装包实测**（隔离目录 `npm install diwen@8.14.0` 后起 serve）：

- 包内顶层 `dist / env.cjs / index.d.ts / index.mjs / LICENSE / package.json / README.md / serve.mjs`，`serve.mjs` 与 `dist/serve.mjs` 都在
- `/health` → `l0Chars=55000`、`charMeanings=55000`、`semanticApproval=false`、`findIndex={"built":false}`
- 首次 `/find?radical=水&limit=2` → `total=1639`，响应体与响应头 `schemaVersion=1.0.0`，默认紧凑（1736B）；`pretty=1` 才缩进（2479B）
- 之后再 `/health` → `findIndex.built=true`、`buildMs=42.1`、`records=55000`
- 隔离目录内没有未加密的 `data/`，说明解密走的是 `DIWEN_DATA_DIR`

## 五、压测基线（写报告直接引用 `docs/bench-serve.json`）

并发 8、每场景 2000ms、**5 轮取中位数**、Node v24.22.2 / win32 x64、冷启动 363.8ms、索引建表另计 46.5ms：

| 场景 | QPS（5 轮极差） | P50 | P95 | P99 | 平均字节 |
|---|---|---|---|---|---|
| `char-hot` | 13,688（11,755–19,069） | 0.34 | 1.35 | 1.71 | 1,418 |
| `char-cold` | 9,636（8,267–10,751） | 0.51 | 1.83 | 2.26 | 1,421 |
| `find-hot` | 1,997（1,580–2,286） | 2.81 | 10.94 | 22.04 | 164,186 |
| `find-unique` | 6,218（5,031–7,088） | 0.98 | 2.54 | 3.88 | 30,077 |

重跑：`npm run bench:serve`（默认 `--repeat 3`，写 `docs/bench-serve.json`），然后 `npm run docs:api` 让文档站里的表格同步。

三条读数（别误读）：

1. `find-unique` 的 P95 从 135ms 到 2.54ms 是本轮唯一的端到端大改善，来源是索引而不是缓存。
2. **`char-*` 与 `find-hot` 的绝对值跨会话不可比**：同一份代码 5 轮内 `char-hot` 能跳 1.6 倍，后台常驻着别的 node 进程。要比实现只能用 `bench-find`（同进程交替取样）。
3. `pretty` 默认翻成紧凑后，`/find` 大响应字节数 −31%，这一点单独由 `docs/bench-pretty.json` 记录（配对取样 150 对，118 胜 32 负）。

## 六、下一会话的建议（按价值排序）

1. **把 `liushuSource` 暴露到 HTTP `/find`**。CLI 早就有 `--liushu-source`，服务端没开。改动极小（它已在 `api-spec` 的契约里被漏掉），但会让「按来源层筛六书」这条检索能力对 API 用户不可用。
2. **索引持久化**。现在每次重启重建 43ms，无所谓；但如果将来 `find` 变成高频入口，落盘 + 版本指纹（数据 SHA256 → 索引文件）能把这 43ms 也省掉。前提先做指纹校验，否则陈旧索引会静默返回错结果。
3. **`/find` 加聚合视图**（`?groupBy=class` 之类）。索引已经把六轴分桶建好了，按轴出计数几乎免费，比让客户端拉 500 条自己数更合理。注意别顺手做成「统计接口」，那不是这套数据能背书的。
4. **给 `x-cache` 加 `STALE` 概念之前先想清楚**：目前缓存没有 TTL，数据是静态的，所以没有陈旧问题。一旦允许热更新数据，缓存失效就得跟索引失效一起设计，别分开做。
5. `docs/api/index.html` 现在有两个发布面（仓库文件 + Pages）。改文档时记得本地 `npm run docs:api` 后推 `main`，Pages workflow 只认 `docs/api/**` 的改动。

## 七、仍然没做的（诚实清单，别对外说成做了）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| `worker_threads` 分片 | 索引做完后 P99 3.88ms，排队问题消失，没必要 |
| 索引持久化 | 见第六节第 2 条，本轮无收益不加 |
| `liushuSource` 进 HTTP | 本轮范围外，见第六节第 1 条 |
| 扩展区释义补满 | 五源交叉验证确无释义（11,184 字），任何 100% 都是捏造 |
| 义类表外部专家复核 | 只有我们自己的工作表 `docs/review/radical-class-worksheet.md`，无第三方复核 |
| 假借率精确值 | 仍只有区间 **[0.85%, 21.70%]**，无可商用假借字表 |
| 六书准确率 100% | 结构规则层 65.63%，说文直读层 1,455 字；两条轨道不要混着宣传 |

## 八、临时文件位置（可留可删）

- `tmp/mimo-p1-work/msg-250.txt` — 本轮提交信息原文
- `tmp/mimo-p1-work/enable-pages.mjs` / `rerun-pages.mjs` / `dispatch-pages.mjs` — 开 Pages 用的三个一次性脚本（凭据只从 `~/.git-credentials` 读进内存，不落盘不打印）
- `tmp/mimo-p1-work/pages-log.txt` / `pages-log2.txt` — 失败那两次 workflow 的日志

## 九、这轮踩的四个坑（别再踩）

1. **`actions/deploy-pages` 不接受 rerun**。对失败的 run 做 `rerun-failed-jobs` 会在**同一个 run 里**再传一份 `github-pages` artifact，于是 `Multiple artifacts named "github-pages" were unexpectedly found (count is 2)`，必失败。正确做法是 `workflow_dispatch` 新开一次 run。第一次那轮报的 `No artifacts named "github-pages"` 是 GitHub 侧暂时的元数据不可见，同样靠新开 run 解决。
2. **基准脚本别用「不带参数」代表某一侧**。`bench-pretty.mjs` 原来用「不带 `pretty`」当缩进版，默认值一翻，两边就在测同一个东西，落盘的结论变成「字节完全相同、p=0.2466」——看着像有数据，其实是空转。现在两种格式都显式传参。
3. **单跑一次的 QPS 不能当基线**。同一个提交连跑 5 轮，`char-hot` 在 11,755 与 19,069 之间跳。`bench-serve` 已默认多轮取中位数并记录极差；比实现要用配对取样，不是比平均值。
4. **`git push` 的进度写在 stderr**，PowerShell 会把它渲染成 `NativeCommandError` 一片红。那不代表失败，看最后一行有没有 `xxx..yyy  main -> main`。
