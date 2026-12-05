# ROUND271 状态

> 2026-12-05 | 人工队列收口：87 对（69 悬置 + 18 反向）逐对精读裁定全量定型，uncertain 清零（可用 167/167）+ 关系类代理校准。三包发 8.35.0。

## 一、人工队列处置（round270 §六.1 ①）

**方法**（tier=`mimo-synthesis`）：逐对精读 A/B 定义，**定义为准、票面为证、F-S 为参**——字面定义清楚就定型（包含方向按定义定，不按票面多数），定义混杂才降级交叉；`semanticApproval=false`，机械合成 ≠ 语义批准。证据卷宗 `scripts/qa/queue-dossier.mjs`（定义+五裁判票+F-S 特征+W 全量导出），裁定 `tmp/queue-dispositions-271.json` + `tmp/qd-b*.json`（87 条逐条理由），写回 `scripts/qa/queue-apply.mjs`（按概念 ID 对匹配，fail-fast，备份+SHA256）。

| 队列 | 数量 | 处置 |
|---|---|---|
| 反向对（panel vs F-S） | 18 | 7 维持 panel、**11 改判**（含 2 处包含方向纠正：劳动力/状元；1 处 B 侧定义失真标记：冠军） |
| 悬置对 | 69 | 全部定型：narrower-b 30 / overlap 24 / narrower-a 9 / distinct 6 |
| **合计** | **87** | **uncertain 132→0** |

**链接表终态**（data/zh-concept-links.json）：

| 关系 | round268 | round270 | **round271** |
|---|---|---|---|
| distinct | 20 | 53 | 50 |
| overlap | 18 | 18 | **55** |
| narrower-a | 14 | 26 | 28 |
| narrower-b | 1 | 1 | **34** |
| uncertain | 132 | 69 | **0** |
| 可用率 | 21% | 58.7% | **100%** |

代表性裁定（理由全文在 disposition 文件）：出气/泄愤 → narrower-b（泄愤 = 出气 发泄义，方向与直觉相反）；劳动力/劳动能力 → narrower-b（票面 3:2 narrower-a 方向弄反）；好像/类似 → 维持 distinct（F-S 被 类似 定义②的「好像」释义用语带偏）；状元/冠军 → narrower-b + **数据缺陷标记**（冠军 释义疑似失真，描述的是状元，建议修定义后复核）。

## 二、关系类代理校准（round270 §六.2 可选项处置）

`scripts/qa/relation-calibration.mjs`：参照系 = mimo-synthesis 精读标签 + 双族同判 35 对（167 条），各裁判一致率：

| 裁判 | n | agree | 易混方向 |
|---|---|---|---|
| qwen3.8-27b | 132 | 0.576 | overlap→distinct、narrower-b→distinct |
| mimo-v2.6-flash | 167 | 0.575 | distinct→overlap（synthesis 改判所致） |
| qwen3:8b | 167 | 0.503 | narrower-b→narrower-a（方向混淆） |
| lfm3-omni:2b | 85 | 0.388 | 偏 distinct |
| gemma3:12b | 132 | 0.197 | **narrower-a 先验**（34+33+24 次误投） |

⚠ **代理校准而非人工金标**（synthesis 本身是模型判断，只作先验参考）；真金标拿到后可直接替换重算。tmp/relation-calibration.json。

## 三、发现的数据缺陷（移交后续）

1. **冠军（1662）定义疑似失真**：释义写「科举制度中殿试一甲第一名」（描述的是状元），冠军 通常指竞赛第一名。裁定按字面定义执行并标记 defFlag，建议修 B 定义后复核该对。
2. **上位释语混入义项**：类似（4416）定义②「好像」、谈恋爱（17784）定义②「人与人相互往来」、薪酬（7684）定义②含对待义——释义用语/上位语被当成义项写入，会误导 F-S 相似度与投票。

## 四、回归终态

run-all **720/0**；standalone **74/74**；publish-smoke **14/14**。

## 五、版本与发布

- 四 package **8.35.0**（链接表全量定型数据 = minor）；data.enc 122 文件。
- SCHEMA_VERSION 维持 **1.5.0**（无 api-spec 形状变化）。
