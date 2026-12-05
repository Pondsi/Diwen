# ROUND270 状态

> 2026-12-05 | 补完 round268/269 交接最后两项可自行完成项：WMV 固化进终裁（收缩权重）+ 链接 uncertain 132 对五裁判定型。三包发 8.34.0。

## 一、未闭环项清点结论

| 项 | 出处 | 处置 |
|---|---|---|
| WMV 固化进五裁判终裁 + 全量票面重算 | round269 §六.2（可选） | ✅ 本轮 |
| uncertain 132 对定型 | round268 §六.2 / round269 §六.1② | ✅ 本轮（五裁判终裁，非伪称人工） |
| ROADMAP 头表数字停在 8.22/149,596 | 多轮未刷 | ✅ 本轮权威计数刷新 |
| groupBy 样例行等历史可选 | round251/252 等 | 已闭环（round268 清查） |
| 持牌辞书 / 影子流量 | 各轮 | 缺外部条件，不动 |
| 25 语言 / S5 / 否决项 | 用户排除 / 有据不做 | 不重开 |

## 二、WMV 固化（scripts/qa/wmv-vote.mjs）

**权重语义收紧**（round269 的 w=0 是错误先验——未知可靠度≠零影响，会把 5 人面板缩成 2 人）：

- 校准裁判（共票 n≥10）：w = ln(p̂/(1-p̂))（Neyman-Pearson 对数几率）
- 未校准裁判（n<10）：经验贝叶斯收缩 p̃ = (n·p̂ + 10·0.8)/(n+10)
- 全体未校准：退化 w=1（纯无权多数）

**全量票面重算**（tmp/judge-wmv.json）：

| 票面 | 项数 | 加权 vs 无权 |
|---|---|---|
| 二元（合并审计+终裁） | 51 | **0 翻转**（round269 的 5/51 翻转是 w=0 伪影） |
| 多类（链接关系） | 161 | 126 破平——跨任务权重不可用作主判据（见 §三） |

**五裁判终裁 4 条 --reaggregate**：加权与历史判定完全一致（尖利 维持回滚；脚本/出身/运营商 重合并）。`concept-merge-adjudicate.mjs` 主判据已换成 `binaryMajority`（无权并列披露）。

## 三、链接 uncertain 132 对五裁判定型

**方法决策**（数学依据见 docs/QUALITY-AUDIT-ROUND269 §三 S1/S2）：

- 二元校准权重**不**破关系类平局——迁移不可靠（56/132 会因权重强决到 mimo 一侧，三方分裂被吞）；
- tier1 **majority3**：同一关系类 ≥3 张有效票（与 round266 终裁「多数≥3」同协议）→ 定型；
- tier2 **plurality+FS**：唯一众数 + F-S 证据分符号同轴（W>0.5 ↔ 非 distinct；W<-0.5 ↔ distinct；|W|≤0.5 弱分不借力）→ 定型；
- 其余 **uncertain**（票面 + W + 加权敏感度全披露）。

**结果**（data/zh-concept-links.json，已备份+SHA256）：

| 关系 | round268 | round270 后 |
|---|---|---|
| distinct | 20 | **53** |
| overlap | 18 | 18 |
| narrower-a | 14 | **26** |
| narrower-b | 1 | 1 |
| uncertain | 132 | **69** |
| 可用（非 uncertain） | 35（21%） | **98（58.7%）** |

新定型 63 = majority3 **49** + plurality+FS **14**。有效票 563/660（解析失败续跑自动重投）。

**F-S 一致性**（tmp/concept-links-vs-fs.json）：新定型里同向 45 / 反向 18（反向集中在 majority3 与统计证据分歧——人工队列子集）；悬置 69 的人工优先级榜首 **半晌 W=3.478**（五裁判有票但无多数、F-S 判有合并证据，最值得人看）。

## 四、回归终态

run-all **720/0**；standalone **74/74**（新增 tests/wmv-vote.mjs 4/4：留一平局弃权、收缩权重、零权回退、多类 argmax）；publish-smoke **14/14**。

## 五、版本与发布

- 四 package **8.34.0**（WMV 固化 API + 链接定型数据 = minor）；data.enc 122 文件（含 zh-concept-links.json 更新）。
- SCHEMA_VERSION 维持 **1.5.0**（无 api-spec 形状变化）。
