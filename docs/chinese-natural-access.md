# 中文自然词入口审计（第13轮）

> **计数快照声明**：本文计数（3039 等）为第13轮（2026-11-16）历史快照；当前概念 **3055** / 表层 3119 词形→3055 唯一概念（全部入包），权威指标见 [IMPROVEMENT-ROADMAP.md §0](IMPROVEMENT-ROADMAP.md)。

## 为什么要分开计数
每个概念在JSON中有某个键，并不证明自然文本能到达它。执行_g、信箱_n等键仍可显式查询，但不能将技术后缀当自然中文。报告同时输出存储概念数、无后缀字面形式数、唯一裸形派生别名和实际完整跨度命中的概念数。

## 实现与运行
scripts/qa/chinese-natural-access.mjs导出auditNaturalAccess(pack,roots)。仅接受zh/zh-TW han包；识别已知SURFACE_TAGS，未知下划线键单列，不静默算自然词。所有候选用标点隔开拼接，调用生产matchSurfaces一次，particles=false；只计start/end完全相等的命中，短片段不算整词。

    node tests/chinese-natural-access.mjs
    node scripts/qa/chinese-natural-access.mjs zh <新的输出路径.json>
    node scripts/qa/chinese-natural-access.mjs zh-TW <新的输出路径.json>

拒绝覆盖已有审计，保护冻结证据。22项程序测试，不是语义金标；本轮不是自然语料coverage/precision评测。拼接探针无真实上下文，字面匹配正确也不能证明该义项在每句话里都正确。

## 当前实测
| 指标 | zh | zh-TW |
|---|---:|---:|
| 存储词形 |3090|3080|
| 存储概念 |3039|3039|
| 无技术后缀字面形式 |3089|3061|
| 技术形式 |1|19|
| 有自然字面形式概念 |3038|3021|
| 有实际自然完整跨度入口概念 |3038|3022|
| 未发现自然完整跨度入口 |1|17|

繁体执行_g剥标签后的执行不存在独立精确键，作为唯一别名可达289；简体执行已归103，因此289不可由该裸形到达。这也是两计数差异的具体例子，不表示繁体简化字执行是合格繁体词，只表示机械匹配路径存在。

奶油_n虽然裸形奶油属于1500，但2184已有第12轮新增鮮奶油，不再算缺自然入口。其余繁体17项见tw-audit-v2.json。

## 输出字段
technical每条包含id/base/literalBaseOwnerId（精确词形所属概念ID，不是次数）/baseProbeFullMatch/ conceptNaturallyReachable/allNaturalEntryPoints；rows按概念列所有自然/技术形式；unreachable只是当前词典形式探针未到达，不是概念语义不存在。

## 禁止误读
- exactBase/literalBaseOwnerId是ID，不是语料频次、不是父概念、不表示上下位继承。
- 不能仅凭形容词/过程/对象同名就合并根；奶油等地区同形差异需保留。
- 当前审计覆盖本包列出的词形候选，不证明全部可能自然说法都不可达；“自然”在这里仅表示无已知技术后缀，不验证语言地区/义项正确性。
- 词表可达不足不通过删除合法精确键或无脑去后缀覆盖来追数。每个建议词需要义项证据、失败反例、成对差异及独立语义审查。

来源目录：C:\Users\p\.openclaw\workspace-cloud\tmp\Diwen\tmp\research-20261115\round13-natural-access；优先-v2审计，旧版保留。主线DECISION含子审纠偏及下一轮优先级。
