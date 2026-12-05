# ROUND264 状态

> 2026-12-05 | 主人裁定「逐对 M1-M4 证明后合并概念」执行完毕：213 对逐对证明，**47 对过线合并**（桩式、词形不动），166 对未过线留档。三包发 8.28.0。

## 本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| M1-M4 证明器 | `scripts/qa/concept-merge-m1m4.mjs`（prove/apply/report）+ `scripts/qa/concept-merge-m1-model.mjs`（M1 语义覆盖双族判定） | 213 对逐对证明记录（`tmp/mimo-p1-work/concept-merge-proofs.json`） |
| 合并执行 | 47 对过线：drop 留 `mergedInto` 桩 + 义项引用重映射 + 同面同概念二次去重 63 条 | 台账 `data/zh-concept-merged.json`（入库可回滚）；备份+SHA256 |
| 未过线留档 | 166 对（M2/M4 真实概念差异为主，如 下界=处所 vs 过程；12 对双侧 gold 引用冻结跳过） | 证明记录含每对 M1–M4 证据 |

## 判据口径（可计算化，记录在证明器头注释）

- **M1 基数/无损**：概念级取「互覆盖无损」（任一侧定义不得独有；覆盖系数修 bigram 对长短定义的不对称误杀；**语义覆盖由 gemma3:12b + qwen3:8b 双族一致判定**）
- **M2 坐标/语义恒等**：同 field_en + 同 bfo_type + 触发义项对已双族确认（后置门禁：合并后 keep 坐标/字段零改动）
- **M3 无文化特有义**：定义无典故引号/文言判断句/专名尾
- **M4 构式兼容**：bfo_type 相同 + s3b 投影恒等（双空=恒等）
- **安全闸**：gold/holdout/歧义句引用的 conceptId 不得作 drop 侧；词形表**一律不动**（守缺陷 #111 防复发不变式：「不得出现新概念顶掉旧概念的词形」）

## 踩坑记录（重要）

首次 apply 把 surfaces 词形重映射到 keep → 触发 `zh-regional-surfaces` 缺陷 #111 防复发不变式（10 处词形被高 id 顶掉）+ 可达性断言破坏。**回滚重做**：合并不动词形表，词形继续锚定原节点（drop 即桩），消费端经 `mergedInto` 解引用——全部历史不变式零改通过。教训：项目测试里的「防复发不变式」是伤疤记忆，合并类操作必须先读它们。

## 回归终态

run-all **720/0**；standalone **72/72**（perf-integration 曾因 LMDB 未随 roots 重建而红，`scripts/pack-data.mjs` 重建后 14/14）；integrity OK；grounding honest OK；publish-smoke 14/14。

## 版本与发布

- 四 package **8.28.0**（data.enc 121 文件；LMDB/Merkle 随 roots 重建）
- `SCHEMA_VERSION = 1.4.0` 不变
