# ROUND265 状态

> 2026-12-05 | 合并独立复核（mimo+lfm3 双族）：43/47 通过、4 对有损即回滚（终态 **43 对合并**）；resolveConcept 解引用 API；台账 CSV。三包发 8.29.0。

## 本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| 合并独立复核 | `scripts/qa/concept-merge-audit.mjs`（mimo-v2.6-flash + lfm3-omni:2b——**均未参与原判定**，原判定是 gemma3+qwen3） | 43 pass / 4 fail / 0 未决 |
| 有损回滚 | 尖利、脚本、出身、运营商 4 对（mimo 显式判 keep 未覆盖 drop 义涵）→ 恢复备份改判 skip 重放 | 终态 43 对合并（重映射 94、二次去重 59）；台账重建 |
| resolveConcept API | `loadLexicon().resolveConcept(id)`：跟 `mergedInto` 链到存活概念（16 步环防护；断链/环返 null）；`getId` 保持原始 id 稳定 | `tests/lexicon-resolve.mjs` 5/5（合成环/断链/链式 + 真实台账桩） |
| 台账 CSV | `data/zh-concept-merged-audit.csv`（47 行：surface/keep/drop/audit/双族票） | 人工复核可直接打开 |

## 复核口径

- **判定**：双族都判覆盖 → pass；任一族**显式**判不覆盖 → fail（有损即回滚）；解析失败 → 未决（不冒充通过）。
- **裁判独立性**：lfm3-omni:2b（Liquid AI 族）与 mimo-v2.6-flash（Xiaomi）均未参与原 M1 判定（gemma3+qwen3）。d3:4b 与 clef 实测不支持 chat，弃用并留档。
- 首轮复核曾因 d3:4b 全部解析失败而 0/47「失败」——那是裁判坏了不是合并坏了；修判定口径（未决≠不合格）后重跑才是真结果。

## 回归终态

run-all **720/0**；standalone **73/73**（新增 lexicon-resolve 5 项）；integrity OK；grounding honest OK；publish-smoke 14/14。roots 变更后 `pack-data` 重建 LMDB/Merkle。

## 版本与发布

- 四 package **8.29.0**（data.enc 121 文件；resolveConcept 进 core）
- `SCHEMA_VERSION = 1.4.0` 不变
