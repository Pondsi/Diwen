# 交接文档 · ROUND257 之后

> 写于 2026-12-04 | 上轮五个建议全部落地；dsh-diwen 完成真分仓；三包已发 8.21.0
> 下一会话从这里继续，**注意推送方式已变**（见第二节）

## 一、当前状态一句话

`dsh-diwen` 现在就是插件本身（仓库根 = npm 包 `diwen-dsh` 的内容，Pages 发插件文档）；发版前有 README 硬编码版本的自动闸；游标稳定性在真数据上验过；`diwen@8.21.0` 三包已上线。

## 二、⚠️ 推送方式已变（最重要的一条）

- **本地 → `origin` / `gitee`**：`git push <remote> main delivery`（同 commit，四处）
- **本地 → `dsh`**：**只能走 `node scripts/sync-dsh-repo.mjs`**——它组装插件专属树，在 dsh/main 之上提交后推送。

直接 `git push dsh` 会把全量 Diwen 内容推回去。git 会以非快进拒绝（两边的树已分叉），但别去试，更不要 force。dsh 仓的更新**必须**经 sync 脚本（它会把 `packages/diwen-dsh/` 的最新内容与 `docs/dsh/` 的最新文档站同步过去）。

## 三、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.21.0**，下游 `dependencies.diwen` = `^8.21.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'`（本轮没动）
- dsh 仓的树由 `scripts/sync-dsh-repo.mjs` 组装（内容源：`packages/diwen-dsh/` + `docs/dsh/`）
- 站点：主仓 → `docs/api`（字义 API 参考）；dsh 仓 → `docs/`（插件文档）

## 四、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| dsh 真分仓 | `scripts/sync-dsh-repo.mjs`（worktree 组装 + 提交推送，不 force）；主仓 `pages.yml` 简化为只发 `docs/api` | 推送后实测 dsh 仓树 = 插件包、站点 = 插件文档 |
| README 版本闸 | `publish-smoke` A3（四类版本写法一票否决） | 验证命中 5 个历史 bug、3 类合法表述零误报 |
| 链接绝对化 | 主 README 的 DSH-FORCE-USAGE 改链接，`build-npm` 自动绝对化 | npm README 实测含主仓绝对链接 |
| 转换器加固 | 有序/嵌套列表、分隔线、斜体；逐行片段覆盖检查 + 反向自检 | `dsh-docs` 6→8 |
| 真数据游标测试 | 55,000 条真记录临时变更 + 重建索引 | `find-index` 24→26 |

**回归终态**：run-all **720/0**、standalone **72/72**、publish-smoke 14/14、dsh-docs 8/8、find-index 26/26、api-docs 7/7、api-schema 9/9、api-snapshot 7/7、char-server 24/24、find-export 12/12、serve-perf 15/15，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 五、发布状态

`diwen@8.21.0` / `diwen-mcp@8.21.0` / `diwen-dsh@8.21.0` 均在 npmjs。三份 README 均无硬编码版本号（`publish-smoke` A3 拦着）。

## 六、下一会话的建议（按价值排序）

1. **`docs/dsh` 与 dsh 仓的文档是两份生成物**：`docs/dsh/` 在主仓（给 sync 脚本取用），`docs/` 在 dsh 仓（给 Pages）。改了源文档要跑 `gen-dsh-docs.mjs` **再跑 `sync-dsh-repo.mjs`**，漏第二步站点就不更新。
2. **`sync-dsh-repo.mjs` 应该在发版流程里自动跑**。现在它是手动步骤——可以并入 `scripts/publish-npm.mjs --with-downstream`（发完 npm 包后同步一次 dsh 仓），或者在 README 的发版清单里写死。
3. **dsh 仓历史清理**（需你决定）：历史里仍保留旧的 Diwen 全量内容（含数据文档）。要清掉需 force-push 一个新历史——不可逆，且会让已 clone 的人无法 pull。若 dsh 仓没有外部使用者，清掉更干净。
4. **`/schema` 的字段级枚举补全**：还有 4 个枚举型字段没标（如 `grounding` 已标，但 `liushuFinal.from` 的取值域没标）。做法：在 `RESPONSE_FIELDS` 里补 `enum`，生成器会自动核对。
5. **转换器换成成熟库**：现在的 markdown 子集转换器覆盖了两份源文档的全部结构，但源文档一加新结构（脚注、嵌套表格、定义列表）就会降级渲染。覆盖检查能抓「丢内容」，抓不住「格式降级」。要更稳就引入依赖，但那与零依赖的取舍冲突——建议保持现状，加结构时记得补转换器。

## 七、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| dsh 仓历史清理 | 需你决定（force-push，不可逆） |
| 索引持久化 | round251 量测后否决 |
| 缓存 TTL / 数据热更新 | 数据静态 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

## 八、这轮踩的坑

1. **块替换脚本的终止条件没兜住**，把 ROADMAP 后半段全删了（靠 `git checkout` 恢复）。改结构化文档要么用编辑工具，要么终止条件必须有"找不到就报错"的兜底。
2. **HTML 里标签会打断连续文本**，拿 markdown 片段直接子串匹配会误报"丢了内容"。比对必须在剥标签后的纯文本上做。
3. **表格单元格里的行内语法**（反引号）也要剥，否则 `` `forcePreStep` `` 匹配不到 `<code>forcePreStep</code>`。
4. **`git push dsh` 从本轮起是错的**（见第二节）。这是最容易在下一轮犯的错——因为它长得和另外两个一样。
