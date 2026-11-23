# 优美中文渲染设计（句级表达层，round186-续设计）

> **状态**：设计文档，非已实现功能。现有实现仅到**词级**表达（[render-expr.js](../src/mapping/render-expr.js) A-F + dispatch，见 [AXIOM1-QUOTIENT-RENDERING-PROOF.md](AXIOM1-QUOTIENT-RENDERING-PROOF.md)），**句级文采/修辞层尚未实现**。
> **决策（2026-11-21 主人令）**：本设计**存档备用，暂不进行句级优美渲染改造**；本文仅供以后需要时直接复用，不作为当前路线图承诺。
> **口径**：`semanticApproval=false`（本文非语义批准）；"优美"是依 profile 的相对偏好，不是可全局优化的单一标量。

---

## 1. 问题与定位

公理①只说：迪文→自然语的**规范渲染**是一个确定函数（lemma_zh 截面 `r(s)`），保证"至少能唯一、确定地表达"。它**不**主张规范渲染是唯一表达，也**不**主张它必须最自然、最优美。

用户目标：同一段迪文（概念序列）能还原为**多种都正确、但更优美的中文句子**，而不是机械范式。这与公理①相容：

- `q: N→S`：自然语表达式模同义得到概念（商映射）；
- `r: S→N`：规范截面 `r(s)=lemma_zh`，确定、可复现、零幻觉；
- 表达层：在纤维 `q⁻¹(s)` 内选择更优美的实现 `r_expr(s, 语境, profile)`；**跨语境一对多**是纤维的本性，**同语境可确定**（固定调度与 tie-break 后仍是函数）。

因此设计目标不是"替代规范渲染"，而是：**规范层永远保底，表达层可选、可验证、可回退**。

---

## 2. 形式化

- 概念序列 `s ∈ S*`；规范渲染 `y₀ = r(s)`。
- 纤维 `F(s) = { y : q(y) = s }`（所有语义等价表达）。
- 验证器 `V(y, s) ∈ {0,1}`：近似判断 `y` 是否确实表达 `s` 且不新增/丢失事实（双向蕴含 + 事实/数字/否定/实体检查）。
- 可行表达集 `F_V(s) = { y : V(y,s)=1 }`；由构造 `y₀ ∈ F_V(s)`（规范渲染永远可行）。
- 语境与风格 profile `c = (体裁, 语体, 受众, 简洁度, 修辞度, 领域, 禁用表达…)`。
- 表达层选择：`y* = argmax_{y ∈ C(s,c) ∩ F_V(s)} U(y | c)`；`C(s,c)` 为候选集（模板/检索/LLM 生成），`U` 为软性美学效用（流畅、贴切、简练、语体一致等）。候选为空或验证失败 → 回退 `y₀`。
- **确定性**：固定 `(s, c, 候选生成 seed, tie-break)` 后 `y*` 确定；不同 `c` 产生不同表达属"一对多"的合法情形。

---

## 3. 六种方案与优缺点

| 方案 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| **S1 规范截面**（现状） | lemma_zh 直接成句 | 确定、零幻觉、最快、可机器校验 | 机械、无文采、长句生硬 |
| **S2 体裁模板库** | 按体裁/语体预写句式模板 + 槽位填充 | 安全可控、可审校、CPU 可跑 | 覆盖有限、易模板腔、长尾组合爆炸 |
| **S3 表达库检索** | 人审优雅句/成语/修辞库，按概念束语义检索后适配 | 有据可查、风格真实、可署名 | 覆盖/许可/语境错配；可能"掉书袋" |
| **S4 LLM 受约束美化 + best-of-N + 验证** | 生成 N 个候选，硬约束保事实，软打分选美，验证器裁决 | 质量高、灵活、可覆盖长尾 | 成本/延迟；验证器有误差；审美主观 |
| **S5 URF 能量统一** | 保真为硬约束，美学/语体/简洁为软能量，argmin 选句 | 理论统一、可调 Pareto、可解释权重 | 工程复杂；权重需按场景定；依赖打分模型 |
| **S6 分层表达服务**（推荐） | canonical 保底 + 表达层 opt-in + 验证 + diff + 反馈 | 不牺牲准确性、可回退、可审计、渐进增强 | 需要确认流/产品设计；多一层延迟 |

### 3.1 为什么推荐 S6（而不是直接全量 LLM 美化）

1. **准确性是硬约束**：优美不能以"新增/丢失事实"为代价（例：把"项目需要加班"美化成"团队挑灯夜战"新增了"夜间工作"信息——必须拒绝）。
2. **可回退**：验证失败或用户不满意时，永远能回到 canonical；系统不会比现状更差。
3. **可审计**：每个表达候选带来源（模板/检索/模型）、验证结果、diff；便于追责与改进。
4. **可渐进**：先上 S2（零模型），再加 S4（LLM），再积累 S3（表达资产），最后用偏好数据训练/校准打分；S5 作为统一目标函数。

---

## 4. 推荐架构（S6）

```
概念序列 s + 语境/profile c
   │
   ├─ 规范层：y₀ = r(s)（永远生成，永远可用）
   │
   ├─ 候选生成 C(s,c)
   │     · S2 模板实例化（体裁/语体）
   │     · S3 表达库检索（人审句/成语，带出处与许可）
   │     · S4 LLM 受约束生成（N 候选，明确"只改表达不改事实"）
   │
   ├─ 硬验证（任一失败 → 丢弃候选）
   │     · 数字/时间/金额/百分比保持
   │     · 否定/模态/因果方向保持
   │     · 专名/术语/引号内容保持
   │     · 不新增原文没有的命题（双向蕴含 + LLM judge + 抽检）
   │
   ├─ 软打分 U(y|c)
   │     · 流畅度/语法性
   │     · 语体一致（公文/口语/文学/科普）
   │     · 简洁度/信息密度
   │     · 修辞贴切度（可选，按 profile）
   │
   └─ 输出
         · canonical（默认，机器通信用）
         · 表达建议（diff + 来源 + 验证结果 + 置信度）
         · 用户确认后替换；保留原文与编辑日志
```

### 4.1 Profile 示例

```json
{
  "genre": "work-report",          // work-report / speech / essay / chat / poetry
  "register": "formal",            // formal / neutral / informal / literary
  "audience": "management",
  "brevity": 0.7,                  // 0..1 越简越好
  "figurative": 0.2,               // 0..1 修辞/成语使用倾向
  "forbidden": ["网络流行语", "过度抒情"],
  "max_len_ratio": 1.3             // 相对 canonical 的长度上限
}
```

### 4.2 硬约束（不可协商）

- **不新增命题**：不加入原文没有的时间、地点、因果、程度、目的、评价。
- **不丢信息**：数字、否定、限定词、模态（可能/必须）、比较级、专名、引语必须保留。
- **不改变立场/语气强度**：除非 profile 明确要求且验证通过。
- **高风险领域默认关闭**：医疗、法律、财务、安全指令只输出 canonical 或"建议+人工复核"。

---

## 5. 数学保证

### 命题 1（构造性保真）

若验证器 `V` 是 sound 的（`V(y,s)=1 ⇒ y` 与 `s` 语义等价且不新增事实），则任何被接受的表达 `y*` 与规范渲染 `y₀` 语义等价，准确性不受损。

**证明**：`y* ∈ F_V(s)`，由 soundness 得 `q(y*)=s=q(y₀)`。∎

### 命题 2（验证器有误时的风险界）

若 `V` 在冻结校准集上的假接受率（把语义失真判为通过）≤ α，则在可交换假设下，被接受表达的语义失真率 ≤ α（选择性风险控制；Chow 1970、Franc et al. JMLR 2023、SGR NeurIPS 2017、SCRC 2025，详见 [NOISE-SCHEME-MATH-PROOF.md](NOISE-SCHEME-MATH-PROOF.md) 定理 1–2）。

**用途**：表达层必须用冻结 holdout 校准验证器/阈值；测试集不可调参。

### 命题 3（回退支配）

设服务输出 `y_out = y*`（若存在可行候选）否则 `y_out = y₀`。若 `U` 在同一验证约束下评估，则对任何输入，
`U(y_out|c) ≥ U(y₀|c)` 当且仅当存在通过验证的候选；否则严格相等（回退）。
即**表达层不会比规范层更差**（在验证器假设下）；最坏情况等于现状。

### 命题 4（确定性与一对多相容）

固定 `(s, c, seed, tie-break)`，`y*` 是确定的；不同 `c` 给出不同 `y*` 属纤维内选择。因此"同语境确定、跨语境一对多"与公理①的规范函数主张不冲突。

### 诚实边界

- "优美"不是可全局定义的序：必须**按 profile** 做偏好评测（Bradley–Terry），不能宣称"普遍更优美"。
- 验证器（NLI/LLM judge）不 sound；α 必须实测。
- 单目标打分易被 reward hacking（堆砌辞藻、空洞排比、过度成语）；需多样性约束、长度约束、人工抽检与偏好数据迭代。

---

## 6. 研究对照（2023–2026）与设计启示

| 方向 | 代表工作 | 结论 | 采纳 |
|---|---|---|---|
| 可控文本生成 | Controllable Text Generation survey（iaar-shanghai） | 控制属性需显式建模；风格/语义约束是第一等问题 | profile 作为一等输入；硬约束与软偏好分离 |
| 多目标解码 | Kumar et al., NeurIPS 2021（continuous optimization） | 生成可写成"LM 概率 + 目标约束"的多目标优化 | 与 URF 能量框架同构；S5 的理论基础 |
| 语言属性可控复述 | Elgaar et al., EMNLP 2025 Findings（Linguistically-Controlled Paraphrase Generation） | 在保义前提下可精确控制句法/词汇属性 | S2/S4 的属性控制清单来源 |
| 蕴含关系感知复述 | Sancheti et al., AAAI 2022（Entailment Relation Aware Paraphrase） | 用蕴含关系约束复述方向与强度 | 硬验证的"方向/强度保持"设计 |
| 奖励模型/偏好优化 | DPO（2023）、reward model 综述、RRPO（2026）、RELATE（2026） | best-of-N + reward/preference 可有效对齐风格与质量 | S4 的排序器与后续偏好学习 |
| 语义忠实检查 | MiniCheck（EMNLP 2024）、Erlangshen NLI、SummaC/ContraDoc | 接地蕴含检查可行，但需低 FPR 设计与校准 | V 的实现选项；按域校准 |
| 中文修辞增强 | 王雯等, CCL 2024（修辞认知增强） | LLM 对部分修辞认知不足，可通过领域信息分解增强 | 修辞贴切度作为软分；不把"多修辞"当唯一目标 |

**设计结论**：不做"无约束 LLM 美化"；做**受约束生成 + 保真验证 + 按 profile 的偏好打分 + 规范层回退**。这与噪声方案的 "correct-as-hypothesis" 同构，可称为 **beauty-as-hypothesis, canonical-as-truth**。

---

## 7. 示例

概念束：`{项目, 下周, 交付, 需要, 加班}`，profile = 公文/管理受众：

| 候选 | 判定 |
|---|---|
| 项目下周交付，需要加班。 | canonical，永远可用 |
| 为确保项目按期交付，需安排加班。 | 通过：无新增事实，语体更正式 |
| 项目交付在即，团队需挑灯夜战。 | **拒绝**：新增"夜间工作"信息（原文未授权） |
| 项目下周必须交付，大家务必加班！ | 通过但语气增强；若 profile 要求"温和"则拒绝 |

其他例子：

- `{他, 很, 高兴}`：canonical「他很高兴。」；口语「他高兴坏了。」；书面「他喜不自胜。」（需确认"喜不自胜"不新增"难以自控"的程度义，按验证器判定）。
- `{订单, 减少, 30%}`：canonical「订单减少了30%。」；**不得**改成「订单大幅减少」（丢数字）或「订单增加」（方向翻转）。
- `{会议, 取消}`：canonical「会议取消。」；正式「本次会议已取消。」；**不得**加"因故"（新增原因）。

---

## 8. 评测

1. **保真审计（硬指标）**：数字/否定/实体/时间保持率 = 100%（保护集）；双向蕴含通过率；新增命题率。
2. **偏好评测（软指标）**：按 profile 做成对比较（canonical vs 表达候选），Bradley–Terry 估计胜率与置信区间；至少双人/双模型评审，报告一致性。
3. **多样性/退化检查**：重复句比例、成语堆砌率、长度膨胀率、模板腔检测。
4. **风险-覆盖**：自动采纳表达的覆盖率 vs 失真率；失败回退率。
5. **成本/延迟**：每千字 token/时间；缓存命中率。

验收建议：保真审计全过 + 偏好胜率显著高于 canonical（按 profile 报告）+ 回退 100% 可复现。

---

## 9. 实施路线（建议）

| 阶段 | 内容 | 依赖 | 验收 |
|---|---|---|---|
| R0 | profile schema + 验证器骨架 + 评测集（人工写 canonical/优雅对） | 无 | 保真审计 100% |
| R1 | S2 体裁模板（公文/口语/科普），零模型 | 无 | 模板覆盖/回退率；人工审校 |
| R2 | S4 LLM best-of-N + 硬验证 + 软打分（opt-in） | 本地/云模型 | 偏好胜率、失真率、延迟 |
| R3 | S3 表达库（人审+出处+许可）与检索适配 | 语料/许可 | 引用准确、错配率 |
| R4 | 偏好数据 → 打分器/小模型校准；S5 能量统一 | 用户反馈 | 胜率提升、无回归 |

注意：R2 之前不改变默认输出；表达层始终 opt-in。

---

## 10. 风险与限制

- **审美主观/文化差异**：不存在普适"优美"；按 profile/受众评测，不做全局宣称。
- **验证器误差**：NLI/LLM judge 有假接受；高风险场景人工复核。
- **表达过载**：成语/修辞堆砌、语义漂移、语气改变；用长度/多样性/风格约束抑制。
- **版权/出处**：S3 表达库必须记录来源与许可；不得直接搬运受版权保护的整句。
- **性能**：best-of-N + 验证成本高；缓存、分级（先模板后 LLM）、批量处理。
- **机器通信场景**：机器对机器仍应使用 canonical（无歧义、可校验）；优美层面向人类读者。

---

## 11. 与现有实现的关系

- 现有 [render-expr.js](../src/mapping/render-expr.js) 提供词级 A-F 与 dispatch（canonical 默认）；本设计是**句级表达层**的扩展，不替换现有行为。
- 现有 URF 证明（[RENDERING-UNIFIED-ENERGY-PROOF.md](RENDERING-UNIFIED-ENERGY-PROOF.md)）提供能量框架；本设计在其上加"保真硬约束 + 风格软能量 + 回退"。
- 噪声方案的验证器（[NOISE-SCHEME-MATH-PROOF.md](NOISE-SCHEME-MATH-PROOF.md)）与本设计的 V 同源，可共享校准与评测基础设施。

---

## 12. 参考来源

- Controllable Text Generation survey: https://github.com/iaar-shanghai/ctgsurvey
- Multi-objective decoding as continuous optimization (NeurIPS 2021): https://papers.neurips.cc/paper/2021/file/79ec2a4246feb2126ecf43c4a4418002-Paper.pdf
- Linguistically-Controlled Paraphrase Generation (EMNLP 2025 Findings): https://aclanthology.org/2025.findings-emnlp.1137.pdf
- Entailment Relation Aware Paraphrase Generation (AAAI 2022): https://ojs.aaai.org/index.php/AAAI/article/view/21376
- RELATE (2026): https://arxiv.org/html/2602.11780v1
- Reward models 综述: https://github.com/jlzhong23/awesome-reward-models
- RRPO (2026): https://www.emergentmind.com/topics/reranking-preference-optimization-rrpo
- MiniCheck (EMNLP 2024): https://arxiv.org/html/2404.10774v2
- Erlangshen NLI: https://github.com/IDEA-CCNL/Fengshenbang-LM
- SummaC: https://github.com/tingofurro/summac
- ContraDoc: https://github.com/ddhruvkr/CONTRADOC
- 中文修辞认知增强 (CCL 2024): https://aclanthology.org/anthology-files/anthology-files/pdf/ccl/2024.ccl-1.70.pdf
- Chow 拒答最优: https://jmlr.org/papers/v24/21-0048.html
- SGR: https://arxiv.org/abs/1705.08500
- SCRC: https://arxiv.org/html/2512.12844v1

> 本文件是设计提案，不是已实现功能；阈值/胜率/成本需在自有数据上实测。semanticApproval=false。
