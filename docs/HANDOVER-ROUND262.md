# 交接文档 · ROUND262 之后

> 写于 2026-12-05 | 噪声 NL P1/P2/P4/P5 立项落地 + 合并候选双族复筛 + dsh 真机验证关闭；三包发 8.26.0
> 下一会话从这里继续。**计划内任务再度收口**——剩余项均属「等主人裁定 / 可选项 / 明确不做」

## 一、当前状态一句话

噪声门补齐 P1（CSC 集成）/P2（误用 NLI）/P4（篇章矛盾）/P5（自进化账本）四层（默认关、opt-in、带校准实测）；合并候选经 gemma3 第二族复筛提纯为 223 对双族确认；dsh 真机验证 ALL PASS 关闭历史遗留；`diwen@8.26.0` 上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.26.0**，下游 `dependencies.diwen` = `^8.26.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'` 不变
- **推送方式**：`origin`/`gitee` 用 `git push <remote> main delivery`；**`dsh` 只能走 `scripts/sync-dsh-repo.mjs`**（发版流程自动跑）
- 发版一条命令：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`
- **模型使用授权（评审者令，两轮确认）**：Ollama 全部模型 + MiMo 族均可用于双族/多族评审与噪声层推理

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| 噪声 NL 四层 | `src/mapping/noise-layers.js` + `scripts/qa/noise-evolve.mjs` | zh-noise-gate 13/13；run-all 720/0；standalone 72/72 |
| 校准实测 | `scripts/qa/noise-calibrate.mjs` → NOISY-INPUT-HANDLING.md §9.5 | P1 3/8 零错纠零 FPR；P2 3/6 误报 1；P4 8/8 零误报 |
| 合并候选 C 级 | `sense-merge-candidates.mjs verify`（gemma3 逐对复判 338 对） | 双族确认 223 / 否决 115；docs/SENSE-MERGE-CANDIDATES.md 分层 |
| dsh 真机验证 | `F:\DeepSeek Harness\apps\cli\lib\bin.js` + profile smoke + `diwen-dsh@8.25.0` | selftest 15 项 ALL PASS |

**回归终态**：run-all **720/0**、standalone **72/72**、publish-smoke 14/14。数据文件本轮零改动。

## 四、发布状态

`diwen@8.26.0` / `diwen-mcp@8.26.0` / `diwen-dsh@8.26.0` 均在 npmjs；core.mjs 含 noise-layers；dsh 仓自动同步（徽章 v8.26.0）。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 | 不做 | 用户明确排除 |
| S1–S6 优美渲染 / 跨语言合并 / 索引持久化 / 缓存失效 | 不做 | 均有书面依据（主人令 / 公理⑤ / 量测否决 / 无需求） |
| 噪声 P3 GEC 调序（MuCGEC+EARM） | 未立项 | 设计文档保留项；本轮 P1/P2/P4/P5 已够主线，GEC 属调序增强 |
| 噪声 P1 词库内同音错（在/再） | 解耦 | 归 ASR-CLEANUP-PROJECT（与迪文解耦，勿并回） |
| **合并候选实际合并** | **等主人裁定** | 223 对双族确认 ≠ 合并裁定（CONCEPT-MERGE-DECISION 默认不合并）；请主人定粒度与范围 |
| verifiedBy 形态统一 | 可选项 | 19.3 万条字符串形态；审计脚本已兼容；统一需备份立项 |
| 扩展区释义补满 / 义类外核 / 假借率 / 六书 100% | 缺前提 | 缺证据/外部复核/可商用字表/两轨不可合并 |
| P1 语义审定 / 修复队列 / P1.2 ±3pp | ✅ 已清零/已达成 | round261/181，见 ROADMAP |

## 六、下一会话的建议（按价值排序）

1. **合并候选的合并裁定**（等主人拍板）：223 对双族确认里 A 级 3 对定义全等是零风险起点（如 借助#jie_zhu / 借助#rely_on_help）。裁定口径建议：先全等对、后近重复对；每批合并走备份+SHA256+回归。
2. **噪声层生产启用路径**：当前默认全关。若要上线，建议顺序——先用 P5 账本在影子流量记 1-2 周 → noise-evolve 看分布 → 人工批阈值 → 逐层开（先 P4 符号+模型，后 P2，最后 P1）。P2 那 1/6 误报提醒：生产前加人工抽核环。
3. **召回提升路线**（可选）：P1 换专用 CSC 权重（MacBERT4CSC 类，许可 Apache-2.0）或加第三族投票；属调参换后端，无架构改动。
4. **不要重开已否决项**（同前，略）。

## 七、这轮踩的坑

1. **`resolveProvider` 的显式 undefined 会吃掉预设**：`{...preset, ...spec}` 里 `baseURL: undefined` 会覆盖预设值然后校验抛错。传 opts 时可选字段只在真有值时展开（`...(opts.baseURL ? {baseURL} : {})`）。noise-gate.js 里旧的同款写法在 mock 测试下没暴露，接真模型才炸。
2. **测试造词前先查词库**：`按步就班`（错形）居然在词库里，导致「词库外目标」的用例被目标过滤静默清空、断言 0≠1。造词库外测试词要用真查过 have.has 的形近变体（如日文歩）。
3. **dsh profile 模板预置旧版本范围**：`dsh plugin add diwen-dsh` 会满足模板里 `^0.4.3` 而不是装 latest；验证新版本必须显式 `add diwen-dsh@<version>`，装完用 node_modules 里的 package.json 复核版本号。
