# 交接文档 · ROUND271 之后

> 写于 2026-12-05 | 人工队列收口（87 对精读定型，uncertain 清零 167/167）+ 关系类代理校准；三包发 8.35.0
> 下一会话从这里继续。**工程侧无必须项、无挂账、无人工队列**。剩余全部是外部条件或数据缺陷修复。

## 一、当前状态一句话

round270 留下的 69+18 人工队列全量收口：逐对精读裁定（定义为准、票面为证、F-S 为参）写回链接表，uncertain 132→0、可用率 21%→**100%**（167/167）；关系类代理校准顺手处置（gemma3 narrower-a 先验、qwen3:8b 方向混淆等画像留档）；顺带揪出 2 类数据定义缺陷移交后续。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.35.0**；契约 **`SCHEMA_VERSION = 1.5.0`**
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| 证据卷宗 | `scripts/qa/queue-dossier.mjs` → tmp/queue-dossier-271.{json,md} | 87 对定义+票面+F-S 全证据 |
| 精读裁定 | tmp/queue-dispositions-271.json + tmp/qd-b2…b6.json（87 条带理由） | 反向 18：7 维持/11 改判；悬置 69 全定型 |
| 写回 | `scripts/qa/queue-apply.mjs`（ID 对匹配、fail-fast、备份+SHA256） | uncertain 0；分布 50/55/28/34 |
| 代理校准 | `scripts/qa/relation-calibration.mjs` → tmp/relation-calibration.json | 167 参照标签；5 裁判一致率画像 |
| 数据缺陷移交 | 冠军定义失真 + 上位释语混入义项（类似/谈恋爱/薪酬） | 记入 ROUND271-STATUS §三 |

**回归终态**：run-all **720/0**、standalone **74/74**、publish-smoke 14/14。

## 四、发布状态

`diwen@8.35.0` / `diwen-mcp@8.35.0` / `diwen-dsh@8.35.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 / 已否决工程项 | 不做 | 用户排除 / 书面依据 |
| 持牌辞书授权 → 扩展区释义 | 缺外部条件 | import 通道现成 |
| 部署影子流量 → 噪声层上生产 | 缺外部条件 | P1/P2/P4/P5 + strictConfusion 全就绪 |
| 冠军（1662）定义修正 | 数据缺陷 | 释义描述的是状元；修正后复核 状元/冠军 对（裁定已标 defFlag） |
| 上位释语混入义项清理 | 数据缺陷 | 类似/谈恋爱/薪酬 等定义②是释义用语/上位语，会误导 F-S 与投票 |
| 关系类真金标 | 等人工 | 代理校准已出（tmp/relation-calibration.json）；拿到 ~30 对人工标注可替参照系重算权重 |

## 六、下一会话的建议

1. **无必须项**。价值路只剩：① 数据缺陷修复（冠军定义、上位释语清理——机械可做，属释义质量线）；② 两条外部条件路。
2. **可选**：把代理校准画像用进 future 面板——gemma3 的 narrower-a 先验与 qwen3:8b 的方向混淆已在画像中量化，新裁定可按画像降权/加校验（但关系类权重仍需真金标）。
3. **不要重开**已否决项（S5、25 语言、美化、跨语言合并、索引持久化、缓存失效、噪声 P3 GEC、in-vocab 同音 CSC、尖利合并、关系类权重破平）。

## 七、这轮踩的坑（防再犯）

1. **卷宗键名用 surface 还是 lemma 要先定死**：裁定 JSON 若用 lemma 键（好像@27331）而链接表键是 surface（仿佛@27331），按字符串匹配会静默漏配。解法：跨表匹配一律用概念 ID 对（a@b），surface/lemma 只作显示名。
2. **定义里的「释义用语」不是义项**：类似 定义②写「好像；两者相似」，把释词 好像 当成了义项内容，F-S 高相似与裁判 votes 全被带偏（该对实际 distinct）。精读时要区分「定义内容」与「定义行文里出现的近义词」。
3. **票面多数会系统性弄反包含方向**：劳动力/劳动能力 3:2 判 narrower-a（A⊂B），实际 B⊂A——多裁判共享同一方向直觉偏差时多数决不救。定义含关系是唯一可靠判据（本轮 2 处方向纠正都靠定义）。
4. **合成裁定必须逐条留理由**：87 对如果只落 relation 不落 rationale，下一轮无法审计改判对错、无法移交人工复核。disposition 文件每条带 rationale 是硬要求。
