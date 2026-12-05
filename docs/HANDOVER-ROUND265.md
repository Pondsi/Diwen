# 交接文档 · ROUND265 之后

> 写于 2026-12-05 | 合并独立复核 + 4 对有损回滚（终态 43 对）+ resolveConcept API；三包发 8.29.0
> 下一会话从这里继续。**合并链路（候选→证明→合并→独立复核→回滚）全部闭合**

## 一、当前状态一句话

47 对合并经未参与原判定的双族（mimo-v2.6-flash + lfm3-omni:2b）独立复核：43 对确认无损、4 对有损即时回滚——合并终态 **43 对**，全程可回滚台账 + CSV 人工复核面；`loadLexicon().resolveConcept()` 提供桩解引用；`diwen@8.29.0` 上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.29.0**，下游 `dependencies.diwen` = `^8.29.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'` 不变
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`
- **合并终态口径**：43 对（data/zh-concept-merged.json）；drop 留 `mergedInto` 桩；**词形表不动**（缺陷 #111 不变式）；消费端 `resolveConcept` 解引用
- **动 roots 的收尾清单**：`node scripts/pack-data.mjs` 重建 LMDB/Merkle（否则 perf-integration 红）

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| 独立复核 | `scripts/qa/concept-merge-audit.mjs`（判定口径：显式否决才算 fail） | 43 pass / 4 fail（尖利/脚本/出身/运营商） |
| 有损回滚 | 4 对改判 skip 后重放 43 对（备份+SHA256） | run-all 720/0 + standalone 73/73 |
| resolveConcept | `src/lexicon/index.js` + `tests/lexicon-resolve.mjs` | 5/5（链/环/断链/真实桩） |
| 台账 CSV | `data/zh-concept-merged-audit.csv` | 入库 |

**回归终态**：run-all **720/0**、standalone **73/73**、integrity OK、grounding honest OK、publish-smoke 14/14。

## 四、发布状态

`diwen@8.29.0` / `diwen-mcp@8.29.0` / `diwen-dsh@8.29.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 | 不做 | 用户明确排除 |
| 已否决工程项（S1–S6 / 索引持久化 / 缓存失效 / 噪声 P3 GEC / ASR 解耦项） | 不做或解耦 | 书面依据（ROADMAP P2） |
| 166 对未过线合并 + 4 对审计回滚 | 留档 | 新证据才复议；台账/CSV/证明记录俱在 |
| 噪声层生产启用 | 等部署条件 | 影子流量→noise-evolve→批阈值→逐层开 |
| P1 三族召回生产化 | 可直接采纳 | 配置级（2/3 门 + 三模型），实测 8/8 |
| 扩展区释义补满 / 义类外核 / 假借率 / 六书 100% | 缺前提 | 缺证据/外部复核/字表/两轨不可合并 |

## 六、下一会话的建议（按价值排序）

1. **合并链路已闭合，无必须项**。若要继续，价值最高是**噪声层影子启用**（等部署侧流量条件）。
2. **可选**：4 对审计回滚项（尖利/脚本/出身/运营商）值得单独看一眼 mimo 的 `lost` 理由（在 tmp/concept-merge-audit.json）——若将来人工确认有损判断错了，可从台账改判重合并。
3. **可选**：`resolveConcept` 在 MCP/CLI 暴露（消费端便利）。
4. **不要重开**已否决项（略）。

## 七、这轮踩的坑

1. **裁判坏了 ≠ 被审对象坏了**：首轮复核 0/47 全「失败」，根因是 d3:4b 不支持 chat（`does not support chat`）全程没跑成。审计类脚本必须区分「显式否决 / 解析失败 / 通过」三态，把工具故障与真实反对分开，否则会把 43 个好合并全回滚掉。
2. **换裁判前先探针**：ollama 里 `d3:4b`/`clef` 都不支持 chat（embedding/补全型）；`lfm3-omni:2b`（Liquid AI）可 chat 且是真正独立家族。一行探针脚本省一轮全量重跑。
3. **回滚走「恢复备份+改判重放」而不是就地逆操作**：合并动了 roots/义项两层还有二次去重，就地逆操作极易漏；恢复备份 + proofs 改判 + 重放 apply 是干净路径（台账也自动重建）。
