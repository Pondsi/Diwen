# ROUND240 状态报告

> 2026-12-03 | 扩展区重构轮 | 核心产出：NSM 原语补齐、词级对外口径收口、义类档使扩展区锚点覆盖 100%

## 一、本轮完成

| 计划项 | 内容 | 结果 |
|---|---|---|
| 1 | 补齐 22 个规范 NSM 原语 | `zh-primitives.json` 42 → 64 内容原语（+20 虚词 = 84）；词级严判据 82.24% → **85.31%** |
| 2 | aligned 判据定为对外口径 | `grounding-report.json` 新增 `strictGrounding.headline` = **88.27%**，附保守下界与已废弃上界 |
| 3 | 授权咨询材料包 | 上轮已产出 `docs/LICENSING-INQUIRY-HANYUDAZIDIAN.md`；**发送需法人主体，未代做** |
| 新 | 扩展区新方案：义类档 | 扩展区语义锚点覆盖 60.45% → **100.00%**，零编造 |
| 新 | 构形档：IDS 构件分解 | 100.00% 有 IDS 记录，99.65% 可读结构；选型避开两个无许可的「正统」IDS 源 |

## 二、NSM 原语补齐（计划第 1 项）

`src/core/constants.js` 定义 65 项规范 NSM 原语，其中中文为单字形态的有 29 个；原 42 内容原语只覆盖 7 个，缺 22 个。

补齐清单：`我 你 二 坏 想 看 听 说 词 真 做 活 死 下 远 近 侧 内 能 很 更 像`

| 指标 | 补齐前 | 补齐后 |
|---|---|---|
| 内容原语 | 42 | **64** |
| 原语总数（含 20 虚词） | 62 | **84** |
| 词级 strict 判据 | 82.24% | **85.31%** |
| 词级 aligned 判据 | 88.27% | 88.27% |

`aligned` 数字没变，因为它本来就含 NSM 合法虚词原语（一/有/不）；补齐提升的是 `strict`（+3.07pp），让「保守下界」更接近真实。

备份：`tmp/mimo-p1-work/backup/zh-primitives.json.pre-nsm-*.json` + 前后 SHA256 台账。

## 三、词级对外口径收口（计划第 2 项）

`grounding-report.json` 现在给：

```json
"headline": {
  "criterion": "aligned",
  "rate": 0.8827,
  "effective": 192753,
  "total": 218365,
  "conservativeFloor": 0.8531,
  "deprecatedUpperBound": 0.973
}
```

三个数字的关系与取舍写在 `criteria` 与 `trueRange` 里：

- 97.30% 是原判据，**已证虚高**（虚词「或/的/而/之」与出处标注「文」造成的假命中，仅「或的」组合就有 7,285 条）
- 85.31% 是最保守下界（连 NSM 认定为语义原语的一/有/不 都排除）
- **88.27% 是对外口径**（保留 NSM 认定的一/有/不，排除纯语法黏着字与标注）

## 四、扩展区新方案：义类档（本轮新增）

详细设计见 `docs/DESIGN-SEMANTIC-CLASS.md`。要点：

### 思路

汉字 90%+ 是形声字，**部首即形旁即义类**。扩展区 11,184 个义阙字里 99.03% 有部首，而 214 个部首在主表全部有真释义。于是给每个字补一条从字形直接推导的语义锚点，而不是硬编释义。

### 数据

| 制品 | 内容 |
|---|---|
| `data/radical-semantic-class.json`（新增） | 康熙 214 部首 → **17 个义类**的映射，CC0，成员清单可审 |
| `data/l0-zh-meanings.json` | format `/9` → `/10`，每字带 `semanticClass` |
| `data/l0-zh-meanings-ext.json` | format `/1` → `/2`，同上 |

部首补全：少数生僻字 L0 无部首，用 Unihan `kRSUnicode` 反推。「部首编号 → 部首字」映射不硬编码，由本库内同时具备两种信息的字反推得出（214 个编号，**歧义 0**），据此补全 **3,255 字**（含 109 个原本既无释义又无部首的字）。

### 结果

| 口径 | 主表（BMP+扩A） | 扩展区（ExtB+） |
|---|---|---|
| 释义覆盖率 | 99.57% | 60.45%（**不变**） |
| **语义锚点覆盖率** | **100.00%** | **100.00%** |

扩展区义类分布（top 6）：人体·形躯 7,271 / 器物·工具 3,317 / 植物 2,641 / 人体·动作 2,561 / 自然·地理 2,045 / 动物 2,002。

### 边界（不伪装覆盖）

- **义类 ≠ 释义**，是独立字段 `semanticClass`，与 `meaningZh` 物理分离
- 义类**不参与** `coverageByMeaning` 计算，该字段仍是 60.45%
- 义类来自形旁这个客观字形事实，不是模型生成
- 已知局限：假借字（如「東」部首木但与木无关）义类会标错，比例估计 5–15% 但未经测量，不写入对外口径

## 五、构形档：IDS 构件分解（本轮追加）

义类档之上再补一层：每个字的字形构件分解（IDS）。

### 数据源选型

| 候选 | 许可 | 判定 |
|---|---|---|
| `cjkvi/cjkvi-ids` | 无 LICENSE | ❌ 不可商用 |
| `chise/ids` | 无 LICENSE | ❌ 不可商用 |
| **`yi-bai/ids`** | **MIT**（Copyright 2021 Yi Bai） | ✅ 采用 |

业界两个「正统」IDS 源均无许可声明，这是最容易踩的坑。另需更正：**Unihan 从来没有 `kIDS` 字段**，本机 Unihan 18.0 实测确认（该版还移除了 `kIRGKangXi`/`kIRGDaeJaweon`）。

### 结果

| 指标 | 主表 | 扩展区 |
|---|---|---|
| 有 IDS 记录 | 100.00%（26,719） | 100.00%（28,279） |
| 可读结构 | 26,642（99.71%） | 28,180（99.65%） |
| 部首出现在构件内 | 57.90% | 59.81% |

每个字新增 `ids: { primary, structure, components, radicalInComponents }`。`structure` 把算子译成中文方位词并保留嵌套：

- `𠀓 ⿱引一` → `上下(「引」, 「一」)`
- `𠔻 ⿰⿱興興⿱興興` → `左右(上下(「興」, 「興」), 上下(「興」, 「興」))`

结构残缺（原件含未知占位 `#`）共 176 字，`structure` 置 null，不伪造。

## 六、schema 变更

| 变更 | 说明 |
|---|---|
| `data/zh-primitives.json` format | `/1` → `/2`，method `hybrid-empirical-category-v3-nsm-aligned`，新增 `nsmAlignment` |
| `data/radical-semantic-class.json` | 新增，format `diwen-radical-semantic-class/1` |
| `data/l0-zh-meanings.json` format | `/9` → `/10`，新增 `semanticClass` / `semanticClassLegend` |
| `data/l0-zh-meanings-ext.json` format | `/1` → `/2`，同上 |
| `data/grounding-report.json` | `basis.charMeanings.{main,extension}.semanticAnchor` 新增；`strictGrounding.headline` 新增 |
| `src/grounding.mjs` `describeChar()` | 返回 `semanticClass` / `radicalSource` |
| `src/cli.js` `char` 命令 | 增加「义类」行；口径行改报「释义 + 语义锚点」双指标 |

## 七、未完成

| 项目 | 状态 |
|---|---|
| 授权咨询发送 | 需法人主体签署，本项目只产出材料包 |
| 多语言 25 种 | 用户明确排除 |
| IDS 构形说明 | 本版 Unihan 18.0 无 `kIDS` 字段；需外部 IDS 数据源，待许可核查 |
| 假借字义类误标 | 已知局限，未测量比例 |
