# ROUND238 状态报告

> 2026-12-03 | 收口轮 | 核心产出：主表/扩展区拆分、单一覆盖率退役、「不可得」定性

## 一、本轮完成（计划第 1–4 项）

| 项 | 内容 | 结果 |
|---|---|---|
| 3 | 改进集韻解析器 | 新增反查抽取（单字训释 `⟪X也⟫`、异体表述 `與X通`/`俗作X`），抢救 +9 字；并测得解析器天花板 |
| 4 | 主表 / 扩展区拆分 | 主表 26,720 字（BMP+扩A）+ 扩展区参考档 28,280 字（ExtB+），各自独立 stats |
| 2 | 单一覆盖率退役 | `grounding-report.json` 改为三层报（主表/扩展/合并参考）+ Unicode 区块明细 |
| 1 | 「不可得」定性 | 新增 `docs/DECISION-CHAR-MEANING-CEILING.md`，四源交叉验证 + 天花板实测 + 决策 |

## 二、解析器天花板的实测结论

对《集韻》《龍龕手鑑》原始正文做穷举：

- 剩余 11,309 个无义字中，**只有 344 个在正文里出现过**（3.04%）
- 这 344 个绝大多数只作他字释文内的词组成分（如 `遉⟪邏𠀉也⟫` 的「邏𠀉」），无法独立成义
- 可合法抢救的只有 **9 个**（4 条单字训释反查 + 5 条异体表述反查）

**天花板由文本决定，不由算法决定。** 继续优化解析器无数量级意义。

## 三、当前覆盖口径（v9）

| 层级 | 文件 | 字数 | 覆盖率 |
|---|---|---|---|
| BMP 基本区 U+4E00–9FFF | 主表 | 20,927 | **99.73%** |
| 基本区 + 扩展A | `l0-zh-meanings.json` | 26,720 | **99.57%** |
| 扩展B 及以后 | `l0-zh-meanings-ext.json` | 28,280 | 60.45% |
| 合并（仅参考） | — | 55,000 | 79.45% |

主表无义兜底只剩 116 字；扩展区 11,184 字已定性为「不可得」。

## 四、为什么拆表

单一 55,000 字分母会把扩展区的生僻异体字混进来，让覆盖率读作 79%，容易被误解成「还有两成普通中文没覆盖」。实际现代汉语用字（BMP）已达 99.73%。

拆表后：

- 主表口径直接对应商用需求，不会被稀释
- 扩展区单独承担它自己的 60.45% 与「不可得」定性，不拖累主表
- grounding 层把两表合并成同一 `meaningMap`，消费方 API 无感

## 五、schema 变更（向后兼容）

| 变更 | 说明 |
|---|---|
| `data/l0-zh-meanings.json` format | `diwen-l0-zh-meanings/8` → `/9`，`scope: "BMP+ExtA"` |
| 新增 `data/l0-zh-meanings-ext.json` | format `diwen-l0-zh-meanings-ext/1`，`scope: "ExtB+"`，同 schema |
| 主表新增 `extension` 指针 | 指向扩展档并带其覆盖率摘要 |
| `grounding.mjs` 注册表 | 新增 `meaningsExtFile`，`langInfo()` 新增 `extMeaningStats` |
| `grounding-report.json` `basis.charMeanings` | 由单一数字改为 `{main, extension, combined, byUnicodeBlock}` |
| `data/p3-classic-glosses.json` format | `/1` → `/2`，新增 `via: reverse / reverse-variant` 与 `ceiling` 测量记录 |

`charMeanings` 字段是破坏性变更，但已确认无测试或 src 代码依赖旧形态。

## 六、技术备忘

- 拆分脚本：`scripts/build-l0-meanings-v9.mjs`（输入 v8 输出）
- 反查抽取：`tmp/mimo-p1-work/p3-reverse.mjs` → `p3-reverse.json`
- 数据集重建：`tmp/mimo-p1-work/make-p3-dataset2.py` → `data/p3-classic-glosses.json`（467 条）
- 基线可复现：v6 备份 `tmp/mimo-p1-work/backup/l0-zh-meanings.json.pre-v7-2026-12-02T14-55-16-172Z.json`
  （sha256 `2fd81112…06606d5`），v7 → v8 → v9 可依次重跑
- 已删除 `scripts/propagate-l0-variants.mjs`：它是 v6 之前的独立变体传递后处理，功能已被
  `build-l0-meanings-v7.mjs` 阶段 B 完整取代；且它会直接覆盖主表，在 v9 拆分后会造成结构损坏
