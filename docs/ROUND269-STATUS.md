# ROUND269 状态

> 2026-12-05 | 全面体检 + 联网调研（论文/规范/开源）→ 5 方案数学论证择优 → 实施 S1/S2/S3/S4（S5 不做留档）。三包发 8.33.0。

## 一、体检与调研（详见 docs/QUALITY-AUDIT-ROUND269.md）

- **本地审计**：npm audit 0 漏洞；HTTP 注入面收敛（游标严格解析/头注入闭合/decodeURIComponent 守护/limit 钳制）；HPP 无面；全仓唯一 `new RegExp` 用自有 schema（低危留档）；冷启动 327ms（51MB JSON.parse）、热路径 P50 <1ms；MCP 三工具只读无 token 透传。
- **联网调研**：CSC 过度纠正是头号风险（arXiv:2502.11508/2407.15498，混淆集+校准是标准解法）；LLM 裁判要校准加权（arXiv:2609.12002 WMV）而非数票（同质 LLM 条件独立不成立）；Fellegi-Sunter 仍是合并/链接统计最优起点（Neyman-Pearson）；StingrayBench（2410.21573）反向印证「25 语言不做」科学；MCP 官方安全规范 + OWASP Node.js 对照。

## 二、方案对比（5 选 4，数学论证见审计文档 §三）

| 方案 | 数学结论 | 决定 |
|---|---|---|
| S1 WMV 裁判加权 | Hoeffding 指数界 + Dawid-Skene 可辨识 + NP 最优权重 | ✅ 实施 |
| S2 F-S 证据分 | 似然比检验 NP 最优；硬门是 W 阈值特例（F-S 不可能劣于硬门） | ✅ 实施 |
| S3 CSC 混淆集门 | 任意改写空间 \|V\|→\|C(x)\|≤4 坍缩，过纠 FPR 获结构上界 | ✅ 实施 |
| S4 HTTP 加固 | OWASP 威胁面逐项关闭（工程卫生） | ✅ 实施 |
| S5 启动懒加载 | 摊销 327/N ms，N→∞ 收益趋零；风险>收益 | ❌ 不做（留档） |

## 三、本轮交付

| 项 | 交付物 | 结果 |
|---|---|---|
| S1 WMV | `scripts/qa/judge-wmv.mjs`（留一严格多数 + 秩 1 交叉参照 + 零权回退） | lfm3-omni:2b p̂=0.898（w=2.18）/ mimo-flash p̂=0.880（w=1.99）；共票<10 的裁判 w=0 诚实不估；回放 5/51 翻转（全在已被终裁覆盖的双票层） |
| S2 F-S | `scripts/qa/concept-merge-fs-score.mjs` | defHigh +1.53 / sameField +1.07 / sameBfo +0.42 / **defMid −2.92（粗细粒度区是合并反证）**；merged W∈[1.47,3.48] vs notMerged 中位 −3.06；uncertain 132 对按 W 排序出人工优先级 |
| S3 混淆集门 | `src/mapping/noise-layers.js` `strictConfusion`（41 对孪生表 + `inConfusionSet`） | A/B 8 例 typo 中性（3/8 召回、0 错纠两态同）；**结构性价值**：任意改写空间坍缩到 ≤4 候选 |
| S4 HTTP 加固 | `src/server.mjs` + `tests/char-server.mjs` 25→26 | 8KB URL→414；nosniff；headers 10s/request 30s/keepAlive 5s |

**实施中抓到并修正的统计缺陷**（教训入交接 §七）：留一多数平局偏置（2:2 tie-break 惩罚一侧 → 平局弃权）；一致矩阵只填上三角致幂迭代伪信号（→ 对称填充）；全零权回退无权（防伪翻转）；共票稀疏时秩 1 不稳（<3 共票对弃权）。

## 四、回归终态

run-all **720/0**；standalone **73/73**（套件文件数；zh-noise-gate 14 项、char-server 26 项）；publish-smoke **14/14**。

## 五、版本与发布

- 四 package **8.33.0**（strictConfusion API 加法 + HTTP 加固 = minor）；data.enc 122 文件。
- SCHEMA_VERSION 维持 **1.5.0**（本轮无 api-spec 形状变化）。
