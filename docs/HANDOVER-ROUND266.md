# 交接文档 · ROUND266 之后

> 写于 2026-12-05 | 五裁判终裁（终态 46 对合并）+ resolveConcept 暴露 MCP/CLI + P5 影子闭环；三包发 8.30.0
> 下一会话从这里继续。**合并链路与噪声层闭环均已演练完毕**——剩余项全部「等部署条件 / 可选 / 有据不做」

## 一、当前状态一句话

4 对审计分歧经五裁判多数终裁：3 对重合并、1 对（尖利）维持回滚——合并终态 **46 对**；`diwen_describe`/`diwen concept` 对合并桩自动解引用（带 resolvedFrom）；噪声门 P5 影子闭环走通（36 句、干净句零误报、evolve 判分布健康）；`diwen@8.30.0` 上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.30.0**，下游 `dependencies.diwen` = `^8.30.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'` 不变
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`
- **合并终态口径**：46 对（data/zh-concept-merged.json）；桩式 + 词形不动 + resolveConcept 解引用
- **动 roots 收尾**：`node scripts/pack-data.mjs` 重建 LMDB/Merkle

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| 五裁判终裁 | `scripts/qa/concept-merge-adjudicate.mjs`（多数≥3，解析失败不入分母） | 脚本/出身/运营商 re-merge、尖利 stay |
| resolveConcept 暴露 | `describeConcept` 解引用 + `resolvedFrom`；MCP 说明、CLI 提示 | zh-pipeline-e2e I2 段；zh-pipeline-e2e 全过 |
| P5 影子闭环 | `scripts/qa/noise-shadow-run.mjs` → 账本 → `noise-evolve.mjs` | 36 句；干净句 0 误报；矛盾 12/12 |

**回归终态**：run-all **720/0**、standalone **73/73**、integrity OK、grounding honest OK、publish-smoke 14/14。

## 四、发布状态

`diwen@8.30.0` / `diwen-mcp@8.30.0` / `diwen-dsh@8.30.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 | 不做 | 用户明确排除 |
| 已否决工程项（S1–S6 / 索引持久化 / 缓存失效 / 噪声 P3 GEC / ASR 解耦项） | 不做或解耦 | 书面依据（ROADMAP P2） |
| 尖利 一对合并 | **维持回滚** | 五裁判 2/5 判有损；复议须新证据 |
| 噪声层生产启用 | **只差部署流量** | 影子闭环已走通（三族配置 + evolve 健康）；接生产按影子→批阈值→逐层开 |
| P1 三族召回生产化 | 可直接采纳 | 配置级，实测 8/8 零错纠 |
| 扩展区释义补满 / 义类外核 / 假借率 / 六书 100% | 缺前提 | 缺证据/外部复核/字表/两轨不可合并 |

## 六、下一会话的建议（按价值排序）

1. **无必须项**。合并与噪声两条线都已收口到「只差外部条件」。
2. **噪声层生产接入**（等部署）：一切就绪——三族配置、P5 账本、evolve 报告、逐层开启顺序（P4→P2→P1）都验证过。
3. **可选**：P5 账本加事件来源标签（test/shadow/prod），evolve 报告就不会混入测试夹具事件。
4. **不要重开**已否决项与「尖利」合并（除非新证据）。

## 七、这轮踩的坑

1. **单族票有方差，面板才定案**：mimo 对「脚本」先判不覆盖（审计）后判覆盖（终裁 5/5）——同模型两次投票翻转，温度 0.1 也挡不住。终裁用五裁判多数而不是加权信任某一族；「尖利」三票一致判有损才维持回滚。
2. **P5 账本只追加会混入夹具事件**：noise-gate 测试的隐私断言本身会往账本记一条 MISUSE 事件，evolve 聚合时混进影子统计（42=36 影子+6 夹具）。账本语义「只追加」没错，但聚合器/记录器该带来源标签——已列入可选项。
3. **幂等 apply 是合并类工具的必备属性**：终裁重合并走「改判 proofs + 清台账 + 重放 apply」，已合并的 43 对在重放中零副作用（重映射 5、去重 3 全部来自新增 3 对）——幂等设计让回滚/重合并都变成安全操作。
