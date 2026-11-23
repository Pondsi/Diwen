# ASR 转写清理与重写：独立项目设计（可复用）

> 版本 1.0 · 2026-11-21
> **定位**：ASR 之后、下游使用之前的文本后处理项目。与迪文解耦，任何项目都可复用；ASR 声学模型本身不在范围内。
> **语义承诺分三档，输出必须标明属于哪一档**：
> 1. `literal`：ASR 原文（永远保留，可回溯）；
> 2. `faithful-clean`：忠实清理稿（删语气词/重复、修识别错字），默认自动档，FPR 优先；
> 3. `editorial-rewrite`：编辑性改写稿（书面化/逻辑重排），默认只作建议，须验证+确认。
> **核心原则**：correct-as-hypothesis, never overwrite（纠正作为假设，绝不覆盖原文）；原文与每个编辑均留痕；高风险改动只建议不执行。

---

## 0. 问题定义

输入：

```
x = w1 … wn                  ASR 输出文本（字/词序列）
可选：N-best 假设 H1..Hk      ASR 解码候选
可选：每词/字置信度 c_i        ASR 后验
可选：时间戳、说话人、音频     声学证据
可选：领域、术语表、用户词典
```

输出：

```
faithfulText                 忠实清理稿
edits[]                      类型化编辑（span、原文本、替换文本、类型、置信度、证据）
flags[]                      不确定/需复核/矛盾（如 ENTITY_UNCERTAIN、INTENT_HYPOTHESIS、CONTRADICTION）
suggestions[]                可选纠正建议（review 模式）
rewrite?                     可选改写假设（含 diff、验证结果、置信度）
provenance                   原文、ASR 元数据、模型/规则版本
```

### 0.1 噪声分类（本项目的作业面）

| 类别 | 现象 | 典型来源 | 建议处理档 |
|---|---|---|---|
| **A 识别噪声** | 同音/近音替换（在/再、做/作、在见→再见）、增字、漏字、分词/标点缺失、专名/术语长尾错 | ASR 声学/语言模型 | faithful-clean |
| **B 口语不流畅** | 填充词（嗯、啊、那个、就是说）、词/片段重复（口吃）、改口重启、截断音节、false start | 说话习惯 | faithful-clean（可配置保留） |
| **C 说话人因素** | 口音/发音不准使 ASR 写成发音不同的字词、方言、口误（说错词）、code-switch | 说话人 | 先 flag；有音频/N-best 才提升置信；口误属意图推断，只建议 |
| **D 书面化需求** | 连接词冗余、语序倒装、碎片句、逻辑跳跃、句段顺序 | 口语转书面 | editorial-rewrite（建议） |
| **E 边界：ASR 没错但用户说错** | literal 与 intended 不一致 | 说话人自身失误 | 只能作 `INTENT_HYPOTHESIS`，绝不能"忠实纠正" |

> 关键区分：**C/E 不是 ASR 错**。把"用户说错的词"直接改成"用户想说的词"属于意图推断，不是转写清理；必须高阈值 + 明确标记 + 默认不自动采纳。

---

## 1. 设计原则

1. **原文不可丢**：任何模式都输出 `literal`；编辑可逆（见定理 3）。
2. **选择性接受**：只在高置信时自动改；拿不准保留原文并 flag（选择性风险控制，见定理 1）。
3. **受控候选集**：纠正候选来自音近/形近混淆集、N-best、检索库、KB；不允许无约束生成（见定理 2、4）。
4. **保护集硬约束**：数字、时间、金额、否定词、专名、引号/URL/代码。保护集内的 token 不会被 P0-P2 修改；实体只能走 KB 精确/近音匹配（见定理 4）。
5. **不引入新命题**：美化/改写不得新增原文没有的事实、因果、程度、时间信息（见定理 5）。
6. **分层交付**：忠实清理与编辑改写是两套开关、两套验收；改写默认关闭。
7. **可回溯、可撤销**：随文返回编辑日志与原文；任何下游都能回退。

---

## 2. 系统架构（P0–P4 + 验证器）

```
ASR 文本(+N-best/置信度/音频可选)
   │
   ├─ P0 规范化 + 保护集 + 机械清理（确定性规则）
   │     · Unicode/全半角/空白/标点规范化
   │     · 数字/否定/专名/引号/URL/术语识别 → 保护集
   │     · 填充词表、紧邻重复 n-gram、口吃模式、截断音节修复
   │
   ├─ P1 ASR 替换纠错（核心）
   │     候选生成（音近混淆集/N-best/检索/KB）→ 打分 → 选择性门控 → 采纳/弃权
   │
   ├─ P2 不流畅处理（检测 + 可配置删除/保留）
   │
   ├─ P3 标点与分段恢复（可选）
   │
   ├─ P4 编辑性改写（默认仅建议）
   │     受约束生成 → diff → 验证器（保护集/双向蕴含/矛盾/实体一致性）→ 确认
   │
   └─ Verifier 贯穿：保护集检查、双向蕴含、矛盾门、实体一致、数字/否定保持
```

### 2.1 数据结构

```ts
type Edit =
  | { op: 'delete'; span: [number, number]; text: string; type: 'filler'|'repetition'|'truncation'|'repair'; confidence: number; evidence: Evidence }
  | { op: 'replace'; span: [number, number]; from: string; to: string; type: 'asr_sub'|'entity'|'punctuation'; confidence: number; evidence: Evidence }
  | { op: 'insert'; pos: number; text: string; type: 'punctuation'|'particle'; confidence: number; evidence: Evidence }
  | { op: 'move'; span: [number, number]; to: number; type: 'reorder'; confidence: number; evidence: Evidence };

type Evidence =
  | { kind: 'pinyin'; distance: number; confusion: string }        // 音近混淆
  | { kind: 'nbest'; hypotheses: string[]; support: number }       // N-best 支持度
  | { kind: 'lm'; logRatio: number; model: string }                // 语言模型对数比
  | { kind: 'retrieval'; exampleIds: string[]; score: number }     // 检索证据
  | { kind: 'kb'; entryId: string; match: 'exact'|'pinyin' }       // 实体库
  | { kind: 'rule'; ruleId: string };                              // 规则证据

interface CleanResult {
  literal: string;
  faithfulText: string;
  edits: Edit[];
  flags: Flag[];
  suggestions?: Edit[];
  rewrite?: { text: string; diff: Diff[]; verified: boolean; confidence: number; verifier: string };
  provenance: { asr?: object; models: string[]; rules: string[]; original: string };
}

cleanTranscript(input: {
  text: string;
  nbest?: string[];
  confidences?: number[];
  timestamps?: Array<[number, number]>;
  audio?: unknown;                  // 可选；不传则走纯文本路径
  lang?: string; domain?: string;
  protectedTerms?: string[];
  mode: 'faithful' | 'review' | 'rewrite';
  keepDisfluencies?: boolean;
}): Promise<CleanResult>;
```

### 2.2 P0：保护集（先于一切编辑）

- 数字/时间/金额/百分比：正则 + 中文数字/单位识别；不得改写成"大约/大幅"等模糊词。
- 否定词（不、没、无、未、别、勿、非、莫……）与否定构式（"不得不"、"并非"）。
- 专名：NER + 用户词典 + 领域术语表；引号内内容、URL、代码、英文术语。
- 规则：保护集 span 仅允许"实体 KB 纠正"一种例外，且必须 `match:'pinyin'` 精确命中 KB；其余编辑一律跳过。
- 删除类规则额外保护："不/没"等若出现在重复模式中（如"不，不是"），只能先做 repair 分类，不能按重复删除。

### 2.3 P1：ASR 替换纠错（核心模块）

**候选生成**（按可用信号分层）：

1. **音近混淆**：汉字→拼音（声母/韵母/声调）；混淆集 = 同音 + 近音（zh/z、ch/c、sh/s、n/l、in/ing、en/eng、h/f、r/l、前后鼻音、声调错误）；拼音编辑距离 ≤ δ（建议 δ=1，声调单独计分）；可接开源同音词典（如 ChineseHomophones，**使用前核许可**）。
2. **N-best 对齐**：对 1-best 与其余假设做编辑对齐，取差异位置 union；被多假设支持的替换优先。
3. **检索增强**：从历史 (ASR, ground-truth) 对中按词面相似度检索 k 条，作为 in-context 证据（GEC-RAG 模式）；实体候选从 KB 按拼音召回。
4. **合成错误数据**：对训练/校准文本按同音词典注入替换错误（PY-GEC 配方），用于学习/评估。

**打分**（noisy channel + 上下文）：

```
score(y) = log P_LM(y) + α·log P_phon(x|y) + β·log P_ctx(y|context) + γ·retrieval(y)
accept  ⇔  score(y*) − score(x) > τ(domain)  ∧  y* ∈ C(x)  ∧  edit passes protected-check
```

- `P_phon(x|y)` 用混淆集/拼音距离估计（声母、韵母、声调可加权）。
- `P_ctx` 可用 n-gram/LLM 打分；有 N-best 时用支持度。
- **pinyin-rerank**：多个候选（直改/拼音输入/重转写）时，选择与各候选及输入的拼音 CER 最低者，抑制幻觉（PY-GEC 报告的实践）。

**约束**：

- 只改词级 span；词内单字改动的 edit distance 受限（拼音距离/字形距离）。
- 专名只走 KB；数字/否定在保护集，不能进入候选替换。
- 拒绝"整句重写"式纠错（那是 P4，不是 P1）。

### 2.4 P2：不流畅处理

- 填充词表（嗯、呃、啊、那个、就是、然后、对吧……）+ 语境判断（"然后"在叙事中可能是合法连接词，需保留）。
- 紧邻重复：词级 n-gram 重复、片段重复、单字口吃（"我我我们"）；只删冗余，不删信息。
- 改口/重启：`X…不，Y` → 保留 Y，删除 X（可配置保留）。
- 截断音节：仅在词库外且明显残缺时作 `truncation` 标记，修复候选受 P1 门控。
- 时间戳与说话人边界保留；跨句重复仅在窗口内处理。

### 2.5 P4：编辑性改写（默认只建议）

- 受约束生成：输入必须是 `faithfulText` + 概念/事实清单 + 保护集；提示词要求"只改表达、不改事实"。
- 输出 diff 化编辑，不直接替换全文；diff 粒度到句/短语。
- 验证器：
  1. 保护集逐项存在且值不变；
  2. 数字/否定/实体/时间/因果连接词保持；
  3. 双向蕴含（原文⇔改写）通过；
  4. 矛盾门（显式反义、否定冲突）不新增；
  5. 不新增原文没有的命题（LLM-as-judge + 人工抽检）。
- 任一失败 → 拒绝该改写，回退 `faithfulText`，并记录原因。
- 高风险领域（医疗/法律/财务）默认关闭自动改写，仅输出建议。

---

## 3. 数学证明

> 以下是设计所依赖的保证与**明确假设**；不是对所有分布的无条件承诺。

### 3.1 模型

- 意图序列 `y ∈ V*`，观测转写 `x ∈ V*`，ASR 信道 `P(x|y)`，语言先验 `P_LM(y)`。
- 候选集 `C(x) ⊆ V*`（音近/N-best/检索/KB），且 `x ∈ C(x)`（原文永远可作候选）。
- 编辑脚本 `e = (e1..em)`，`apply(e,x) = x'`；每个 `ei` 带 span 与原文本。
- 保护集 `P(x)`；编辑约束 `E_P`：不得修改 `P(x)` 内 token（实体 KB 例外）。

### 定理 1（选择性风险控制 / 拒答最优）

**陈述**：在 0-1 损失 + 弃权代价 ε 下，逐点最优策略是"接受当且仅当后验错误率 `r(x) ≤ ε`"（阈值化）；用冻结校准集按 SGR/SCRC 选择阈值，可在交换性假设下保证接受集的选择性风险 `R_S ≤ α`（以概率 ≥ 1−δ）。

**证明草图**：逐点最小化 `ℓ·c + ε(1−c)`，对 `r(x)` 阈值化（Chow 1970；Franc–Prusa–Voracek, JMLR 2023）。有限样本界：SGR（Geifman–El-Yaniv, NeurIPS 2017）；无分布版：SCRC 2025（Hoeffding/DKW 校准）。

**用途**：P1/P2/P4 的自动采纳阈值必须来自冻结 holdout 校准；测试集不可调参。**误改率（FPR）是第一指标**。

**假设与失效**：校准集与测试同分布/可交换；跨领域、跨 ASR 系统需分别校准。

### 定理 2（混淆集误纠率上界）

**陈述**：若只接受满足
`log[P(y)P(x|y) / (P(x)P(x|x))] > τ`
的候选 `y ≠ x`，且每个位置候选集大小 ≤ K，则单点误接受概率
`P(false accept) ≤ K·e^{−τ}`
（union bound；Brill–Moore 2000 的 likelihood-ratio 判据）。

**证明草图**：假接受需要某个错误候选的对数比超过 τ；对至多 K 个候选做 Boole 不等式。K 由音近编辑距离限制（δ=1 时很小）。

**用途**：把"误纠率可控"从口号变成可计算上界；δ 越小、τ 越大，上界越紧（代价是召回下降）。

**假设**：对数比分数有界/次指数尾；`P(x|y)` 估计准确度影响实际 FPR；文档级 FPR 需按 token 数取并集上界（保守）。

### 定理 3（编辑可逆 / 保护集构造性保持）

**陈述**：对 P0-P2 的编辑脚本 `e`：
1. 存在逆编辑 `e^{-1}` 使 `apply(e^{-1}, apply(e,x)) = x`（delete/replace/insert；move 需锚点，含锚点可逆）；
2. 若所有编辑满足保护约束 `E_P`，则 `apply(e,x)` 保留 `P(x)` 的每个 token 及其值。

**证明**：delete/replace/insert 在编辑日志中保存 span 与原文，逐条逆序恢复即得原串；move 保存源/目标与边界锚点。保护约束排除了对 `P(x)` 的任何 delete/replace，故 protected token 逐字不变。∎

**推论**：否定词、数字、实体不会被 P0-P2 静默删除或改写；任何"意思反转"类改动必须显式违反保护约束才会发生——而在实现中被门禁拒绝。

### 定理 4（实体零幻觉纠正，sound by construction）

**陈述**：将实体纠正限制为 KB 候选（拼音完全一致 + KB 条目命中），禁止自由生成；则不存在"KB 中不存在的实体被写入"的错误。

**证明**：输出实体只能取自 KB 候选集；若 KB 无匹配，则不改（可能漏纠，但不会臆造）。∎

**权衡**：以召回换精度；KB 覆盖决定上限。实体改写（同一实体的不同指称）不在 P1 范围。

### 定理 5（改写门控的语义风险界）

**陈述**：改写 `R` 仅在以下条件全部满足时被接受：
(a) 保护集/数字/否定/实体/时间保持；
(b) 双向蕴含验证器 `V(T_f, R)=1`；
(c) 矛盾门不新增冲突。
若 `V` 在冻结集上的假接受率（把语义失真判为通过）≤ α_v，则在交换性假设下，被接受改写的语义失真率 ≤ α_v。

**证明**：这是定理 1（选择性风险）在"改写-Hypothesis"上的直接应用；失败则回退 `T_f`，因此改写不会使系统低于忠实稿的验证语义水平（除验证器假接受外）。∎

**诚实边界**：NLI/LLM 验证器不是 sound 的；α_v 必须实测，且高风险场景需人工复核。**不得宣称"改写绝对保真"**。

### 定理 6（增加信号不劣于原文基线，需重校准）

**陈述**：在选择性框架下，把 N-best/音频置信度加入打分并**重新校准阈值**，若新似然比在 ROC 意义上优于旧分（Neyman–Pearson/Blackwell 支配），则风险-覆盖曲线不劣。

**证明**：似然比检验在给定 FPR 下最大化召回（Neyman–Pearson）；若新统计量按似然比排序且信息更细，则 ROC 支配。∎

**假设**：信道/先验估计正确、重新校准；若模型错配，可能反而变差——所以必须做消融与校准，不可默认"多信号一定更好"。

---

## 4. 校准与评测

### 4.1 数据切分

- 按**说话人 + 领域 + ASR 系统**切分，不只随机切句；冻结 holdout 用于阈值校准。
- 真实 ASR 输出为主；合成错误（同音替换）只用于训练/压力测试，不能替代真实评测。
- 对抗集：否定、数字/金额、人名/机构、方言/口音、code-switch、长尾术语。

### 4.2 指标（按优先级）

| 指标 | 定义 | 目标 |
|---|---|---|
| **FPR（误改率）** | 被采纳编辑中改变原意的比例 | 第一指标，按域 ≤ α |
| Recall | 修正的真实错误 / 标注错误总数 | 报告但不单独优化 |
| WER/CER Δ | 清理/纠正后相对 ASR 基线 | 正向且 CI 不含 0 |
| 实体保持 | 实体值/类型不变的比例 | 自动档 100%（保护集） |
| 语义等价率 | 双向蕴含通过率（抽检+人工） | 忠实档 ≥ 阈值；改写档单列 |
| 编辑密度 | 每千字各类型编辑数 | 监控异常突增 |
| 回退率 | 用户撤销/改回比例 | 越低越好 |
| 延迟/成本 | 每千字耗时、模型调用 | 按部署预算 |

报告**风险-覆盖曲线**（FPR vs 接受覆盖率），而不是只报单一 F1。

### 4.3 验收门（每个里程碑独立）

- 保护集保持率 = 100%（构造性 + 测试断言）；
- 自动采纳的 FPR 在冻结 holdout 上 ≤ α，且置信区间上界 ≤ α_max；
- 原文可逆性测试 100%（随机抽样逆编辑）；
- 实体无 KB 外输出（构造性断言）；
- 改写验证失败必须回退（故障注入测试）；
- 零回归：原有直通路径（不启用清理时）逐字节一致。

---

## 5. 与最新研究的对照（2023–2026）

| 来源 | 关键结论 | 对本项目的影响 |
|---|---|---|
| **ASR-EC Benchmark**（EMNLP 2025 Industry）<br>https://aclanthology.org/2025.emnlp-industry.110/ | 首个中文 ASR 纠错基准；**单纯 prompting 效果有限**；微调只对部分 LLM 有效；**多模态（音频+文本）增强最佳** | 不能把"LLM 直接改"当默认方案；优先规则/检索/门控；有音频时走多模态路径 |
| **PY-GEC**（Huawei，arXiv 2409.13262）<br>https://arxiv.org/abs/2409.13262 | 拼音增强 + 多任务训练（直改、拼音改、拼音↔文本转换）；中文替换错误约为增删的 20 倍；多任务+PY-GEC 平均 CER 13.43→10.53、实体召回 65.95→72.93；**仍有 5–6% 变差案例**；拼音重排抑制幻觉 | P1 必须内置拼音混淆；必须报告"变差案例率"；pinyin-rerank 作为候选融合手段 |
| **PYG-ASR**（Interspeech 2025）<br>https://www.isca-archive.org/interspeech_2025/zhengjie25_interspeech.html | 音频模型同时输出拼音与文本，AISHELL-1 CER −25%，偏置短语 CER −49.2% | 若可控 ASR，拼音引导是上游增益；本项目在文本侧仍做拼音一致校验 |
| **GEC-RAG**（arXiv 2501.10734, 2025）<br>https://arxiv.org/abs/2501.10734 | 检索近似 (ASR, ground-truth) 示例做 in-context 纠错；KB 扩大后 WER 大幅下降（低资源语言） | 检索模块值得做；对领域/长尾词尤其有效；黑盒 ASR 可用 |
| **HyPoradise / RobustGER**（NeurIPS 2023 / 2025）<br>https://neurips.cc/virtual/2023/poster/73533 · https://github.com/yuchen005/robustger | N-best 假设蕴含纠错信息；噪声鲁棒扩展 | 有 N-best 就用；候选 union + 支持度打分 |
| **Selective Gating for LLM-Based Chinese ASR EC**（2026）<br>http://www.stemmpress.com/jbdc/jbdc20264/4970.html | 专门研究 ASR 后处理中的**过度纠正**，提出门控 | 与本文定理 1/2 同向：门控先于纠正 |
| **Failing Forward / DARAG**（ACL Findings 2025）<br>https://aclanthology.org/2025.findings-acl.125.pdf | 合成错误数据 + 检索增强提升 GER | 训练/校准数据配方可复用 |
| **Full-text Error Correction for Chinese ASR**（arXiv 2409.07790, 2025） | 长录音全文纠错的可行性/挑战 | 长文需分段+跨段一致性；窗口化处理 |
| **CSC/GEC 栈**（pycorrector、MacBERT4CSC、simple-csc/C2EC ACL2025、MSLLM ACL2025、EARM ACL2026、MuCGEC） | 中文拼写纠正/调序的成熟件；置信度与最小编辑控制误纠 | P1 的候选打分/重排可复用；许可需 Apache/MIT 优先 |
| **NLI/忠实性检查**（MiniCheck EMNLP2024、Erlangshen、SummaC、ContraDoc、RRC-DSCD EMNLP2025） | 定义/上下文接地检查、篇章矛盾检测 | P4 验证器与 L4 矛盾门的实现选项 |
| **不流畅检测**（LARD 2025、filler 数据集 arXiv 2203.15135、LLM 去不流畅 2024） | 填充词/重复/改口的检测与生成数据 | P2 的检测器与合成训练数据 |
| **可控生成/风格重写**（CTG survey、multi-objective decoding NeurIPS 2021、RELATE 2026） | 多目标解码、约束生成、奖励模型 | P4 的"只改表达不改事实"控制与打分 |

> 许可纪律：优先 Apache-2.0/MIT；无 LICENSE、AGPL、CC-BY-NC 的代码仅借鉴或仅评测，商业化前逐项核实。ChineseHomophones 等资源使用前确认许可。

---

## 6. 实施路线（独立于任何下游）

| 里程碑 | 内容 | 验收 |
|---|---|---|
| **M0** | P0 规则 + 保护集 + 编辑日志 + 评测骨架（真实 ASR 小样本 + 合成对抗） | 保护集 100%、可逆 100%、直通零回归 |
| **M1** | P1 文本路径：拼音混淆集 + LM/LLM 打分 + 冻结 holdout 校准 + 弃权 | FPR ≤ α（按域）、风险-覆盖曲线、变差案例报告 |
| **M2** | N-best/置信度接入 + 检索增强 + 实体 KB 保护 | N-best 增益消融、实体零幻觉断言 |
| **M3** | P2 不流畅 + P3 标点分段 | 清理准确率/误删率、时间戳保持 |
| **M4** | P4 改写假设 + 验证器 + diff 审阅 | 双向蕴含通过率、失败回退 100%、人工抽检 |

每阶段独立门禁；不允许"先上线再校准"。

---

## 7. 端到端示例

### 示例 1：同音错 + 填充词（自动档）

ASR 原文：

> 那个…我们这个项目呢，就是，就是这个项目，下周要交付，对吧，所以，呃，大家要加斑。

处理：

- P0：删 `那个/呢/就是/对吧/呃`；去重 `就是`；保留 `这个项目`；
- P1：`加斑` → `加班`（拼音 jiā bān 同音，词库内，置信 0.97，音近距离 0）；
- 输出 faithful：`我们这个项目下周要交付，所以，大家要加班。`
- edits 记录 7 条；flags 空；literal 原文保留。

### 示例 2：发音不准 / 专名（保守档）

ASR 原文：

> 请把文件发给张珊，就是弓长张，山珊。

- `张珊` 在 KB 中不存在；`张姗` 存在且拼音一致（zhāng shān）；
- 处理：仅输出 `ENTITY_UNCERTAIN` 建议 `张姗`，**不自动替换**；保护集包含人名词 span；
- 输出 faithful 原文不变，suggestions 含候选 + KB 证据；等待用户确认。

### 示例 3：改写建议被拒绝（语义新增）

faithful：`项目下周交付，需要加班。`

LLM 改写候选：`项目交付在即，团队需挑灯夜战。`

- 验证：`挑灯夜战` 新增"夜间工作"信息，原文未授权 → **拒绝**；
- 备选：`项目交付在即，团队需安排加班。` → 双向蕴含通过、数字/否定无冲突 → 作为建议输出；
- 永不静默替换 faithful。

---

## 8. 风险与限制

1. **文本-only 上限**：没有音频/N-best/置信度时，发音偏差与用户口误难区分；只能高弃权率 + flag。
2. **口音/方言**：混淆集需按方言扩展；通用混淆集可能不够。
3. **验证器不可靠**：NLI/LLM judge 有假接受；定理 5 的保证以 α_v 为条件，不能当绝对保真。
4. **改写改变语气/风格/立场**：默认关闭；高风险场景必须人工复核。
5. **长文一致性**：跨段指代、术语、数字需全局约束；窗口化时保留上下文摘要。
6. **隐私**：音频与转写可能敏感；优先本地推理；不上传原始音频；日志脱敏。
7. **成本**：LLM 打分/验证在大规模下昂贵；规则 + 小模型优先，LLM 只做困难样本。

---

## 9. 与迪文（Diwen）的可选关系

- 迪文不是本项目的依赖。若下游同时使用迪文，可把 `faithful-clean` 的候选义项交给迪文概念坐标做**语义一致性检查**（定义-语境矛盾、显式反义冲突），作为 P4 验证器的一个附加信号。
- 反过来，本项目的编辑日志可帮助迪文映射层区分"原文噪声"与"真实概念"——但两者保持解耦，互不构成前提。

---

## 10. 参考来源

- ASR-EC Benchmark (EMNLP 2025 Industry): https://aclanthology.org/2025.emnlp-industry.110/
- PY-GEC: https://arxiv.org/abs/2409.13262
- PYG-ASR (Interspeech 2025): https://www.isca-archive.org/interspeech_2025/zhengjie25_interspeech.html
- GEC-RAG: https://arxiv.org/abs/2501.10734
- HyPoradise: https://neurips.cc/virtual/2023/poster/73533
- RobustGER: https://github.com/yuchen005/robustger
- Failing Forward (ACL Findings 2025): https://aclanthology.org/2025.findings-acl.125.pdf
- Full-text Chinese ASR EC: https://arxiv.org/abs/2409.07790
- Selective Gating (2026): http://www.stemmpress.com/jbdc/jbdc20264/4970.html
- Filler word dataset: https://arxiv.org/abs/2203.15135v2
- CTG survey: https://github.com/iaar-shanghai/ctgsurvey
- Multi-objective decoding (NeurIPS 2021): https://papers.neurips.cc/paper/2021/file/79ec2a4246feb2126ecf43c4a4418002-Paper.pdf
- RELATE (2026): https://arxiv.org/html/2602.11780v1
- pycorrector: https://github.com/shibing624/pycorrector
- MacBERT4CSC: https://huggingface.co/shibing624/macbert4csc-base-chinese
- MuCGEC: https://github.com/HillZhang1999/MuCGEC
- simple-csc / C2EC: https://github.com/Jacob-Zhou/simple-csc
- MiniCheck: https://github.com/Liyan06/MiniCheck
- Erlangshen: https://github.com/IDEA-CCNL/Fengshenbang-LM
- SummaC: https://github.com/tingofurro/summac
- ContraDoc: https://github.com/ddhruvkr/CONTRADOC
- RRC-DSCD (EMNLP 2025): https://aclanthology.org/2025.emnlp-main.67/
- 中文修辞认知增强 (CCL 2024): https://aclanthology.org/anthology-files/anthology-files/pdf/ccl/2024.ccl-1.70.pdf
- ChineseHomophones: https://github.com/Liangsli/ChineseHomophones （许可待核）

> 本文件为设计文档，不是已验收实现；所有阈值/收益数字需在自有数据上复测。semanticApproval 不适用（本文非语义数据批准）。
