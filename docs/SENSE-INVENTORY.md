# 迪文义项库建设规格（决策⑭）——每字/词多义项列举 + 无概念如实指向原文

依据：Pondsi 2026-11-17 00:31 指令——"确保让每个字和词都有对应的多个解释和概念等，以便模型可以选出正确的那个。同时也有一些自然语是迪文中不存在的概念（例如一些无法量化的模糊的内容），应该如实指向原文，而不是强行选择一个迪文。"
状态：规格（spec）；试点执行按下文流程滚动。配套已落地：决策⑬ uncovered/verbatim 输出契约（tests/zh-uncovered-verbatim.mjs，10 断言）。

## 一、目标与原则

1. **多义项列举**：每个字/词（表面形）在义项库中拥有**全部常用义项**（新华词典式），每个义项指向一个迪文概念（id）或标注"迪文无此概念"。
2. **模型选择**：机械层只产出**候选义项列表**（含定义/例句/边界），由模型按上下文选正确的那个；机械匹配不作语义裁决。
3. **如实指向原文**：迪文不存在的概念（无法量化的模糊内容、文化专有、语境残余等）标 `verbatim:true`，输出走 uncovered/原文保留，**禁止强映射**到近似概念。近似挂靠仅允许显式 `known-imprecision` + 迁移计划（先例：全面→完整，zh-sense-approvals.md ⑪）。
4. **引证纪律不变**：每义项的定义必须有中文辞书/真实语料来源（禁虚构）；同体系来源不互证；模型意见不冒充来源。

## 二、载体分层（三层，各司其职）

| 层 | 文件 | 内容 | 现状 |
|---|---|---|---|
| 义项证据层 | `data/zh-senses-shadow.json` | 定义/例句/来源/引证（schema 已有，independentGold=false 常态） | 3 条（人口/面积/注水） |
| 语义承载层 | `data/roots.json` | 同一 lemma_zh 可多条目，`sense_key` 区分（P3 机制，read音/sense_key 已就绪） | 19 字有 pinyin+sense_key |
| **候选索引层（新增）** | `data/zh-sense-candidates.json` | 表面形 → 候选义项列表，供模型选择 | **本规格新建** |

### zh-sense-candidates.json 条目契约

```jsonc
{
  "surface": "面",
  "senses": [
    { "sense_key": "noodle",  "concept": 359,   "definitionZh": "面条，用面粉做的条状食品", "example": "他早上吃面。", "source": "《现代汉语词典》第7版", "verbatim": false },
    { "sense_key": "aspect",  "concept": 3041,  "definitionZh": "方面；事物的一部分或一个维度", "example": "全面考虑。", "source": "《现代汉语词典》第7版", "verbatim": false },
    { "sense_key": "face",    "concept": 958,   "definitionZh": "脸，头的前部", "example": "面带微笑。", "source": "《现代汉语词典》第7版", "verbatim": false },
    { "sense_key": "measure_word", "concept": null, "definitionZh": "量词，用于扁平物", "example": "一面镜子。", "source": "《现代汉语词典》第7版", "verbatim": true, "verbatimNote": "量词义迪文暂无对应概念，如实指向原文" }
  ]
}
```

> 上为说明用简化示例。**真实当前条目以 `data/zh-sense-candidates.json` 为唯一真相**：面 7 义 = face→958 / surface→2366 / aspect→3041 / flour→1498 / noodle→359 / measure_word→null(verbatim) / meet→570。aspect 概念批次**已立**（3041 方面，round113 D1），不再 verbatim；sense_key 为 `face`（非旧示例 `face_n`）。

- `concept` 为 roots id；`null` + `verbatim:true` = 迪文无此概念，如实指向原文。
- `sense_key` 全局稳定，不随 lemma_en 改名变（P3 设计原则）。
- `known-imprecision` 挂靠用 `"concept": <id>, "approximate": true, "migrateTo": "comprehensive"` 表达。
- 校验：surface 非空；senses 非空；sense_key 组内唯一；verbatim 条目 concept 必须 null 或带 verbatimNote；有 concept 必须指向存在的 roots id。

## 三、义项清单流程（每词固定四步）

1. **义项取证**：从《现代汉语词典》/《新华字典》/汉典等真实辞书取该字/词的义项原文（页码/版本留痕）；语料例句留痕。
2. **义项列举**：按辞书义项写 candidates 条目（宁多勿漏，标注语体/域）。
3. **概念映射**：逐义项映射到迪文概念——语义相合才映射；不相合标 verbatim；仅近似标 approximate+migrateTo。**不跨语言借道**（英文 lemma 只作对照不作依据）。
4. **模型选择验证**：构造歧义句集（每义项 ≥2 句），验证模型按上下文选中正确候选；混淆矩阵入档。

## 四、试点范围（第一批）

- **P0 多义字**（第93-94轮审计实证）：面、白、长、重、开、少、生、累、点、差、背、好、教、折、数、藏、恶、难（后12字已有 pinyin+sense_key 基础）。
- **高歧义词**：面子、方面、全面、注水、人口、面积（含既有 shadow 义项）。
- 目标产出：≥18 字 × 平均 3 义项 ≈ 55+ 条 candidates 条目 + 歧义句集。**已达成并远超**：现 **41 词形 / 170 义项条目**（163 唯一 sense_key；mapped 85 / verbatim 85 / 近似 1：生 profession→248 待迁 professional_person），单面最大 **10** 义（开）、生 8、面 7。现况以 `data/zh-sense-candidates.json` 为唯一真相。

## 五、与新架构对接

- 候选索引层即"模型义项选择"阶段的输入（model-driven-architecture.md §①②流水线）；
- uncovered/verbatim（决策⑬）即三态失败语义的"可见缺失"通道；
- 机械匹配（mapText）降级为候选生成器与规范校验器——本规格不改变该定位。

## 六、验收

1. 校验脚本过（schema/唯一性/concept 存在性）；
2. 每义项有来源留痕，verbatim 条目零强映射；
3. 歧义句集模型选择准确率入档（基线先行，不设武断阈值）；
4. 全套回归不破：run-all 737/737 + standalone 33/33 + uncovered 契约 10/10。
