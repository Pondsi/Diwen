# 交接文档 · ROUND269 之后

> 写于 2026-12-05 | 全面体检 + 联网调研 + 5 方案数学论证 → 实施 S1 WMV 裁判校准 / S2 F-S 证据分 / S3 CSC 混淆集门 / S4 HTTP 加固（S5 不做留档）；三包发 8.33.0
> 下一会话从这里继续。**无挂账**。详细论证与实施记录见 `docs/QUALITY-AUDIT-ROUND269.md`。

## 一、当前状态一句话

安全/性能/质量全面体检（npm audit 0 漏洞、HTTP 面收敛、热路径 P50<1ms）+ 文献调研（CSC 过纠 / WMV 裁判校准 / F-S 证据分 / MCP 规范）后，5 方案经数学论证择优实施 4 项：裁判校准加权工具、合并证据分、混淆集门（opt-in）、HTTP 加固；`diwen@8.33.0` 上线。

## 二、仓库与提交

- 工作目录：`C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen`
- 版本：四个 package.json 全部 **8.33.0**；契约 **`SCHEMA_VERSION = 1.5.0`**（本轮无 api-spec 变化）
- **推送方式**：origin/gitee `git push <remote> main delivery`；dsh 只走 `scripts/sync-dsh-repo.mjs`
- 发版：`node tmp/mimo-p1-work/run-publish.mjs --with-downstream`

## 三、本轮做了什么（已完成，勿重做）

| 项 | 交付物 | 验证 |
|---|---|---|
| S1 WMV 裁判校准 | `scripts/qa/judge-wmv.mjs` + `tmp/judge-wmv.json` | lfm3 p̂=0.898 / mimo p̂=0.880；回放 5/51 翻转（双票层，已被终裁覆盖） |
| S2 F-S 证据分 | `scripts/qa/concept-merge-fs-score.mjs` + `tmp/concept-merge-fs-score.json` | defMid −2.92 是合并反证；uncertain 132 对已按 W 排序 |
| S3 混淆集门 | `src/mapping/noise-layers.js` `strictConfusion` + `CONFUSION_TWIN_PAIRS`（41 对） | zh-noise-gate 14/14；A/B 中性（召回 3/8 两态同，0 错纠） |
| S4 HTTP 加固 | `src/server.mjs`（414/nosniff/三超时） | char-server 26/26 |
| 体检+论证 | `docs/QUALITY-AUDIT-ROUND269.md` | 5 方案对比表 + Hoeffding/NP/Dawid-Skene 论证 |

**回归终态**：run-all **720/0**、standalone **73/73**、publish-smoke 14/14。

## 四、发布状态

`diwen@8.33.0` / `diwen-mcp@8.33.0` / `diwen-dsh@8.33.0` 均在 npmjs；dsh 仓自动同步。

## 五、剩余项依据表

| 项 | 状态 | 依据 |
|---|---|---|
| 25 语言 / 已否决工程项 | 不做 | 用户排除 / 书面依据；StingrayBench（2410.21573）反向印证 |
| S5 启动懒加载 | 不做 | 摊销 327/N ms，N→∞ 收益趋零；风险>收益（审计文档 §五留档） |
| WMV 全量替换面板无权多数 | 等票面 | 当前 51 项二元票面只够估 2 个主力裁判；生产影子流量攒票后接入（工具已就绪） |
| uncertain 132 对定型 | 等人工 | F-S 排序已给优先级（榜首 光明/半晌 W=3.478）；抽 20 对人工即可把链接可用率从 21% 提上去 |
| 扩展区释义补满 | 缺外部条件 | 需持牌中文辞书授权（import 通道现成） |
| 噪声层生产接入 | 缺外部条件 | 需部署侧影子流量（P1/P2/P4/P5 + strictConfusion 全就绪） |

## 六、下一会话的建议

1. **无必须项**。创造价值的路：① WMV 接入面板（等影子流量票面，或先对既有 46 合并审计票面做全量重算）；② uncertain 132 人工抽查（F-S 排序现成）；③ 两条外部条件路（持牌辞书、影子流量）。
2. **可选**：把 `judge-wmv.mjs` 的校准结果固化进五裁判终裁脚本（替换无权多数），终裁层收益最大。
3. **不要重开**已否决项（S5、25 语言、S1-S6 美化、跨语言合并公理⑤、索引持久化、缓存失效、噪声 P3 GEC、in-vocab 同音 CSC、尖利合并）。

## 七、这轮踩的坑（WMV 统计缺陷四则，防再犯）

1. **留一多数的平局偏置**：2:2 平局若按固定方向 tie-break，会系统性惩罚一侧（gemma3 伪 p̂=0.25）。解法：平局弃权，不计一致也不计分歧。
2. **一致矩阵只填上三角**：pairN 按 `a|b`（a<b）单键存储，查 `B[b][a]` 落空 → 矩阵非对称 → 幂迭代出伪信号（mimo q=0.999 vs lfm3 q=0.009 的倒挂）。解法：对称键查找/填充。凡做一致矩阵先断言对称性。
3. **全零权回退**：当所有裁判 w=0（校准未就绪），加权投票若照常加权会把一切翻成 0。解法：权重全零时回退无权多数。
4. **共票稀疏的秩 1 不稳**：一对裁判共票 <3 时分解病态。解法：主估计改留一严格多数（`others.length>=1` 放宽以纳入双票审计项），秩 1 只作交叉参照，共票对不足的裁判不估权（w=0，诚实不估比乱估好）。

（沿用旧教训：PowerShell `node -e` 带引号/`$` 必炸——一律写 `.mjs` 文件执行。）
