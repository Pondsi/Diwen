# ROUND263 状态

> 2026-12-05 | 同概念重复义项去重 10 对（可逆）+ verifiedBy 形态统一（193,135 条）+ P1 三族 A/B（召回 8/8）。三包发 8.27.0。

## 本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| 义项去重（同概念） | `tmp` 计划脚本 + `data/zh-sense-merged.json` 台账（keep/drop/概念/备份指针） | 223 双族确认对里 **10 对同概念**无损去重（3 A 级全等 + 7 B 级同概念近重复）；被 gold 引用者 0 受影响 |
| 跨概念对处置 | 213 对**不动** | 概念级合并归 CONCEPT-MERGE-DECISION M1-M4 政策，须坐标恒等证明，另行裁定 |
| verifiedBy 形态统一 | `verifiedby-normalize.mjs`（备份+SHA256） | 193,135 条字符串 `"fam:verdict"` → 对象 `{fam: verdict}`；consensus-v6 写入口径同步改为对象（杜绝新增混形态） |
| P1 召回 A/B | 三族（gemma3:12b + qwen3:8b + mimo-v2.6-flash，2/3 超多数门）vs 双族 | **召回 3/8 → 8/8，错纠均 0**（n=8 方向性证据）；写入 NOISY-INPUT-HANDLING.md §9.5 |

## 合并口径（本轮执行的裁定，可逆）

- **合并单位是义项**；本轮只动「同 surface + 同 concept」的重复义项（映射冗余，去重无损）。
- keep 选取优先级：被 gold/holdout/歧义句引用者 > verified > sense_key 字典序（确定性可复算）。
- drop 侧全量进 `data/zh-sense-merged.json` 台账 + 备份目录 `tmp/mimo-p1-work/backup/merge-dedup-*`，**随时可回滚**。
- 双侧都被引用的对子自动跳过（本轮 0 例）。

## 回归终态

run-all **720/0**；standalone **72/72**；integrity OK；grounding honest OK；publish-smoke 14/14。

## 版本与发布

- 四 package **8.27.0**（data.enc 120 个数据文件：verified 归一版 + 合并台账入库）
- `SCHEMA_VERSION = 1.4.0` 不变
