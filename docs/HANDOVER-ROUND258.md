# 交接文档 · ROUND258 之后

> 写于 2026-12-04 | 交接文档剩下的可执行项全部落地；P2 三项经查证均不实施（各有明确依据）
> 下一会话从这里继续，**发版流程已改**（见第三节）

## 一、当前状态一句话

发版一条命令搞定（npm 三包 + dsh 仓同步）；`/schema` 的枚举补齐到 21 个、字段 204 个；dsh 仓历史已清成插件专属的单提交；`diwen@8.22.0` 三包已上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.22.0**，下游 `dependencies.diwen` = `^8.22.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'`（本轮没动——枚举是描述性补充，没改形状）
- **推送方式**（上轮定的，没变）：
  - `origin` / `gitee`：`git push <remote> main delivery`
  - `dsh`：**只能走 `node scripts/sync-dsh-repo.mjs`**
- dsh 仓历史：单根提交 `37eee9a`（无父），此后同步是普通追加提交

## 三、⚠️ 发版流程已改

**一条命令**：`NPM_TOKEN=xxx node scripts/publish-npm.mjs --with-downstream`

它现在做三件事：
1. 按依赖顺序发 `diwen` → `diwen-mcp` → `diwen-dsh`（每个都等到 registry 可查）；
2. **自动跑 `scripts/sync-dsh-repo.mjs`** 同步 dsh 仓（免得「npm 新版 + GitHub 旧版」）；
3. 同步失败会报错退出（因为那本身就是不一致状态）。

`--no-dsh-sync` 可跳过第 2 步；`--dir packages/<name>` 只发单个包（不触发同步）。
本机包装：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`。

## 四、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 测试 |
|---|---|---|
| sync 并入发版 | `publish-npm.mjs` 收尾自动跑 sync（`--no-dsh-sync` 可跳过） | 本轮发布实测：发完自动同步，dsh 仓 package.json = 8.22.0 |
| `/schema` 枚举补全 | `composition.confidence` / `phoneticCandidate.method` 等 7 处枚举；补 `char-full`、`find-row-full` 快照 | `api-schema` 9/9（204 字段、21 枚举） |
| 修「混合形状丢子字段」 | `merge` 把 `null`+对象 合并成对象形状 + `alt` 标记；walker 认 `alt` | 字段 185 → 204（子字段回来了） |
| dsh 历史清理 | `sync-dsh-repo.mjs --fresh-history`（根提交 + force-push） | 实测：单提交、无父、站点 200 |

**回归终态**：run-all **720/0**、standalone **72/72**、api-schema 9/9、api-snapshot 7/7（26 份）、api-docs 7/7、publish-smoke 14/14、dsh-docs 8/8、find-index 26/26、char-server 24/24、find-export 12/12、serve-perf 15/15，诚实性闸门 OK，数据完整性 OK。数据文件未改动。

## 五、发布状态

`diwen@8.22.0` / `diwen-mcp@8.22.0` / `diwen-dsh@8.22.0` 均在 npmjs；dsh 仓 `package.json` 同步为 8.22.0。

## 六、P2 三项的定论（本轮查证，别再当待办）

| 项 | 依据 |
|---|---|
| S1–S6 优美渲染 | **主人令存档**（2026-11-21）：「暂不进行句级优美渲染改造；不作为当前路线图承诺」 |
| 概念链接 overlay / 跨语言合并 | 文档定论「不立即执行（公理⑤前置未满足）」；仅中文活跃，被 25 语言排除锁死 |
| 噪声 NL P1/P2/P4/P5 | 文档自带「为什么暂缓：五个实际原因」；需 pycorrector/MacBERT4CSC/Erlangshen/SummaC 等外部模型权重；「实施按需立项」 |

P0 符号矛盾门与 L1/L2/L3 已实现（文档标注 ✅）。**这三项不是「没做」，是「有明确依据不做」**——写在这里以免下轮又被翻出来。

## 七、下一会话的建议（按价值排序）

1. **`/schema` 加「字段版本引入」**：告诉客户端每个字段是哪个 `schemaVersion` 引入的，客户端可以据此做最低版本判断。做法：`RESPONSE_FIELDS` 加 `since: '1.2.0'`，生成器照抄。
2. **`find` 的 `fields=` 与导出列的联动**：目前 `fields=` 只对 json 生效。如果有人想「导出 CSV 但只要 3 列」，现在做不到。可以考虑 `--columns` 参数（与 `FIND_COLUMNS` 的 key 对应），但要先确认导出列契约不被打破。
3. **dsh 仓的 Pages 站点加版本徽章**：插件文档站现在没有版本信息（README 去硬编码后也不写了）。可以从 `package.json` 读版本生成一个徽章，避免「文档站看不出对应哪个版本」。
4. **`sync-dsh-repo.mjs` 加内容校验**：现在它自检「不该出现的目录」（node_modules/data/src…），但没校验「该出现的文件都在」。加一条反向检查更稳。
5. **游标 + 真实数据热更新的端到端测试**（上上轮遗留）：真数据测试已覆盖「重建索引 + 临时变更」，但没有「进程重启后索引重建」这一层。等有热更新夹具再补。

## 八、仍然没做的（诚实清单）

| 项 | 原因 |
|---|---|
| 多语言 25 种 | 用户明确排除 |
| S1–S6 优美渲染 | 主人令存档 |
| 概念链接 overlay | 公理⑤前置未满足 |
| 噪声 NL P1/P2/P4/P5 | 需外部模型权重，按需立项 |
| 索引持久化 | round251 量测后否决 |
| 缓存 TTL / 数据热更新 | 数据静态 |
| 扩展区释义补满 / 义类表外部复核 / 假借率精确值 / 六书 100% | 分别缺证据、外部复核、可商用字表、两轨不可合并 |
| dsh 插件真机验证 | 本机无 dsh CLI |

## 九、这轮踩的坑

1. **数组元素「对象 + null」混着时，形状合并塌成 `mixed`，walker 就不往下走了**——子字段全丢，而表面看字段表是「完整的」（只是少了一层）。只采「水」这类字看不出来，采到「个」才暴露。**教训：形状合并器要能表达「对象 + 可空」，不能用 mixed 一糊了之。**
2. **采样偏差会掩盖缺陷**：`/char/水` 的 composition 恒 null，`/char/个` 恒对象，两者单独都「正常」；只有混着的数组才触发。补快照时要特意找「字段最全」的样本。
3. **块替换脚本的终止条件**（上轮踩过、这轮换了做法）：结构化文档的批量替换，终止条件必须「找不到就报错」，否则会一路删到文件尾。
