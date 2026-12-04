# 交接文档 · ROUND256 之后

> 写于 2026-12-04 | 仓库角色按主人说明归位；dsh 插件仓有了自己的文档站；三包已发 8.20.1
> 下一会话从这里继续，不要重跑构建链

## 一、当前状态一句话

`dsh-diwen` 现在是名副其实的 dsh 插件仓（Pages 发布 `docs/dsh` 插件文档），主仓与 npm 包不再顶着插件名；下游 README 的硬编码版本号全部去掉了；`diwen@8.20.1` 三包已上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.20.1**；下游 `dependencies.diwen` = `^8.20.0`（补丁版自然覆盖）
- 契约版本：`SCHEMA_VERSION = '1.4.0'`（本轮没动）
- 仓库角色见 `docs/ROADMAP.md` 的「仓库拓扑」表
- 发布：`NPM_TOKEN=xxx node scripts/publish-npm.mjs [--with-downstream | --dir packages/<name>]`
- 三仓六处 ref 一致；站点：主仓 → `docs/api`，dsh 插件仓 → `docs/dsh`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| 仓库角色归位 | ROADMAP 拓扑表重写；主 README 标题/footer/`build-npm` 链接改指主仓 | npm 包页实测无 `dsh-diwen` 残留 |
| dsh 文档站 | `scripts/gen-dsh-docs.mjs` + `docs/dsh/{index,force-usage}.html`；`scripts/docs-style.mjs` 共享样式 | `tests/dsh-docs.mjs` 6/6 |
| pages.yml 按仓挑目录 | `Pondsi/Diwen` → `docs/api`，其余 → `docs/dsh` | 部署后实测两站内容各异 |
| 下游 README 去硬编码版本 | 5 处硬编码版本改指 `package.json`/npm | npm README 实测无旧版本号 |
| 发布脚本两处修复 | `--dir` 真的生效；`caretCovers` 区间判断替代字符串相等 | 补发路径实测 |

**回归终态**：run-all **720/0**、standalone **72/72**、dsh-docs 6/6、api-docs 7/7、find-index 24/24、char-server 24/24、find-export 12/12、api-schema 9/9、api-snapshot 7/7、publish-smoke 11/11、serve-perf 15/15，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 四、发布状态

`diwen@8.20.1` / `diwen-mcp@8.20.1` / `diwen-dsh@8.20.1` 均在 npmjs。三个包的 README 均已无旧版本号；主 README 标题为 `# Diwen (迪文) Concept Coordinate System`。

## 五、下一会话的建议（按价值排序）

1. **dsh-diwen 真分仓**（架构决策，非小事）：目前三仓同 commit，dsh 插件仓里也有全部 Diwen 源码/数据文档。若要它「只装插件」，需要改 `scripts/sync-repos.mjs` 的组装逻辑：dsh-diwen 只收 `packages/diwen-dsh/` + 插件 README + LICENSE。好处是插件用户 clone 下来就是插件；代价是同步机制变复杂、且不再「六处同 commit」。
2. **`docs/dsh` 的转换器边界**：现在只支持 README 用到的 markdown 子集。若 DSH-FORCE-USAGE.md 加了新结构（如嵌套列表、脚注），生成会静默丢内容——`tests/dsh-docs.mjs` 的节标题比对能抓「少了一节」，但抓不住「某段被吞」。真要稳，把转换器换成成熟库（但那会引入依赖）。
3. **主 README 的 `docs/DSH-FORCE-USAGE.md` 相对链接**在 npm 包页会失效（npm 包不含 docs/）。`build-npm.mjs` 只把 `docs/` 开头的链接绝对化了，这一条是裸的 `docs/...` 文字不是链接——可以顺手改成链接并绝对化。
4. **发版前自动查 README 硬编码版本**：`publish-smoke` 可以加一条「三个包的 README 不得出现 `v\d+\.\d+\.\d+` 或 `^\d+\.\d+\.\d+` 形式的版本号」——把本轮这类错挡在发布前。
5. **游标 + 真实数据热更新的端到端测试**（上轮遗留）：合成索引已覆盖语义；等有热更新夹具再做真数据验证。

## 六、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| dsh-diwen 真分仓 | 见第五节 1，架构决策 |
| 索引持久化 | round251 量测后否决 |
| 缓存 TTL / 数据热更新 | 数据静态 |
| 概念链接 overlay / S1–S6 渲染 / 噪声 NL | ROADMAP P2「已设计未实现」 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

## 七、这轮踩的坑

1. **「--dir 参数被静默忽略」**：`publish-npm.mjs` 里 `dirArg` 定义了却没进 targets 数组，`--dir` 等于不存在，结果去重发已发布包、被 npm 拒。参数解析和使用要一起测。
2. **版本守卫拿字符串相等比区间**：`^8.20.0` 盖得住 8.20.1，但 `range.replace(/^[\^~]/,'') !== core` 判成不一致。语义是「范围盖不盖得住」，不是「下限等不等」。
3. **修完 README 才发版**：8.20.0 发出去之后才发现主 README 还剩一处 `diwen-dsh@0.3.2`，只能补 8.20.1。改文档类内容时，发版前把 README 扫一遍。
4. PowerShell 的 `node -e` 遇中文/引号拆参数（本轮又踩一次）；脚本落 `.mjs` 再跑。
5. `v.map(Number)` 映射正则结果数组时，空串变 NaN——解构正则组要显式取 `m[1]`/`m[2]`，别对整个 match 结果做 map。
