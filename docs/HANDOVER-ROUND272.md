# 交接文档 · ROUND272 之后

> 写于 2026-12-05 | 数据缺陷线收口（18 条释义修复 + 全库三类扫描定性）+ 校准画像使用指引；三包发 8.36.0
> 下一会话从这里继续。**工程侧无必须项、无挂账、无人工队列、无数据缺陷待修**。剩余全部是外部条件。

## 一、当前状态一句话

round271 移交的数据缺陷全部处理：冠军定义失真修复（roots+sense 双层）并复核改判状元/冠军对、13 条纯同义词释义桩扩充、全库三类扫描定性（A 重复释义=合并管线材料 / B 释词桩=已修 / C 字典体=非缺陷）；修复台账 `data/zh-definition-fixes.json` 18 条可审计；校准画像固化成面板使用指引。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.36.0**；契约 **`SCHEMA_VERSION = 1.5.0`**
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| 释义修复 18 条 | tmp/mimo-p1-work/fix-defs-272.mjs + fix-b-stubs-272.mjs → `data/zh-definition-fixes.json` 台账 | 锚点 fail-fast；备份+SHA256；verifiedBy 未动 |
| 状元/冠军复核 | tmp/mimo-p1-work/recheck-zhuangyuan-guanjun.mjs | 改判 overlap；链接表 50/56/33/28 |
| 全库扫描 | `scripts/qa/def-gloss-scan.mjs`（+ 精化剔语域） | A 1822 定性合并管线 / B 13 已修 / C 2538 定性字典体 |
| 校准指引 | `scripts/qa/relation-calibration.mjs` guidance 字段 | 画像→面板校验层用法固化 |
| 数据重打 | pack-data.mjs ×2（.gz+GZ-MANIFEST+lmdb+merkle）+ build-npm | data.enc 123 文件 |

**回归终态**：run-all **720/0**、standalone **74/74**、publish-smoke 14/14。

## 四、发布状态

`diwen@8.36.0` / `diwen-mcp@8.36.0` / `diwen-dsh@8.36.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 / 已否决工程项 | 不做 | 用户排除 / 书面依据 |
| 持牌辞书授权 → 扩展区释义 | 缺外部条件 | import 通道现成 |
| 部署影子流量 → 噪声层上生产 | 缺外部条件 | P1/P2/P4/P5 + strictConfusion 全就绪 |
| A 类 1822 条重复释义 | 合并管线范畴 | 同义/异形词族共享释义；合并已有 46/166/167 处置，不开新战线 |
| C 类字典体释词头 | 非缺陷（方法注记） | 「X；展开」标准体例；F-S 比较时对同源词形打折 gloss-head（见 ROUND272-STATUS §二） |
| 关系类真金标 | 等人工 | 画像指引已固化（guidance 字段）；金标到位可替换参照系重算权重 |

## 六、下一会话的建议

1. **无必须项**。工程、数据、队列全部收口；剩余创造价值只在两条外部条件路。
2. **可选**：若外部辞书授权到位，import 通道接入扩区释义是第一优先（11,184 义阙字）。
3. **不要重开**已否决项（S5、25 语言、美化、跨语言合并、索引持久化、缓存失效、噪声 P3 GEC、in-vocab 同音 CSC、尖利合并、关系类权重破平、A 类合并新战线、C 类字典体重写）。

## 七、这轮踩的坑（防再犯）

1. **全库扫描先分「缺陷」与「体例」再动刀**：C 类 8217 原始命中里 70% 是「书面语，」「名词，」语域标签误报，剩余「X；展开」是字典标准体例——若按原始命中批量重写，会毁掉合法释义。三类判据（复制失真/纯释词桩/释词头）必须分别定性，修 B 记 A/C 定性即可。
2. **数据修复要台账化**：18 条修复逐条 old→new+reason 进 `data/zh-definition-fixes.json`，verifiedBy 一字未动——修文字错误 ≠ 语义批准，两者记录面必须分开。
3. **定义修复后要复核受影响裁定**：状元/冠军 原判 narrow-b 是按失真定义得出的，定义一修就必须重看该对（改 overlap），否则错判会以「已裁定」身份固化。
4. **脚本超时改判据而非硬等**：def-gloss-scan 的 C 类 O(defs×lemmas) 超时，改成前缀查表 O(defs) 后 3 秒出全量——扫描类脚本先估复杂度，超时是判据设计问题不是算力问题。
5. **回归超时误判要区分「挂了」与「被杀了」**：zh-coverage-kpi 在 standalone 里 SIGTERM（600s）被判 FAIL，单跑 5/5——是并行跑打包/构建挤占 CPU 把合法慢测推过了超时线。先看 `signal=SIGTERM` 还是 `exit!=0`，前者是调度问题；单测超时按规模增长再校准（120s→600s→900s），回归不要与其他重活并行。
