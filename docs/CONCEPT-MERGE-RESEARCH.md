# 迪文跨语言概念合并：调研、数学框架、多模型交叉验证与决定

- 日期：2026-11-18（研究+决策任务，主人授权"概念合并方向由你自行决定"）
- 性质：scratch 研究报告（tmp/ 已 gitignore）。**不修改 src/data/docs/packages**；主线据此合并入 docs。
- 执行约束：公理⑤（docs/LANGUAGE-INDEPENDENT-MAPPING.md）全程有效；密钥仅内存读取，未打印/未写入/未提交；未使用 cc 标签 key、未使用 ultraspeed 模型。
- 交叉验证原始响应：`tmp/xval-results/*.sse`（SSE 原始流）、`*.parsed.json`（解析后）、`agreement.json`（一致性统计）。本报告不含任何密钥。

---

## 0. 摘要（决定预览）

**决定：默认不合并；合并单位是"义项"而非"词"；只有同时通过四条结构判据（义项双射、坐标恒等、无文化特有义、构式兼容）的义项对才允许共享坐标；词级整体合并额外要求全部义项一一对应，属罕见情形。部分重叠一律"链接不合并"（类型化对齐链接，不共享 ID）。** 合并是全部语言独立映射完成后的后置派生层，不是枢轴；不设合并率目标；全程可逆、保留各语言来源。数学上，"大部分不可合并"由三重独立过滤（义项基数不对等 × 语义场划分差异 × 文化特有义）的合取给出结构性证明；信息论给出合并信息损失下界 ≥ log₂(k_A/k_B) bit/词例。4 个云端模型（deepseek-v4-pro / glm-5.3 / kimi-k3.1-pro / gpt-6-sol）对 8 对跨语言概念交叉验证：三分类平均两两一致率 85.4%（Fleiss κ=0.470，类别偏斜压低 κ）；按"可合并 vs 不可合并"二分类一致率 93.75%（κ=0.632）；P1–P7 全票不可词级合并，唯一词级可合并多数对是标准化科技人工物（计算机/computer）——与调研和数学判据一致（详见 §4）。

---

## 1. 背景与问题定义

迪文（Diwen）是机器可校验的概念坐标系统：S3a 语义场 × S3b 构式。中文已可交付（npm diwen@6.2.0）。公理⑤要求：每种语言以自身语义为锚独立直接映射到迪文，无枢轴语言；**所有语言独立映射完成后才审查跨语言可合并部分；大部分不能合并是常态，不强行统一义项或共享 ID**。

主人长期路线（docs/IMPROVEMENT-ROADMAP.md round149，路线 10 项）第 4 项为"合并概念、消除自然语分区"，第 5–10 项为机器扩展概念。两者存在张力：若合并尺度失控，"消除分区"会退化为强行统一义项，违反公理⑤并制造义项混淆；若完全禁止合并，机器侧互操作与概念压缩收益归零。本报告回答：**哪些可合并、哪些禁止、判据与流程是什么、与公理⑤如何协调**。

关键事实（项目内部，供数学节引用）：
- gold 评测按义项聚类：ρ≈0.6202（义项内句间相关），Deff=1+(m−1)ρ≈4.709，有效样本 n_eff≈233；**cluster CI 半宽≈±6.55pp（权威）**，朴素 ±3pp 误导；义项级真 ±3pp 需 ~1058 独立义项（现 157）。（docs/PROJECT-HANDOVER.md §14.7-2 / round129；docs/DIWEN-ZH-USABILITY-PROOF.md）
- 现行规范门禁：双方独立可追溯定义；对照完整语义条件/适用范围/语法角色/反例；证明可合并才合并；保留来源与可逆追溯；证据不足结论为"不合并/待审"。（docs/LANGUAGE-INDEPENDENT-MAPPING.md §四）

---

## 2. 调研：现有系统合并什么、怎么失败

### 2.1 本体对齐/匹配（ontology alignment/matching）：LogMap、AML、OAEI

- **对齐 ≠ 合并**。主流系统产出的是对应关系（correspondence，通常是等价断言），两个本体保持独立；"合并（merging）"是更重的操作，会引入一致性风险。LogMap（Jiménez-Ruiz & Cuenca Grau, ISWC 2011，被引 900+）内置推理与**不一致修复**（alignment repair）——说明即使高置信等价断言也会互相矛盾，需要诊断回滚。AML/AgreementMakerLight（Faria et al., OTM 2013；SWJ 2025 回顾）用 WordNet/UMLS 等背景知识做元素级匹配，面向大本体的效率与精度权衡。
- **OAEI 多年评测**（2024/2025/2026 结果报告）：简单基准上 LogMap 精度领先、Matcha/LSMatch 召回领先，但组织方明确观察"多年下来对齐质量仅轻微提升"；**复杂匹配与跨语言匹配显著更难**。Thiéblin et al.（2020, Semantic Web Journal）复杂匹配综述的核心结论：**简单 1:1 等价对应不足以克服概念异质性**，需要 1:n、n:m、条件化等复杂对应。
- 对迪文的启示：跨语言对应的主流形态不是"等价"，而是"复杂/部分对应"。把对齐链接误升级为共享 ID，正是 OAEI 社区反复警告的错误。

### 2.2 上层本体：BFO、SUMO

- **BFO**（Basic Formal Ontology；Otte et al. 2021, Applied Ontology 17(1)；ISO/IEC 21838-2 标准化）：实在论顶层本体，约 36 个类（continuant/occurrent、quality、role 等），**不含任何领域词项**。它支持的是"范畴层整合"：各领域本体共享顶层范畴，但领域概念与词汇保持独立。BFO 的实在论立场明确反对把"概念"当作可随意合并的心理/语言构造——合并的是对同一实在的指称，不是词。
- **SUMO**（Suggested Upper Merged Ontology；Niles & Pease；IEEE P1600.1）：唯一映射到**整个 WordNet 词库**的形式上层本体。映射本质是**多对一投影**：大量英语义项投到同一上层概念，词汇级区分在投影中丢失。SUMO 的成功恰恰说明：**可合并的是上层范畴，不是词义**；它从未声称 WordNet 义项与其他语言词义一一对应。

### 2.3 跨语言词汇语义网：WordNet、BabelNet、Open Multilingual Wordnet

- **WordNet**（Fellbaum 1998）：英语同义词集（synset）网络，义项粒度是英语特有的。
- **BabelNet**（Navigli & Ponzetto 2012；IJCAI 2021 十年综述；官网称覆盖 500 语言）：整合 WordNet + Wikipedia，通过**翻译投影**把各语言词汇化（lexicalization）挂到"多语 synset"。已知局限（综述与后续工作承认）：英语 WordNet 骨架的中心性偏差、投影错误、文化特有词覆盖空洞。关键区分：**把两个词挂到同一 synset 是"词汇化链接"，不是"义项同构证明"**；BabelNet 自己也不保证两侧义项集合双射。
- **Open Multilingual Wordnet / ILI**（Bond & Foster 2013 等）：各语言 wordnet 保留本语言义项 ID，通过 interlingual index 互联。ILI 是映射便利设施，不是语义裁判——与公理⑤"不设枢轴"兼容的做法是：索引可存在，但**不得用索引反推本语言义项划分**（Apidianaki 2012 用跨语言 WSD 辅助 wordnet 建设时亦强调本语言证据）。

### 2.4 UMLS：受控域同义合并的成效与代价

- UMLS Metathesaurus 用 CUI（Concept Unique Identifier）把来自多词表、多语言的**同义原子（atom）**聚为概念，保留每个 atom 的来源。这是"受控生物医学域 + 人工策展"下最成功的同义合并实践。
- 但实证研究揭示代价：Erdogan et al.（2010）发现 **81,512 个概念**存在语义组不一致，并给出错误同义（wrong synonymy）实例；跨语言 UMLS 实体链接（Galperin 2022, Findings of ACL）显示跨语言映射到 CUI 仍显著困难。生物医学是术语最稳定、文化负载最低的域之一，尚且如此；开放词汇域的自动同义合并风险更高。
- 启示：即便在可合并性最高的域，也要**保留 atom 级来源与可逆性**（UMLS 从不删除 atom），且需要持续的一致性审计。

### 2.5 Interlingua 式机器翻译：中间表示的历史教训

- **UNL**（Universal Networking Language；Uchida et al. 1999；Sérasset & Boitet 2000）：号称通用语义表示，实际使用中在"interlingua（独立中间语）"与"pivot（枢轴）"之间摇摆，语义原语与关系标签带有英语/日语设计偏差；消歧仍依赖源语言分析。
- **Dorr（1994）**对翻译分歧（translation divergences）的形式分类（题元/词汇/结构/范畴等分歧）表明：**跨语言非对应是系统性的、可分类的常态**，不是边缘噪声。KANT、Pivot、Esperanto 式 interlingua MT 未能规模化，根因即在此。
- 现代 NMT 同样受影响：Carpuat et al.（2017）证明语义分歧样本显著损害 NMT 学习与翻译质量——统计模型也不能默认"翻译等价 = 概念同一"。
- 对迪文的启示：迪文坐标若被当作 interlingua 使用（源语言→迪文→目标语言），必须承认分歧是常态；坐标层的"可合并核心"只能是分歧分类后剩下的不变量，而非全部词义。

### 2.6 词汇类型学：语义地图、颜色、亲属词、NSM、概念空间

- **语义地图**（Haspelmath 2003；François 2008；Georgakopoulos & Polis 2018）：存在跨语言共享的"概念空间"，但**每种语言在空间上做不同的切割**（colexification 模式不同）。这为"共享坐标空间 + 语言特有划分"提供了语言学模型：可合并的是空间中的点/区域重合处，不是切割本身。
- **颜色词**（Berlin & Kay 1969；Kay & Maffi 1999；Conway et al. 2019）：基本颜色词的**焦点（focal）跨语言趋同**，但**边界与词项库存不同**——俄语 siniy/goluboy 把英语 blue 一分为二；汉语"青"横跨蓝/绿/黑。即使最"普遍"的颜色域，词级双射也只在焦点核心成立。
- **亲属词**（Qian 2007 UCREL；Xue 2023 NSM 研究；Wikipedia Chinese kinship）：汉语是描述型系统（父系/母系 × 长幼 × 性别全区分：伯/叔/舅/姑父/姨父），英语 uncle 一词覆盖之；英语 brother 不分长幼，汉语哥哥/弟弟二分。**亲属域是义项基数不对等的教科书案例**。
- **NSM**（Wierzbicka 1996；Goddard & Wierzbicka 2014；65 个语义原语）：主张存在跨语言普遍的原语层（"所有语言的交集"），文化特有概念用原语**释义（explication）**而非等值翻译。这给出可合并层的下界：**原语/经验不变量层可合并，词汇层默认不可**。
- **概念空间理论**（Gärdenfors 2000, 2014）：概念 = 质量维度空间中的（近似）凸区域。两语言概念可合并 ⇔ 区域重合。感知维度（颜色、形状）较普遍，但**切割是习得的、文化相关的**；社会/伦理维度（面子、孝）的维度本身即文化构造。

### 2.7 知识图谱同一性：owl:sameAs 的教训

- Halpin & Hayes（ISWC 2010，"When owl:sameAs isn't the Same"，被引 400+）：Linked Data 中 sameAs 被大量滥用于"相似"而非"同一"；同一性依赖语境与指称理论，错误 sameAs 会沿推理链传播污染。Halpin et al.（2015 redux）进一步提出需要语境化的同一性理论。
- 对迪文的启示：**共享 ID 是本体论承诺，不是工程便利**。迪文的"共享概念坐标"等价于 sameAs 断言，必须按同一性（而非相似度）的标准审查，且要可撤销。

### 2.8 调研小结表

| 系统/传统 | 实际合并的层 | 判据 | 典型失败模式 |
|---|---|---|---|
| LogMap/AML/OAEI | 不合并，只对齐（等价断言+修复） | 逻辑一致性+置信度 | 等价断言矛盾；复杂对应被强行 1:1 |
| BFO | 顶层范畴（~36 类） | 实在论指称同一 | 把领域词当范畴合并 |
| SUMO | 上层概念（WordNet 多对一投影） | 范畴归属 | 投影丢失词汇区分 |
| WordNet/BabelNet/OMW | 词汇化链接到 synset/ILI | 翻译投影+策展 | 英语中心偏差；投影错误；文化词空洞 |
| UMLS | 受控域同义原子→CUI | 人工策展同义 | 错误同义（8 万+不一致）；跨语言假朋友 |
| Interlingua MT/UNL | 试图全量中间表示 | 设计者直觉 | 系统性翻译分歧（Dorr 分类）导致不可规模化 |
| 语义地图/NSM/概念空间 | 概念空间中的重合区域/原语 | 类型学证据+原语释义 | 把语言特有切割当普遍结构 |
| owl:sameAs | 实体同一断言 | （常被滥用为相似度） | 同一≠相似；推理链污染 |

**归纳：所有可持续的系统都在"粗粒度、受控、可证明"的层合并（顶层范畴、原语、策展术语），并保留语言/来源特有义项；所有失败都来自把词汇级相似当作同一。** 这与公理⑤"大部分不能合并"的预期一致，且给出了可合并层的正面清单。

---

## 3. 数学框架：概念合并的形式化判据

### 3.1 形式化 setup

- 语言集 𝓛。对语言 L：词表 V_L；词 w ∈ V_L 带义项划分 S_L(w) = {s₁,…,s_k}，k = k_L(w) ≥ 1。
- 迪文坐标空间 **D = F × C**：F = S3a 语义场坐标，C = S3b 构式坐标。D 是语言中立的设计空间。
- **独立映射** Φ_L: ⋃_w S_L(w) → D，满足：(i) 只用 L 自身证据构造（公理⑤）；(ii) 同词不同义项映到不同坐标（单射性，迪文设计约束）。记词象 D_L(w) = Φ_L(S_L(w)) ⊆ D。
- **词级合并**：把 a ∈ V_A 与 b ∈ V_B 认同为单一共享概念节点 m，要求 D(m) = D_A(a) = D_B(b)，两语言词条指向 m。
- **义项级合并**：个别义项 s ∈ S_A(a)、t ∈ S_B(b) 共享一个坐标；词保持独立词条。

### 3.2 无损合并四判据与充要条件定理

- **M1（基数对等）** k_A(a) = k_B(b)。
- **M2（坐标双射）** 存在双射 β: S_A(a) → S_B(b)，使 ∀s: Φ_A(s) = Φ_B(β(s))。（注意：Φ_A、Φ_B 独立构造，坐标恒等是**完成后才可验证**的经验条件——与后置合并门禁一致。）
- **M3（无文化特有义）** 两侧每个义项的全部语义特征都可在 D 中表达；不存在由文化实践构成、在共享网格中无坐标的 emic 特征。
- **M4（构式兼容）** β 下 S3b 投影一致；语法角色与搭配选择限制不冲突。

**定理 1（充要条件）**：词级合并无损且可逆 ⇔ M1 ∧ M2 ∧ M3 ∧ M4。

*证明*：
- （⇐）取 D(m) 为公共象集；存储 β 与来源指针 (L, w, s)↦坐标。任一语言词条经 β⁻¹ 与 stored 定义精确重建原义项集 ⇒ 无损；删除 m、恢复指针即还原 ⇒ 可逆。
- （⇒）逆否，分四种失败：
  - ¬M1：不妨 k_A > k_B。共享划分至多 k_B 个胞腔，由**鸽笼原理**，A 侧两个不同义项 sᵢ≠sⱼ 必落入同一胞腔；m 无法区分二者，重建 S_A(a) 需要 m 之外的信息 ⇒ 有损。
  - ¬M2：任何双射下都有义项对坐标不等。m 若保留两套坐标，则 m 是概念束（bundle）= 链接而非合并；若只保留一套，另一语言语义被改写 ⇒ 有损。
  - ¬M3：文化构成特征 f 在 D 中无坐标，只能作为语言特有注记存在 ⇒ 共享节点单独不充分，残留语言绑定信息 ⇒ 非无损合并。
  - ¬M4：构式约束冲突使一语言的用法条件无法在共享 S3b 中表示 ⇒ 语法信息丢失。∎

**推论（义项级合并判据）**：义项对 (s, t) 可共享坐标 ⇔ Φ_A(s) = Φ_B(t) ∧ 无文化残留 ∧ S3b 兼容。**义项是自然合并单位**；词级合并 = 全部义项对同时通过（即 M1–M4），是罕见情形。§4 交叉验证中"水/water、红/red 词级全 PARTIAL 但核心义高度重合"正是此推论的实例。

### 3.3 等价类：为什么"恒等"可以、"阈值"不可以

**定义**：a ≡ b ⇔ M1–M4 成立。

**命题 2**：≡ 是等价关系。
*证明*：自反——恒等双射 β=id，坐标恒等显然；对称——β⁻¹ 见证 b ≡ a；传递——若 a≡b 经 β、b≡c 经 β′，则 β′∘β 见证 a≡c，因为 D 中坐标**相等**关系传递（Φ_A(s)=Φ_B(β(s))=Φ_C(β′(β(s)))）。∎
⇒ ≡-等价类配得上共享 ID；传递性**继承自坐标恒等**，无漂移。

**阈值相似关系不是等价关系**：定义 a ~_τ b ⇔ sim(D_A(a), D_B(b)) ≥ τ。自反、对称成立，**传递性不成立**。
*反例*：D=ℝ，sim(x,y)=1−|x−y|（截断到 [0,1]），x=0, y=0.35, z=0.7, τ=0.6：sim(x,y)=0.65≥τ，sim(y,z)=0.65≥τ，但 sim(x,z)=0.30<τ。单链接聚类取传递闭包会把 x、z 并入同类 ⇒ **义项混淆**（链式漂移）。全链接/平均链接缓解但不恢复等价类语义：**簇 ≠ 同一类**。项目已有 ρ≈0.6 义项聚类是评测分组工具，不能直接升级为跨语言合并判据。

### 3.4 统计不稳定性：±6pp 决策不确定带

项目权威精度：ρ≈0.6202（义项内句间 ICL），Deff≈4.709，n_eff≈233，**cluster CI≈±6.55pp**；朴素 ±3pp 误导；真 ±3pp 需 ~1058 独立义项（现 157）。

**命题 3（阈值合并的统计不可认证性）**：设合并门禁依赖估计量 ŝ（相似度/准确率），其抽样不确定度为 ε≈0.065（当前义项规模下）。则真值落在 (τ−ε, τ+ε) 的候选对，其合并/不合并判定在频率意义下不可靠（错误率可达 ~1/2）；τ=0.6 时不确定带宽 [0.535, 0.665]。
*论证*：CI 半宽 ±6.55pp 意味着估计量以 95% 覆盖真值 ±0.0655；带内候选的符号判定（ŝ≥τ?）随抽样翻转。要使带内判定可靠，需把 ε 压到远小于带内候选间距——即义项级 ±3pp 所需的 ~1058 义项量级，当前不可达。
**结论**：基于估计的合并门禁**欠功效**；应改用**结构验证**（M1–M4 是证明型判据：双射可构造、坐标可逐点核对、反例可枚举），不依赖 ±6pp 精度的统计证书。
*诚实说明*：ρ 本身是 gold 评测的义项内相关系数，不是跨语言相似度阈值；本节论证的是"任何建立在同一聚类数据上的经验证书都带 ±6pp 级不确定度"，以及阈值型判据的一般不稳定性。

### 3.5 信息论：合并损失下界与 MDL 增益条件

**定理 4（鸽笼-熵损失下界）**：设词 a 有 k_A 个义项，词 b 有 k_B 个义项，k_A > k_B。任何把 a 的义项压入 ≤k_B 个共享胞腔的映射 f，在 a 侧义项均匀先验下，每词例期望信息损失
  **H(S | f(S)) ≥ log₂(k_A / k_B) > 0**。
*证明*：H(S)=log₂ k_A；I(S; f(S)) ≤ H(f(S)) ≤ log₂ k_B；故 H(S|f(S)) = H(S) − I(S;f(S)) ≥ log₂ k_A − log₂ k_B。非均匀先验下界为 H(S) − log₂ k_B。∎
*实例*：哥哥（核心义 k=1）vs brother（k≥2：兄/弟、会友）——压成单坐标在英语侧每词例损失 ≥1 bit（长幼区分）；青（颜色义 ≥3：蓝/绿/黑）vs blue（颜色义 1）——损失 ≥log₂3≈1.58 bit。

**MDL（最小描述长度，Rissanen/Grünwald）**：总描述长度 L = L(模型) + L(数据|模型)。
- M1–M4 成立：L(模型) 下降（一个节点/ID 替代两个；β 由坐标恒等导出，无需额外表），L(数据|模型) 不变 ⇒ **净压缩增益**，合并被 MDL 偏好。
- ¬M1 ∨ ¬M2：要保持无损必须附带每语言残留义项表 ⇒ L(模型_merged) ≥ L(模型_unmerged) + L(表)，**无增益**；若强行有损合并，L(数据|模型) 每词例付出 H(残留) ≥ log₂(k_A/k_B) bit。
- **结论**：MDL 只偏好（近似）无损合并；"压缩概念数"本身不是合并许可证——这与规范"不为压缩概念数强行合并"完全一致，且给出了定量理由。

### 3.6 "大部分不可合并"的数学依据

三重独立过滤，每重都有独立动机与证据：

**过滤 1（M1，义项基数）**：可合并要求 k_A = k_B。设两侧义项数分布 p_A、p_B，则 P(M1) = Σ_k p_A(k)p_B(k)。义项数是语言特有、重尾的（WordNet 每 lemma 平均义项数低（~1–2 量级），但高频词高度多义；汉语"打"20+ 义）。即使两侧分布相同，碰撞概率也小：例——均值 2 的几何分布 p(k)=2⁻ᵏ，Σp(k)² = Σ4⁻ᵏ = 1/3。真实分布不同 ⇒ 更低。单义词平凡通过 M1，但多义核心词占词汇使用频率的大头。

**过滤 2（M2，语义场划分差异）**：把语义场建模为共享经验空间 E 的划分。词级合并要求该词的胞腔同时出现在两侧划分中：C ∈ P_A ∩ P_B。
*计数论证（均匀先验示意上界）*：设 |E|=n=10 个原子经验单元，A 侧某胞腔 C 大小 m=3。B 侧划分也恰以 C 为胞腔的概率 = B₇/B₁₀ = 877/115975 ≈ **0.76%**（B_n 为 Bell 数）。真实先验向类型学"自然切割"集中（Berlin–Kay 焦点、亲属维度），会提高**少数普遍核心胞腔**的重合率，但：(i) 边界位置跨语言不同（Kay & Maffi 1999：焦点趋同、边界分歧）；(ii) 系统性分裂普遍存在（俄语 blue 二分、汉语亲属全区分、汉语"青"跨色域）。可重合核心量级 ~10²（Swadesh 式核心 + 自然 kind + 焦点颜色 + 核心亲属 + 数学/物理原语），相对全词汇 ~10⁴–10⁵ 只占小部分。

**过滤 3（M3，文化特有义）**：emic 概念（面子、孝、关系、江湖、缘分、气；saudade、hygge、ubuntu…）的语义特征由文化实践构成，另一语言独立映射中**不存在**恒等坐标 ⇒ 严格失败。任何非零文化词汇测度都贡献严格不可合并部分。

**合取**：可合并比例 ≤ P(M1)·P(M2|M1)·P(M3|M1∧M2) ≪ 1（对一般词汇）。三个过滤各自独立成立，合取给出"大部分不可合并"的**结构性证明**（计数 + 熵 + 类型学证据），与公理⑤的预期一致——它是定理式预期，不是政策偏好。
*诚实限定*：这是半定量结构论证，不是精确普适常数；**受控科技/医学术语域可合并性显著更高**（UMLS/SUMO 的成功域），"大部分不可"针对完整自然语词汇，不针对每个子域。

### 3.7 合并单位与"消除自然语分区"的重新解释

迪文坐标本来就是**义项级**（S3a×S3b 逐义项）。因此：
- **自然合并单位 = 义项**。词是义项束；词级"概念合并"= 全束双射（罕见）。
- 路线第 4 项"合并概念、消除自然语分区"的可行解释：**在坐标层为可证明重合的义项建立共享核心，其余以类型化链接互联**；自然语分区在词汇侧保留（公理⑤要求），在机器坐标侧对可合并核心消除。这不是删除语言特有义项，而是让机器互操作不依赖自然语分区。
- 路线第 5–10 项（机器扩展概念）才是真正的扩张空间：机器新概念本就不属于任何自然语分区，天然语言中立，是共享坐标层的自然居民。

---

## 4. 多模型交叉验证（云端，4 家族 × 8 概念对）

### 4.1 方法

- **模型/标签**：deepseek-v4-pro（1-D）、glm-5.3（2-D）、kimi-k3.1-pro（2-D）、gpt-6-sol（gpt）。四个不同家族。**未用 cc 标签 key，未用 ultraspeed**。密钥由 `tmp/xval-lib.sh` 从 12-D.txt 读入内存变量，全程未打印/未写入文件/未提交；本报告与所有 tmp 产物均不含密钥。
- **接口**：`https://8888ok.cc/v1/chat/completions`（OpenAI 兼容），curl 调用。
- **提示词**：四模型完全相同（`tmp/xval-payload.json`）。给出与 M1–M4 对应的严格判据 (a) 义项双射 (b) 语义条件/范围/反例边界相同 (c) 无文化特有义 (d) 语法角色与搭配兼容；要求考虑**两侧全部常用义项**；系统提示警告"可翻译≠概念同一、共享译词≠可合并"。输出严格 JSON：verdict ∈ {MERGEABLE, PARTIAL, NOT_MERGEABLE} + sense_bijection + culture_specific + ≤60 字理由。
- **参数**：stream=true（SSE），max_tokens 首轮 12000、重试 24000；temperature 省略（默认）。
- **工程记录（诚实）**：(1) Git Bash 下非 ASCII payload 经 argv 传给原生 curl.exe 被代码页转码损坏 → 服务端 400 "must be valid UTF-8"；改为 node 生成 payload 文件 + `--data-binary @file` 修复。(2) 非流式长思考请求触发网关 502（超时）；改 SSE 流式修复。(3) ds-pro 首轮在 curl 420s 处被截断（思考未完成）；glm-5.3 首轮撞 12k token 上限（finish=length，43k 字符思考无最终 JSON）——两者**作废重跑**（24k tokens + 560s），终均 finish=stop、JSON 有效。最终用量：ds-pro 11166 completion（含 10542 reasoning）；glm-5.3 13065；kimi 1010；gpt-6-sol 2212（含 1769 reasoning）。
- **原始产物**：`tmp/xval-results/{tag}.sse`（原始流）、`{tag}.parsed.json`、`agreement.json`、`binary-stats.json`；解析器 `tmp/xval-parse.mjs`。

### 4.2 判定矩阵（原始结果）

| 对 | 概念对 | ds-v4-pro | glm-5.3 | kimi-k3.1-pro | gpt-6-sol | 汇总 |
|---|---|---|---|---|---|---|
| P1 | 面子 vs face/prestige | PARTIAL | PARTIAL | PARTIAL | PARTIAL | 4/4 PARTIAL |
| P2 | 关系 vs relationship | PARTIAL | PARTIAL | PARTIAL | PARTIAL | 4/4 PARTIAL |
| P3 | 孝 vs filial piety | PARTIAL | PARTIAL | PARTIAL | PARTIAL | 4/4 PARTIAL |
| P4 | 青 vs blue | NOT_MERGEABLE | NOT_MERGEABLE | PARTIAL | PARTIAL | **2:2 平票**（NOT vs PARTIAL；无人判 MERGEABLE） |
| P5 | 红 vs red | PARTIAL | PARTIAL | PARTIAL | PARTIAL | 4/4 PARTIAL |
| P6 | 哥哥 vs brother | PARTIAL | PARTIAL | PARTIAL | PARTIAL | 4/4 PARTIAL |
| P7 | 水 vs water | PARTIAL | PARTIAL | PARTIAL | PARTIAL | 4/4 PARTIAL |
| P8 | 计算机/电脑 vs computer | MERGEABLE | MERGEABLE | PARTIAL | MERGEABLE | 3/4 MERGEABLE |

**各模型理由（原文摘录，完整见 parsed.json）**：

- P1 面子：ds「面子主要表社会声誉/情面，也有表面义；face 另有面部/正面/动词等义，prestige 义域更窄」；glm「情面义带汉文化专属性；face 面孔、钟面等义不对应」；kimi「情面、社会评价义仅与 face 部分重合」；gpt「face 还有身体、表面等义项，prestige 也不等同」。四模型均标 culture_specific=true、bijection=false。
- P2 关系：ds「兼指事物关联、人际交往及利益人脉，并能表'关系到'；relationship 无利益人脉义」；glm「含门路后台、没关系等义，relationship 独有恋人义」；kimi「人情网络和私人请托渠道不被 relationship 涵盖」；gpt「关系还含文化特有的关系网义」。
- P3 孝：ds「有孝心、守孝/丧服及形容词动词用法；英文仅指孝道名词，无丧服义，语法不兼容」；glm「含守孝、丧服等礼俗义，filial piety 几仅用于儒家语境，非双射」；kimi「含儒家伦理、丧服及守孝等义」；gpt「对父母及祖先的伦理义务和礼制实践，范围与文化内涵不完全相同」。
- P4 青：ds「兼指蓝/绿/黑并引申'年轻'，blue 有忧郁/情色等义；色域边界与引申系统不同」→NOT；glm「横跨绿、蓝、黑并含年轻义，色彩范畴与 blue 核心不合，无稳定对应」→NOT；kimi/gpt「仅部分颜色重合，边界不一致」→PARTIAL。**分歧是程度（无稳定对应 vs 部分重叠），不是可合并性**。
- P5 红：ds「核心色义相同，但红有喜庆/走红/红利/眼红，red 有赤字/愤怒/红灯区，文化引申不对应」；glm「走红、红包等中式义与 in the red 等英式义互缺」；kimi「基本颜色义对应，但引申义边界不同」；gpt「象征义项不同」。
- P6 哥哥：ds「特指兄长或对年长男性称呼；brother 不分长幼，兼指教友/同仁/同胞」；glm「限于兄，brother 兼指弟并有教友、泛称义，称谓粒度与义项不对称」；kimi/gpt 同向。
- P7 水：ds「核心为 H2O/液体，但水有水分/水货/水军，water 有复数水域/羊水/浇水，仅部分重叠」；glm「water 有浇灌动词义，水有水货、太水等义，双侧均有剩余义项」；kimi「水有五行、汁液等义」；gpt「水含五行等文化义，双方液体及引申义项不完全对应」。
- P8 计算机：ds「均指电子计算机，常用义项单义对应，名词搭配一致，无文化特有义项」→MERGEABLE；glm「现代科技术语同指电子计算机，语义条件与搭配行为一致」→MERGEABLE；gpt「现代常用义均指电子设备，语法角色和搭配基本一致」→MERGEABLE；**kimi 异议**「电子计算设备义对应，但'计算机'还可指计算器，computer 另有计算者的历史义项，非双射」→PARTIAL。

### 4.3 一致性统计

**三分类（MERGEABLE/PARTIAL/NOT）**：
- 两两一致率：ds–glm **8/8=100%**；ds–gpt 7/8=87.5%；glm–gpt 7/8；kimi–gpt 7/8；ds–kimi 6/8=75%；glm–kimi 6/8。**平均 41/48=85.4%**。
- **Fleiss κ = 0.470**（n=4 评审，N=8 项，k=3 类；P̄=0.854，Pₑ=0.725）。中等一致。
- **κ 悖论警示**：类别高度偏斜（PARTIAL 占 84.4%，MERGEABLE 9.4%，NOT 6.3%）使 Pₑ 虚高、κ 被压低；此样本下原始一致率比 κ 更有信息量。N=8 太小，统计量仅作描述，不作推断。

**二分类折叠（MERGEABLE vs 非 MERGEABLE）——与决策直接相关的口径**：
- P1–P7：**4/4 一致判"不可词级合并"**；P8：3/4 判可合并。
- 两两一致率 **45/48=93.75%**；**Fleiss κ = 0.632**（substantial；P̄=0.9375，Pₑ=0.8301）。

**culture_specific 标记分歧**：glm 在 P4/P6/P7 标 false（其余模型 true），但判定不变 → **不可合并性可以纯结构性（M1/M2：基数/边界不对等），无需文化负载（M3）**。M3 是拒绝的充分条件之一，不是必要条件。这与 §3.6 三重过滤相互独立的设计一致。

**P8 异议的裁决**：kimi 的理由之一（"计算机还可指计算器"）事实存疑（现代汉语标准词为"计算器"），但其背后论点有效——英语 computer 有"计算者（人）"历史义项，**全义项库存口径下双射确实破裂**。ds/glm/gpt 按"现代常用义"口径判 MERGEABLE。按本决定（§5）：**义项级**——现代电子设备义项对四模型全部承认对应且无文化义 → 可共享坐标；**词级**——全库存双射不成立 → 词条保持独立。异议被"合并单位=义项 + 显式声明义项域"化解，不需要否决任何模型。

### 4.4 解读

1. **7/8 对（含文化词、颜色、亲属、自然 kind）词级全 PARTIAL/NOT**：即使"红/red、水/water"这类最"普遍"的对，也因引申义不对称而词级不可合并 → 强支持 §3.7"义项是合并单位、词级合并罕见"。
2. **唯一词级 MERGEABLE 多数（P8）是标准化现代科技人工物**——正是调研预测的可合并域（UMLS/SUMO 式受控术语）。
3. 模型判定与数学判据高度吻合：所有拒绝理由都可归入 M1（剩余义项：哥哥/brother、水/water）、M2（边界/色域：青/blue）、M3（文化义：面子/孝/关系）、M4（语法：孝形/动 vs 名词）。
4. **框架效应警示**：严格全库存指令 + "可翻译≠同一"警告会偏向 PARTIAL。下面用中性提示词做Spot-check 量化。

### 4.5 中性框架 Spot-check（P5/P8，kimi + gpt）

**目的**：量化严格提示词（全库存双射 + "可翻译≠同一"警告）是否把判定推向 PARTIAL。
**方法**：仅 P5（红/red）、P8（计算机/computer）两对；中性提示词——去掉 (a)–(d) 判据与反等价警告，只问"能否合并为同一个跨语言共享概念（词义整体等同），考虑全部常用义项"；模型 kimi-k3.1-pro、gpt-6-sol；stream，max_tokens 3000。模板 `tmp/xval-neutral.json`，原始流 `tmp/xval-results/*.neutral.sse`。

**结果**：
- **kimi-k3.1-pro（有效，finish=stop）**：P5 = **PARTIAL**（与严格框架相同；理由「颜色及革命等义项重合，但'走红、红利'与'亏损、红发'等引申义不对应」）；P8 = **MERGEABLE**（严格框架下为 PARTIAL，**翻转**；理由「现代常用义均指执行计算和处理数据的电子设备」）。
- **gpt-6-sol（不可用）**：两次尝试均上游停滞——SSE 只收到 keep-alive 注释行、无数据块，第一次 300s 截断、第二次 curl 超时（exit 28）。**记为缺失，不填补、不插补**；主矩阵中 gpt 的严格框架结果不受影响（两次完整运行均有效）。

**解读**：
1. P5 的 PARTIAL 在去掉严格启动后仍稳定 → 红/red 引申义不对称的判定**不是提示词伪影**。
2. P8 的唯一异议（kimi 严格 PARTIAL）在中性框架下消失 → 该异议由**全库存口径**驱动（computer 的历史"计算者"义），而非稳定的语义分歧。这与 §4.3 的裁决一致：义项级核心可合并；词级结论取决于显式声明的义项域。所谓"框架效应"在此实质是**义项域敏感性**——决定（§5）以"合并单位=义项 + 显式义项域声明"处理，而非靠提示词措辞。
3. 诚实限定：可用样本仅 1 模型 × 2 对，这是定性敏感性探针，不是统计级框架校正；主矩阵仍以严格框架为准（保守口径，与规范"证明可合并才合并"的举证责任一致）。

---

## 5. 决定：概念合并尺度（主人授权范围内自行决定）

### 5.1 总尺度（一句话）

**默认不合并；合并是全部语言独立映射完成后的后置派生层；合并单位是义项而非词；只有可证明坐标恒等、无文化残留、构式兼容的义项对才共享坐标；词级整体合并额外要求全义项双射，属罕见特例；部分重叠一律类型化链接、不共享 ID；不设合并率目标；全程可逆、保留各语言来源。**

### 5.2 三层政策

**T0 禁止合并（硬红线）**：
1. 文化构成（emic）概念及其义项：面子、孝（含守孝/丧服礼俗义）、关系（人脉/门路义）、江湖、缘分、气……以及任何语言的对应物（saudade、hygge、ubuntu…）。**存在译词（filial piety 是仿译）不构成例外**。
2. 不对称多义的词对：任一侧有剩余义项（哥哥/brother、青/blue、水/water、红/red 在词级）。
3. 跨语言假朋友（angina/ангина、gift/Gift 型）。
4. 习语、谚语、制度典故、语域绑定且 S3b 不同的义项。
5. 未通过 M1–M4 或证据不足者：结论恒为"不合并/待审"，**不是默认合并**。

**T1 可合并（义项级共享坐标，严格门禁）**——正面清单（调研+数学+交叉验证共同支持）：
1. 自然 kind 核心义（水/H2O 义、太阳/天体义）——仅义项级。
2. 标准化人工物/科技术语（计算机/computer 现代设备义）——交叉验证唯一词级多数可合并对即此类。
3. 焦点基本颜色**指示核心**（红/red 焦点色义）——仅义项级；焦点趋同但边界分歧（Kay–Maffi），坐标恒等必须逐点验证，不得凭"都是基本颜色词"推定。
4. 特征束完全相同的核心亲属角色（父亲/father=[男性亲代]、母亲/mother=[女性亲代]）——**不含**哥哥/brother、uncle/舅。
5. 数学/逻辑/物理原语与单位（米/meter、力/force 核心义）——可合并性最高的域（UMLS/SUMO 成功域）。
6. 若项目采纳原语层：NSM 式经验原语（65 原语级）——普遍核心。
- 门禁：义项对须满足 M2（独立映射下坐标恒等）+ M3（无文化残留）+ M4（S3b 兼容）；词级另加 M1（全双射）。再加 §5.3 流程门禁。

**T2 链接不合并（大多数对的归宿）**：
- 独立词条之间建立**类型化跨语言对齐链接**：equivalent-sense（指向 T1 共享坐标）、broader/narrower（uncle ⊃ 舅舅）、overlaps（青 ↔ blue/green）、culture-note（emic 注记）。**不共享 ID**。
- 这是复杂对应层（Thiéblin 2020）与语义地图现实（Haspelmath 2003）；链接是一等公民，不是安慰奖——它承担机器互操作负载，同时避免 owl:sameAs 式的本体论过度承诺（Halpin–Hayes 教训）。

### 5.3 合并流程（后置、主线串行、可逆）

1. **前置**：所有语言独立映射 Φ_L 完成且可追溯（公理⑤）。当前仅中文在做 → **本决定是尺度政策，不立即执行任何跨语言合并**。
2. **候选生成**：精确坐标恒等 Φ_A(s)=Φ_B(t)（结构型，不用阈值相似度——避开 §3.3 非传递性与 §3.4 ±6pp 不确定带）。**禁止**从翻译表、共享英文标签、旧 ID 生成候选。
3. **证据核验**：双方源语言定义、完整语义条件、适用范围、语法角色、搭配、反例；枚举剩余义项（词级 M1 检查）；文化残留审计（M3）。
4. **多模型交叉核查**：≥3 个不同家族、同一严格提示词；MERGEABLE 须**全票**；任何异议 → 待审（不得多数决强行通过）。异议若源于义项域口径（如 P8），以显式义项域声明化解后重审。模型投票只是过滤器，不是证书（规范§四：不能只凭模型投票）。
5. **MDL 检查**：描述长度不得增加；共享节点内禁止携带每语言残留义项表。
6. **主线串行写入**：共享坐标节点 + 类型化链接 + 来源指针 (L, w, s, 定义, 证据)。**永不删除语言特有词条**；合并是加法式、可逆的（unmerge 即还原）。
7. **无合并率目标、无压缩配额**；审计日志 + 定期一致性复查（LogMap 式修复：发现矛盾即撤销共享 ID、降级为 T2 链接）。

### 5.4 与公理⑤的协调

- 共享节点是**派生**的：坐标必须等于两侧独立映射的象，且只在全部 Φ_L 完成后创建；任何语言不参考他语；无枢轴。共享层是 overlay，不是地基。
- "大部分不可合并"由 §3.6 结构性论证支撑，是定理式预期而非政策偏好；不设合并率目标。
- 旧共享 ID / lemma_en / 英文 gold / 混合匹配器仍属**待审旧实现**（规范§五）；本决定不追溯合法化它们；迁移逐项审查、保留备份。
- 简繁：字形对应 ≠ 义项同一（规范§二），同一门禁适用。

### 5.5 与长期路线的衔接

- 路线第 4 项"合并概念、消除自然语分区"落地为：**机器坐标层的共享核心（T1）+ 类型化链接网（T2）**；自然语分区在词汇侧保留（公理⑤要求）。"消除"= 机器互操作不再经由自然语分区中转，**不是删除语言多样性**。
- 路线第 5–10 项（机器扩展概念）天然语言中立，是共享坐标层的自然居民与主要增长空间——避开自然语词汇的低可合并性。
- 诚实预期：T1 核心量级 ~10²–10³ 义项坐标（Swadesh 式核心 + 科技核心），对照自然语 ~10⁴–10⁵ 义项；其余由链接网承担。

---

## 6. 不确定性与风险（诚实清单）

1. **交叉验证样本小**：8 对、4 模型、每框架单次运行；κ 的置信区间宽，统计量仅描述性。模型共识是过滤器不是证明；任何具体对的合并仍须 §5.3 证据核验。
2. **框架效应**：严格提示偏向 PARTIAL；中性 spot-check（§4.5，kimi 有效、gpt 上游停滞缺失）显示 P5 判定框架稳健、P8 异议随全库存口径消失——实质是义项域敏感性而非措辞伪影。所有模型共享翻译语料训练偏差，可能高估译词等价性或（在本提示下）高估不可合并性。emic 判定最终须源语言证据/母语评审。
3. **M2 的前提风险**：坐标恒等预设 S3a×S3b 网格跨语言稳定且足够细。网格在中文单语阶段设计，可能内嵌文化切割；其他语言恢复时须先做**网格审计**与逐胞腔单射性复查，防止"两个不同义项落同一格"造成的假恒等。
4. **"大部分不可合并"是结构/半定量证明**：均匀先验计数（B₇/B₁₀≈0.76%）是示意上界而非经验测量；结论域依赖（科技核心高度可合并）。不声称精确普适常数。
5. **ρ 的用途限定**：ρ≈0.6202 是 gold 评测的义项内 ICL，不是跨语言相似度阈值；§3.4 用它界定经验证书的精度上限，不把它当合并阈值。
6. **P8 kimi 理由含存疑事实**（计算机→计算器），已如实记录；异议按义项域口径化解，而非否决模型。
7. **工程不确定性**：代理网关超时/token 上限迫使流式+重试；首轮 glm/ds 输出截断作废重跑（未静默修补）。原始 SSE 全部保留可复核。
8. **本决定只定尺度、不执行合并**；未改 src/data/docs/packages；当前中文阶段不受影响。

---

## 7. 引证

**本体对齐/匹配**
- Jiménez-Ruiz & Cuenca Grau, *LogMap: Logic-Based and Scalable Ontology Matching*, ISWC 2011. https://link.springer.com/chapter/10.1007/978-3-642-25073-6_18 ；代码 https://github.com/ernestojimenezruiz/logmap-matcher
- Faria et al., *The AgreementMakerLight Ontology Matching System*, OTM 2013. https://link.springer.com/chapter/10.1007/978-3-642-41030-7_38 ；AML 回顾（SWJ 2025）https://journals.sagepub.com/doi/full/10.3233/SW-233304
- OAEI 2024 结果：https://inria.hal.science/hal-04892635/document ；OAEI 2025：https://madoc.bib.uni-mannheim.de/72339/1/om2025-oaei-paper0.pdf ；OAEI 2026 interactive（"质量仅轻微提升"）：https://oaei.ontologymatching.org/2026/results/interactive/index.html
- Thiéblin et al., *Survey on complex ontology matching*, SWJ 2020. https://www.semantic-web-journal.net/system/files/swj2045.pdf

**上层本体**
- Otte et al., *BFO: Basic Formal Ontology*, Applied Ontology 17(1), 2021. https://dl.acm.org/doi/10.3233/AO-220262 ；https://github.com/bfo-ontology/bfo
- Niles & Pease, *Mapping WordNet to the Suggested Upper Merged Ontology*. https://ontologyportal.org/professional/Niles-IKE.pdf ；SUMO 概览 https://en.wikipedia.org/wiki/Suggested_Upper_Merged_Ontology

**跨语言词汇语义网**
- Navigli & Ponzetto, *BabelNet: Building a Very Large Multilingual Semantic Network*（2012）；*Ten Years of BabelNet: A Survey*, IJCAI 2021. https://ijcai.org/proceedings/2021/0620.pdf ；覆盖 500 语言 https://babelnet.org/news
- Apidianaki, *Applying Cross-Lingual WSD to Wordnet Development*, LREC 2012. https://aclanthology.org/L12-1258.pdf

**UMLS**
- Erdogan et al., *Exploiting UMLS Semantics for Checking Semantic Consistency*, 2010（81,512 概念不一致、错误同义实例）. https://pmc.ncbi.nlm.nih.gov/articles/PMC4303374/
- Galperin et al., *Cross-Lingual UMLS Named Entity Linking*, Findings of ACL 2022. https://aclanthology.org/2022.findings-acl.266.pdf
- *Concepts and Synonymy in the UMLS Metathesaurus*. https://scispace.com/pdf/concepts-and-synonymy-in-the-umls-metathesaurus-3dlyta4zah.pdf

**Interlingua MT / 翻译分歧**
- Sérasset & Boitet, *On UNL as the future "html of the linguistic content"*, COLING 2000. https://aclanthology.org/C00-2111.pdf
- *Interlingua-based Machine Translation Systems: UNL versus Other Interlinguas*. https://journals.ekb.eg/article_59863.html
- Dorr, *Machine Translation Divergences: A Formal Description and Proposed Solution*, 1994. https://dl.acm.org/doi/10.5555/203987.203993
- Carpuat et al., *Detecting Cross-Lingual Semantic Divergence for Neural Machine Translation*, 2017. https://aclanthology.org/W17-3209.pdf

**词汇类型学 / 语义地图 / 原语 / 概念空间**
- Haspelmath, *The Geometry of Grammatical Meaning: Semantic Maps*, 2003. https://www.flf.vu.lt/dokumentai/Haspelmath_Geometry.pdf
- François, *Semantic maps and the typology of colexification*, 2008. https://shs.hal.science/halshs-00526845/document
- Georgakopoulos & Polis, *The semantic map model: State of the art*, 2018. https://orbi.uliege.be/bitstream/2268/218917/1/Georgakopoulos%26Polis_2018_SemanticMaps_Compass.pdf
- Berlin & Kay, *Basic Color Terms: Their Universality and Evolution*, 1969. https://en.wikipedia.org/wiki/Basic_Color_Terms ；俄语 siniy/goluboy：https://www.researchgate.net/publication/238337410_The_basic_color_terms_of_Russian ；Conway et al. 2019（颜色命名效率）https://pmc.ncbi.nlm.nih.gov/articles/PMC6939132/
- Qian, *Chinese Kinship Semantic Structure and Annotation Scheme*, UCREL 2007. http://ucrel.lancs.ac.uk/publications/CL2007/paper/63_Paper.pdf ；Xue, *Uncle-type Kinship Terms in Sinitic Languages: An NSM-based study*, 2023. https://openresearch-repository.anu.edu.au/items/8a0813ed-4f3b-4fa7-b60e-c7a1843a2937 ；https://en.wikipedia.org/wiki/Chinese_kinship
- Wierzbicka, *Natural Semantic Metalanguage*（65 原语）. https://onlinelibrary.wiley.com/doi/abs/10.1002/9781118611463.wbielsi150 ；https://en.wikipedia.org/wiki/Natural_semantic_metalanguage ；NSM+LLM：https://arxiv.org/html/2505.11764v2
- Gärdenfors, *Conceptual Spaces: The Geometry of Thought*, 2000；*The Geometry of Meaning*, 2014. https://en.wikipedia.org/wiki/Conceptual_space ；https://www.researchgate.net/publication/332087180_The_Geometry_of_Meaning_Semantics_Based_on_Conceptual_Spaces

**知识图谱同一性**
- Halpin & Hayes, *When owl:sameAs isn't the Same*, ISWC 2010. https://link.springer.com/chapter/10.1007/978-3-642-17746-0_20 ；redux（2015）https://www.research.ed.ac.uk/en/publications/when-owlsameas-isnt-the-same-redux-towards-a-theory-of-identity-c

**信息论 / MDL**
- Grünwald, *A Tutorial Introduction to the Minimum Description Length Principle*. https://homepages.cwi.nl/~paulv/course-kc/mdlintro.pdf

**文化特有概念（面子/关系/孝）**
- Yang et al., *'Face' and the Embodiment of Stigma in China*, 2008（lian/mianzi 与 guanxi 网络）. https://pmc.ncbi.nlm.nih.gov/articles/PMC2911783/
- Zhu, *Face concerns as identity-based social evaluation: a cultural perspective*, Frontiers in Psychology 2026. https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2026.1844552/full
- Wang, *Guanxi, Renqing, and Mianzi in Chinese social relations*（AAU 硕士论文）. https://projekter.aau.dk/projekter/files/76990262/Master_degree_thesis_of_Culture_Communication_and_Globalization_from_Minglei_Wang.pdf

**项目内部**
- docs/LANGUAGE-INDEPENDENT-MAPPING.md（公理⑤与后置合并门禁）
- docs/PROJECT-HANDOVER.md §14.7-2 / round129（ρ≈0.6202、Deff≈4.709、cluster CI±6.55pp、157 义项、~1058 义项需求）
- docs/DIWEN-ZH-USABILITY-PROOF.md（义项聚类与 cluster bootstrap）
- docs/IMPROVEMENT-ROADMAP.md round149（路线 10 项）、round144（跨家族集成经验）

---

## 附录 A：交叉验证提示词（用户消息原文）

> 背景：迪文(Diwen)是概念坐标系统（语义场×构式）。规则：每种语言以自身语义为锚独立映射；跨语言概念合并的严格判据：(a) 两侧义项集合存在一一对应（双射），任一侧无剩余义项；(b) 每对对应义项的语义条件、适用范围、反例边界相同；(c) 无文化特有义项(culture-specific senses)；(d) 语法角色与搭配行为兼容。仅部分义项重叠只能建立对齐链接，不能合并为共享概念。
>
> 请对以下8对跨语言概念逐一判断，必须考虑两侧全部常用义项（不只核心义）：
> P1: 中文「面子」(miànzi) vs 英文 face / prestige
> P2: 中文「关系」(guānxi) vs 英文 relationship（借词guanxi不算英文原生义项）
> P3: 中文「孝」(xiào) vs 英文 filial piety
> P4: 中文「青」(qīng) vs 英文 blue
> P5: 中文「红」(hóng) vs 英文 red
> P6: 中文「哥哥」(gēge) vs 英文 brother
> P7: 中文「水」(shuǐ) vs 英文 water
> P8: 中文「计算机/电脑」 vs 英文 computer
>
> 对每对输出 verdict ∈ {MERGEABLE, PARTIAL, NOT_MERGEABLE}：MERGEABLE=满足(a)-(d)全部；PARTIAL=仅部分义项重叠或语义条件不完全一致；NOT_MERGEABLE=核心语义不同或无稳定对应。同时给出 sense_bijection(布尔)、culture_specific(布尔，任一侧存在文化特有义项即为true)、reason(不超过60字的中文理由)。只输出一个JSON数组，含8个元素。

系统提示：「你是跨语言语义学与本体对齐的严格评审。你只依据语言学事实独立判断，不迎合提问者预期。牢记：可翻译不等于概念同一；共享译词不等于可合并；词的核心义相似也不等于全部义项一一对应。」

## 附录 B：产物文件清单（均在 gitignore 的 tmp/ 内）

- `tmp/research-concept-merge.md`（本报告）
- `tmp/xval-lib.sh` / `xval-run.sh` / `xval-retry.sh` / `xval-neutral-run.sh`（调用脚本，不含密钥）
- `tmp/xval-payload.json` / `xval-payload-stream.json` / `xval-payload-stream24.json` / `xval-neutral.json`（提示词模板）
- `tmp/xval-parse.mjs`（SSE 解析+一致性统计）
- `tmp/xval-results/*.sse`（四模型原始流 + 中性 spot-check）、`*.parsed.json`、`agreement.json`、`binary-stats.json`