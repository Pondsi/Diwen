# ROUND256 状态报告

> 2026-12-04 | 仓库角色按主人说明修正：`dsh-diwen` 是 dsh 插件专用仓，不是主仓镜像
> `diwen@8.20.1` / `diwen-mcp@8.20.1` / `diwen-dsh@8.20.1` 三包已发

## 一、本轮四项

| 项 | 结果 |
|---|---|
| ① 仓库角色修正 | ✅ ROADMAP 拓扑表重写：dsh-diwen = dsh 插件专用仓（原写「已弃用（归档）」是错的） |
| ② 主 README 与文档链接归位 | ✅ 标题去掉 `dsh-diwen` 前缀、footer 与 `build-npm` 的文档链接改指主仓 `Pondsi/Diwen` |
| ③ dsh 插件文档站 | ✅ `docs/dsh/`（插件主页 + 强制层说明）由 markdown 生成；`pages.yml` 按仓库挑目录 |
| ④ 下游 README 过期版本号 | ✅ 5 处硬编码版本（`0.3.2`/`^6.7.0`/`v6.3.2`/`^6.4.0`）全部改为指向 `package.json`/npm |

## 二、仓库角色：三个仓三种用途

| 仓库 | 角色 | Pages 发布 |
|---|---|---|
| 本地 + Gitee `pondsi/Diwen` | 全量仓 / 控制面 | — |
| GitHub `Pondsi/Diwen` | **主仓**（核心包 `diwen` 的文档源） | `docs/api` 字义 API 参考 |
| GitHub `Pondsi/dsh-diwen` | **dsh 插件专用仓**（面向 dsh 插件用户） | `docs/dsh` 插件安装与强制层开关 |

三仓六处保持同一 commit，但**站点内容按仓库挑目录**（`pages.yml` 的 `github.repository` 分支）——不是同一份页面放三处，而是同一份代码各自讲各自该讲的。这回答了上两轮挂着的「dsh 要不要只让主仓部署 Pages」：两个仓都要部署，但内容不同。

## 三、主 README 的三处错位

主人指出「其余的仓库不是专门的 dsh 插件」后，README 里三处与之矛盾的地方一并修掉：

1. **标题** `# dsh-diwen — Diwen (迪文) Concept Coordinate System` → `# Diwen (迪文) Concept Coordinate System`。`dsh-diwen` 是插件名；主仓与 npm 包都叫 `diwen`，npm 包页顶着插件名是错的。
2. **footer 链接** `github.com/Pondsi/dsh-diwen` → `github.com/Pondsi/Diwen`。
3. **`build-npm.mjs` 的文档链接**（`GH` 常量与 npm 页的「以仓库 README 为准」链接）同样从 dsh-diwen 改指主仓——核心包的文档源不是插件仓。

修完重建后 npm 包页首行已是 `# Diwen (迪文) Concept Coordinate System`，且无 `dsh-diwen` 残留。

## 四、dsh 插件文档站（docs/dsh）

dsh-diwen 的 Pages 现在讲插件本身，而不是把主仓的 API 文档再放一遍：

- `docs/dsh/index.html` ← `packages/diwen-dsh/README.md`（安装、强制层 seam、三个设置开关、结构、自测、真机验证）
- `docs/dsh/force-usage.html` ← `docs/DSH-FORCE-USAGE.md`（强制层细节）
- 两页互链；站内 `.md` 链接改写为 `.html`
- 与 `docs/api` **共用同一套样式**（`scripts/docs-style.mjs`，从 API 文档生成器里抽出来的）——两个页面两个观感正是要防的漂移

内容从 markdown 生成而不是手写 HTML：手写的第二份迟早与 README 漂移，而 README 才是插件用户真正会读的那份。转换器只覆盖 README 用到的结构（标题/表格/代码块/引用/列表/粗体/行内代码/链接），不做通用 markdown。

`tests/dsh-docs.mjs` 6 项防漂移：两页自包含、主页覆盖 README 全部节标题、三个开关名与安装命令在、强制层页覆盖源文档节标题、互链正确、`.md` 链接已改写、共享样式生效、无残留 markdown 痕迹。

## 五、下游 README：写死的版本号必过期

`diwen-dsh` 的 README 写着「当前版本 0.3.2；核心依赖 ^6.7.0」，`diwen-mcp` 写着「v6.3.2」「^6.4.0」——全都早就不对了（包已到 8.x）。主 README 里还有一处 `diwen-dsh@0.3.2`。

统一改成**指向 `package.json` / npm**（「版本以本包 package.json 与 npm 为准，这里不写死数字，写死必过期」），与 round208 给主 README 做的「去硬编码」同一做法。以后版本号只在一个地方（package.json），README 不会再过期。

## 六、顺带修掉的两个发布脚本 bug

补发 `diwen@8.20.1` 时踩到：

1. **`--dir` 参数根本没被用上**。`scripts/publish-npm.mjs` 的 targets 数组是写死的，`--dir` 被静默忽略，结果去重发了已发布的核心包（npm 拒绝覆盖同版本）。已补上：`--dir` 只发指定那一个。
2. **版本守卫太严**。它拿「范围下限 == 核心版本」比字符串，`^8.20.0` 盖得住 8.20.1 却被误判成不一致。改成真正的 caret/tilde 区间判断（`caretCovers`）。

两个都是「补发单个包」这条路径上才会遇到的，主路径（`--with-downstream` 全发）碰不到——所以留着当坑记。

## 七、回归与发布

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | **720 / 0** |
| `tests/run-standalone.mjs` | **72 / 72**（71 → 72，新增 `dsh-docs`） |
| `tests/dsh-docs.mjs` | **6 / 6**（新增） |
| `tests/api-docs.mjs` | 7 / 7（共享样式后 38.1KB） |
| 其余（find-index 24、char-server 24、find-export 12、api-schema 9、api-snapshot 7、publish-smoke 11、serve-perf 15） | 全绿 |
| 诚实性闸门 / 数据完整性 | OK / OK |

数据文件一个都没动。

| 包 | 版本 | npm README |
|---|---|---|
| `diwen` | **8.20.1** | 标题 `# Diwen (迪文)…`、链接指主仓、无旧版本号 |
| `diwen-mcp` | **8.20.1** | 无旧版本号（`v<版本号>` 占位） |
| `diwen-dsh` | **8.20.1** | 无旧版本号（指向 package.json/npm） |

8.20.0 是在修掉主 README 最后一处旧版本号之前发的，故补发 8.20.1——三包对齐。

## 八、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| dsh-diwen 收到的内容与主仓不同（真分仓） | 目前三仓同 commit、站点按仓挑目录；真分仓要动 sync 机制，属架构决策 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

`semanticApproval=false` 全程恒成立。
