# 迪文路线图（2026-12-04 更新）

## 当前状态
| npm | diwen@8.23.0 / diwen-mcp@8.23.0 / diwen-dsh@8.23.0（下游依赖核心 ^8.23.0；契约 schemaVersion 1.4.0） | 维度 | 数值 |
|---|---|
| 概念数 | 218,529（194 语义场） |
| 语义审定覆盖 | verified **149,596** / 待定 67,353 ≈ **69.0%** |
| abstract1 场占比 | 37.5%（两族一致写场 6,642 后） |
| npm | `diwen@8.22.0` / `diwen-mcp@8.22.0` / `diwen-dsh@8.22.0`（下游依赖核心 `^8.22.0`；契约 schemaVersion 1.4.0） |
| 许可 | 署名即用：任何使用/修改/再分发/引用片段都须保留作者 **Pondsi** |
| API 文档站 | <https://pondsi.github.io/Diwen/>（GitHub Pages，由 `.github/workflows/pages.yml` 发布 `docs/api`） |
| 回归 | run-all 720/0 + SELFTEST OK、standalone 72/72、typecheck 0（本机未装 tsc 时跳过） |

## 仓库拓扑（2026-12-04 真分仓）

| 仓库 | 角色 | 内容与站点 |
|---|---|---|
| 本地 `Diwen` + Gitee `pondsi/Diwen` + GitHub `Pondsi/Diwen` | **全量仓 / 控制面 / 主仓** | 全部源码、数据、文档、测试；Pages 发布 `docs/api`（字义 API 参考） |
| GitHub `Pondsi/dsh-diwen` | **dsh 插件专属仓（真分仓）** | **只有插件**：`index.js`/`package.json`/`skills/`/`README.md` + `docs/`（插件文档站）；Pages 发布 `docs/` |

**推送方式不同**（重要）：

- 本地 → `origin`/`gitee`：`git push <remote> main delivery`（两仓四处同 commit）
- 本地 → `dsh`：**只能走 `node scripts/sync-dsh-repo.mjs`**——它把「插件包 + 插件文档站」
  组装成插件专属树，在 dsh/main 之上提交后推送。直接 `git push dsh` 会把全量内容推回去
  （会被拒：非快进；若真要破坏需 force，别做）。

dsh-diwen 仓库根就是 npm 包 `diwen-dsh` 的内容，`dsh plugin add ./克隆目录` 直接可用。
历史已于 round258 清理为单根提交（`--fresh-history`），旧的 Diwen 全量内容在该仓不再可达
（主仓与 Gitee 仍保留全部内容与历史）。

## P1 数据质量（进行中）

1. **语义审定**：余 67,353 义。缺第二族票的由本地 35B 补票（余约 6 千），修复后义项走「修复后重投」（v5 规则：提出修正者不得自批）。
2. **修复队列**：5,861 义已按双族一致 needs-fix 修好定义，待在 ollama 空窗用 qwen3:8b + mimo 双族复审后升级。
3. **剔除台账**：`data/zh-sense-candidates-rejected.json` 214 义（生造词/污染词），保留可回滚。
4. **概念合并候选**：多义面存在大量近义重复义项（如「论述并证明」vs「用论据表明为真」），已随弃权项记录，待出合并清单。

## P1.2 gold 重建（进行中）

- 目标：把 gold 从 1,024 义扩到 1,061 对规模，重启 ±3pp 认证。
- 方法：义项定义 → 受控生成句 → **异族盲标**（选项用义项定义、允许弃权）。
- 现状：句源 96 对；盲标 42 句（36 判对 / 2 判错 / 4 弃权）；新 gold 上机械基线 0.2778（36 句，CI 宽）。
- 下一步：扩到 792 个多义面义项对，用同词兄弟义项做干扰，收紧 CI 至 ±3pp。

## P2（已设计未实现 —— 三项均**不实施**，依据见下）

> round258 核实：这几项不是「没做」，是各有明确依据不做。写清楚以免反复翻出来。

- **25 语言独立映射**：主人令暂停（用户本轮再次确认排除）
- **概念链接 overlay（T2 链接）**：政策已定，但「不立即执行任何跨语言合并——当前仅中文活跃，公理⑤前置未满足」；被 25 语言排除锁死，前提不成立
- **S1–S6 优美渲染**：**2026-11-21 主人令存档备用**，「暂不进行句级优美渲染改造；不作为当前路线图承诺」
- **噪声 NL 的 P1/P2/P4/P5**：设计文档自带「为什么暂缓：五个实际原因」；需 pycorrector/MacBERT4CSC、Erlangshen、SummaC 等外部模型权重，「实施按需立项」（P0 符号门与 L1/L2/L3 已实现）
- 分发渠道：Gitee ✅ / npmmirror 镜像 ✅ / 插件市场 = `diwen-dsh` 经 npm（真机验证需 dsh CLI，本机未装）

## P3 工程（round259 更新）

- ✅ `find` 预建倒排索引：单轴查询 O(命中数)，端到端 P95 135ms → 2.54ms（round250）
- ✅ 响应契约 `schemaVersion` + 形状快照（round250，1.1.0 起含聚合例字）
- ✅ API 文档站上线 GitHub Pages（round250）
- ✅ `liushuSource` 暴露到 HTTP `/find`（round251）
- ✅ `/find` 按轴聚合 `groupBy` + CLI `--group-by`（round251，8 条轴）
- ✅ 聚合每组例字 `sample=N`（round252，HTTP + CLI）
- ✅ `/schema` 机器可读契约自述（round252，6 端点 / 147 字段，由契约 + 快照生成并防漂移）
- ✅ 发版顺序脚本化 `scripts/publish-npm.mjs --with-downstream`（round252）
- ✅ 下游包对齐：`diwen-mcp` / `diwen-dsh` 依赖 `diwen ^8.17.0`（round251 起，随版更新）
- ❌ 索引持久化 —— round251 量测后否决：净省 18.1ms（冷启动 5.4%），首次多付 60.4ms 且引入缓存失效面。证据 `docs/bench-index-persist.json`
- ✅ `/schema` 字段级枚举 + 可空 / 可缺 / 可数组声明位（round253，185 字段 / 14 枚举）
- ✅ 同轴多值 OR（`class=甲,乙`）与 `sort` 参数（round253：strokes / char / cp / meaning-first）
- ✅ Pages 部署加健康检查（round252b：artifact 可见性轮询 + 部署后 200 校验）
- ✅ `/find` 的 `fields=` 投影与 `after`/`nextCursor` 游标翻页（round254）
- ✅ 义阙判据全仓库单定义 `isGapSource`（round254）
- ✅ CLI 的 `--fields` / `--after` 与 HTTP 对齐（round255）
- ✅ 游标稳定性测试（合成索引，数据变更后旧游标仍正确，round255）
- ✅ 导出响应 `x-next-cursor` 游标头（游标字形段改 U+XXXX 纯 ASCII，round255）
- ✅ dsh-diwen 真分仓：`scripts/sync-dsh-repo.mjs` 组装插件专属树（round257）
- ✅ 发版前自动查 README 硬编码版本号（`publish-smoke` A3，round257）
- ✅ 游标稳定性测试升级到真数据（55,000 条真记录，round257）
- ✅ sync 并入发版流程：`publish-npm --with-downstream` 自动同步 dsh 仓（round258）
- ✅ `/schema` 枚举补全到 21 个 + 修「混合形状丢子字段」缺陷（round258，字段 185→204）
- ✅ dsh 仓历史清理为单根提交（round258，`--fresh-history`）
- ✅ /schema 字段引入版本 since + 导出列裁剪 columns=（round259）
- ✅ dsh 文档站版本徽章 + sync 先刷文档（round259）
- ✅ sync 正向校验：11 个必需文件 + package.json name（round259）
- ✅ /schema 字段按端点标注 usedIn（实测快照观测到的端点清单，round260）
- ✅ /schema 行键↔导出列换算表 exportColumns（由 FIND_COLUMNS 单一来源生成，round260）
- ✅ 性能基线复测 docs/bench-serve-2026-12.json（round260；绝对值跨会话不可比）
- ⬜ 缓存失效与索引失效一起设计（数据仍是静态的，暂无需求）

**工程侧可执行计划已收口**（round260 收掉了 round259 交接文档 §六 的全部可执行建议）。剩余项均有「明确不做」或「缺前提」依据，见 docs/HANDOVER-ROUND260.md 第五节；真正的下一步是数据侧（P1 语义审定 / P1.2 gold），需要可用的模型投票环境。

## 工程纪律（不变）

- `semanticApproval=false`；机械共识 ≠ 语义批准，分歧诚实悬置
- 改数据必先备份 + SHA256；共享 data/src/tests 仅主线串行写
- 回归必须全绿：run-all 720/0 + standalone 72/72 + typecheck 0
- holdout 116 条冻结
- 凭据只入内存/临时文件，不落仓库，用毕即删
