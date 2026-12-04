# ROUND257 状态报告

> 2026-12-04 | 上轮五个建议全部落地；`dsh-diwen` 完成真分仓
> `diwen@8.21.0` / `diwen-mcp@8.21.0` / `diwen-dsh@8.21.0` 三包已发

## 一、本轮五项

| 建议（HANDOVER-ROUND256 §5） | 结果 |
|---|---|
| ① dsh-diwen 真分仓 | ✅ `scripts/sync-dsh-repo.mjs` 组装插件专属树；dsh 仓根就是 npm 包 `diwen-dsh` 的内容 |
| ② 发版前自动查 README 硬编码版本 | ✅ `publish-smoke` A3：四类版本写法一票否决，命中全部 5 个历史 bug |
| ③ DSH-FORCE-USAGE.md 链接绝对化 | ✅ 改成 markdown 链接，`build-npm` 自动绝对化到主仓 |
| ④ dsh 文档转换器加固 | ✅ 补有序/嵌套列表、分隔线、斜体；新增逐行片段覆盖检查（不丢内容） |
| ⑤ 游标稳定性测试升级到真数据 | ✅ 55,000 条真记录上临时变更 + 重建索引验证 |

## 二、真分仓：dsh-diwen 现在就是插件本身

**之前**：三仓同 commit，dsh-diwen clone 下来是整个 Diwen（55,000 字数据文档、构建脚本、测试）——插件用户要的只是插件。

**现在**：`Pondsi/dsh-diwen` 的根目录 = npm 包 `diwen-dsh` 的内容：

```
dsh-diwen/
├── README.md          ← 插件文档（安装、强制层 seam、三个开关）
├── package.json       ← 依赖 diwen ^8.21.0
├── index.js / cordis.patch.yml / selftest.mjs / LICENSE
├── skills/diwen/SKILL.md
├── docs/              ← 插件文档站（index.html + force-usage.html + 源 md）
└── .github/workflows/pages.yml   ← 插件专属版（发 docs/）
```

`dsh plugin add ./克隆目录` 直接可用；Pages 发布 `docs/` 插件文档（已验证：站点含 `forceSystemPrompt`、不含字义服务标题）。

**做法**：`scripts/sync-dsh-repo.mjs` 在临时 worktree 里把 dsh/main 的树替换成插件专属内容，**在历史之上提交**后推到 dsh 的 main/delivery——**不需要 force**。历史里仍保留旧的 Diwen 内容（未 force-push）；要连历史一起清掉是单独的、不可逆的决定。

**推送方式从此不同**（写进了 ROADMAP）：

- 本地 → `origin`/`gitee`：`git push <remote> main delivery`（同 commit）
- 本地 → `dsh`：**只能走 `node scripts/sync-dsh-repo.mjs`**。直接 `git push dsh` 会把全量内容推回去——git 会以非快进拒绝（两者的树已分叉），但别去试。

## 三、README 硬编码版本：发版前的自动闸

同类错已犯三次（`diwen-dsh@0.3.2`、`依赖 ^6.7.0`、日志示例 `v6.3.2`）。`publish-smoke` 新增 A3，四类写法一票否决：

| 拦 | 不拦 |
|---|---|
| `diwen-mcp@6.3.2`（包版本钉死） | `What's new in 6.15.0`（changelog，历史事实） |
| `^6.7.0` / `~8.20.0`（依赖范围钉死） | `diwen 6.3.0 起含 X`（历史事实） |
| `v6.3.2 ready`（日志示例版本） | `schemaVersion 1.4.0`（裸版本号） |
| `当前版本 0.3.2` | |

验证：5 个历史 bug 字符串全部命中，3 类合法历史表述零误报。冒烟测试 11 → 14 项。

## 四、文档链接绝对化

主 README 里 `docs/DSH-FORCE-USAGE.md` 是裸文字（不是链接），npm 包页上点不动也不指向任何地方。改成 markdown 链接后 `build-npm.mjs` 的既有逻辑自动绝对化为 `https://github.com/Pondsi/Diwen/blob/main/docs/DSH-FORCE-USAGE.md`——npm 包不含 `docs/`，所以必须指向主仓的公开路径。

## 五、dsh 文档转换器加固

**补格式**：有序列表（DSH-FORCE-USAGE.md 有 6 处 `1. `，此前被当普通段落渲染）、嵌套列表、水平分隔线、斜体。

**防丢内容**（更重要）：`tests/dsh-docs.mjs` 新增逐行片段覆盖检查——把源 markdown 每一行剥掉语法后当文本片段，逐个去**剥掉 HTML 标签后的纯文本**里找；找不到就是丢了。表格逐格查、代码块行按原文查。

两个实现细节值得记：①比对必须剥 HTML 标签，否则 `<code><a>diwen</a></code>` 这类标签会打断连续文本、误报"丢了"；②表格单元格内的反引号也要剥，否则 `` `forcePreStep` `` 匹配不到 `<code>forcePreStep</code>`。

配了反向自检（挖掉一个真实片段必须被判定为"丢"）与格式断言（有序列表必须是 `<ol>`）。dsh-docs 6 → 8 项。

## 六、游标稳定性：真数据上再验一遍

第 17 项的合成索引证明了语义；这一项在**真数据分布**上做：55,000 条真记录、真实笔画分布、真实义阙比例、真实桶大小。

做法：建索引 A → 取第 200 条为游标 → 临时把第 50 条真记录的笔画改成 999（挪到队尾，行号整体位移）→ 建索引 B → 用 A 的旧游标在 B 上翻完。

断言：结果必须逐条等于「B 中该键之后的全部记录」、无重复、游标行本身不再出现、挪走的记录出现在结果里；对照断言 offset=201 给出的是另一批字。临时改动用 try/finally 还原。find-index 24 → 26 项。

## 七、回归与发布

| 套件 | 结果 |
|---|---|
| `tests/run-all.js` | **720 / 0** |
| `tests/run-standalone.mjs` | **72 / 72** |
| `tests/publish-smoke.mjs` | **14 / 14**（11 → 14） |
| `tests/dsh-docs.mjs` | **8 / 8**（6 → 8） |
| `tests/find-index.mjs` | **26 / 26**（24 → 26） |
| 其余（api-docs 7、api-schema 9、api-snapshot 7、char-server 24、find-export 12、serve-perf 15） | 全绿 |
| 诚实性闸门 / 数据完整性 | OK / OK |

数据文件一个都没动。

| 包 | 版本 | 备注 |
|---|---|---|
| `diwen` | **8.21.0** | npm README 的 DSH-FORCE-USAGE 链接已绝对化到主仓 |
| `diwen-mcp` | **8.21.0** | — |
| `diwen-dsh` | **8.21.0** | 插件 README 与仓库同步 |

## 八、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| dsh 仓历史里的旧 Diwen 内容 | 未 force-push；清历史是单独的、不可逆的决定 |
| 索引持久化 | round251 量测后否决（净省 18.1ms / 冷启动 5.4%） |
| 缓存 TTL / 数据热更新 | 数据静态，暂无需求 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

`semanticApproval=false` 全程恒成立。
