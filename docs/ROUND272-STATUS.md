# ROUND272 状态

> 2026-12-05 | 数据缺陷线收口：冠军定义修复 + 13 条释词桩扩充 + 全库释义污染三类扫描定性 + 校准画像使用指引。三包发 8.36.0。

## 一、释义缺陷修复（round271 §三 移交项）

**修复 18 条**（台账 `data/zh-definition-fixes.json` 逐条 old→new+reason；verifiedBy 一律未动，semanticApproval=false 不变）：

| 类 | 条数 | 处置 |
|---|---|---|
| 冠军(1662) 定义失真 | 2（roots chainExcerpt + sense zhuangyuan_guanjun） | 改为「竞赛或比赛中取得第一名的人；也指某一领域中最优秀者」 |
| 释义用语/上位语/混义（类似/谈恋爱/薪酬 三案） | 3 | 去释词头、上位语改特指义、拆出混入义 |
| B 类纯同义词释义桩 | 13（全在 bulk 未验证层） | 扩充为自足释义（如 家主「一家之主」→「家庭中的当家人；一家之主。」） |

**状元/冠军对复核**：定义修复后改判 **overlap**（两概念在「某领域最优者」比喻扩展交叉；原 narrower-b 是按失真定义判的），已写回链接表（分布 50/56/33/28）。

## 二、全库释义污染扫描（`scripts/qa/def-gloss-scan.mjs` + 精化）

| 判据 | 命中 | 定性 |
|---|---|---|
| A. 跨概念重复释义 | 1822 条文本 | **非文字缺陷**——多为同义/异形词族共享释义，属合并候选管线范畴（已有 46 合并/166 留证跳过/167 链接定型处置），本轮不动 |
| B. 纯同义词释义（def=另一概念 lemma） | 13 | **真缺陷** → 已修 |
| C. 释词开头（lemma+；） | 2538（剔语域标签后） | **非缺陷**——「X；展开」是字典体同义词开头；F-S 工件风险仅在比较对含同源词形时出现，应在评分类打折 gloss-head 命中（方法注记，不动数据） |

## 三、校准画像使用指引（round270 §六.2 可选项处置）

`scripts/qa/relation-calibration.mjs` 增 `guidance` 字段：gemma3 narrower-a 先验（票不得单独定型）、qwen3:8b 方向混淆（定义含关系抽查）、lfm3 偏 distinct（分歧降权）、mimo 首裁、qwen3.8 第三参考；**画像只作异常票校验层，不进计票权重**（关系类权重等真金标）。

## 四、回归终态

run-all **720/0**；standalone **74/74**；publish-smoke **14/14**。

## 五、版本与发布

- 四 package **8.36.0**；data.enc **123 文件**（新增 zh-definition-fixes.json 台账；roots/verified/bulk 重打 .gz+GZ-MANIFEST+lmdb+merkle）。
- SCHEMA_VERSION 维持 **1.5.0**。
