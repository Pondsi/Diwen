# 交接文档 · ROUND264 之后

> 写于 2026-12-05 | 主人裁定「逐对 M1-M4 证明后合并概念」已执行：47 对过线合并、166 对证明留档；三包发 8.28.0
> 下一会话从这里继续。**合并裁定的第一阶段（同概念）与第二阶段（跨概念 M1-M4）均已完成**

## 一、当前状态一句话

213 对跨概念候选逐对走完 M1-M4 证明：47 对过线并以「桩式、词形不动」口径合并（台账可回滚），166 对因真实概念差异（处所/过程、宽/窄义、gold 冻结）诚实留档不合并——政策「大部分不可合并」的结构性预言应验。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.28.0**，下游 `dependencies.diwen` = `^8.28.0`
- 契约版本：`SCHEMA_VERSION = '1.4.0'` 不变
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`
- **合并口径（本轮定稿）**：drop 节点留 `mergedInto` 桩（id 连续/条数不变）；**词形表一律不动**（缺陷 #111 不变式满强度）；义项 concept 引用重映射到 keep；gold/holdout/歧义句/词形锁定引用不破；改 roots 后必须 `node scripts/pack-data.mjs` 重建 LMDB/Merkle

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| M1-M4 证明器 | `scripts/qa/concept-merge-m1m4.mjs` + `concept-merge-m1-model.mjs`（M1 语义覆盖双族） | 证明记录 tmp/concept-merge-proofs.json |
| 合并执行 | 47 对桩式合并 + 义项重映射 100 + 二次去重 63 | run-all 720/0 + standalone 72/72 + integrity OK |
| 台账 | `data/zh-concept-merged.json`（入库）+ `data/zh-sense-merged.json`（round263） | 可回滚（备份在 tmp/mimo-p1-work/backup/） |

**回归终态**：run-all **720/0**、standalone **72/72**、integrity OK、grounding honest OK、publish-smoke 14/14。

## 四、发布状态

`diwen@8.28.0` / `diwen-mcp@8.28.0` / `diwen-dsh@8.28.0` 均在 npmjs；data.enc 121 文件；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 | 不做 | 用户明确排除 |
| S1–S6 / 索引持久化 / 缓存失效 / 噪声 P3 GEC / 词库内同音错 | 不做或解耦 | 书面依据（ROADMAP P2 / ASR-CLEANUP） |
| 跨概念 166 对未过线者 | **证明留档，不合并** | M1-M4 未过（真实概念差异为主）+ 12 对 gold 双侧冻结；要复议须新证据 |
| 噪声层生产启用 | 等部署条件 | 影子流量→noise-evolve→批阈值→逐层开（P4→P2→P1） |
| P1 召回生产化 | 可直接采纳 | 三族 2/3 门实测 8/8（零错纠），换配置即可 |
| 扩展区释义补满 / 义类外核 / 假借率 / 六书 100% | 缺前提 | 缺证据/外部复核/字表/两轨不可合并 |

## 六、下一会话的建议（按价值排序）

1. **合并收尾复核**（小）：47 对合并后，随机抽 10 对人工看 keep 定义是否真覆盖 drop 义（模型判定是下界证据）；台账已可一键回滚。
2. **噪声层影子启用**（等部署）：三族配置已验证，接入只差流量。
3. **可选**：`loadLexicon` 加 `resolveConcept(id)`（跟 mergedInto 链）便利 API，让消费端解引用桩更顺——现在消费者要自己查 `mergedInto` 字段。
4. **不要重开**：166 对未过线者、已否决工程项（略）。

## 七、这轮踩的坑（按重要性）

1. **合并前必读「防复发不变式」**：`zh-regional-surfaces` 的缺陷 #111 门（「不得出现新概念顶掉旧概念的词形」）正是历史合并 bug 的伤疤。我第一版把词形重映射到 keep，当场撞门（10 处顶掉）+ 可达性断言破坏。回滚重做为「词形不动、桩解引用」口径后全部不变式零改通过。**测试里的不变式是项目的集体记忆，数据大改前先 grep「防复发/不变式/顶掉」。**
2. **大语料相似 ≠ 概念同一**：B 级「定义近重复」筛查（双族确认 223 对）里只有 47 对真能过 M1-M4——其余多是同一词的宽/窄义（下界=处所 vs 过程）或相关义。定义相似是概念合并的必要非充分条件；政策「大部分不可合并」是结构性结论，不是保守姿态。
3. **roots 改动必须重建 LMDB/Merkle**：`data/lmdb` 是 roots 的派生索引，改 roots 不跑 `scripts/pack-data.mjs` 就会 `perf-integration` 红（loadRoots 与 JSON 不等价）。凡动 roots 的轮次，收尾清单加 pack-data。
4. **M1 的 bigram Jaccard 对长短定义不对称**：短定义对长定义相似度天然低（0.21），误杀真重复；换覆盖系数（交/短侧）后 0.67。语义级的覆盖判定最终交给双族模型。
