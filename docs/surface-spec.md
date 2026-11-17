# 提案：mapText 输出增加 `surface`（span 原文文本）字段

- 状态：**Spec only**（仅设计，不含实现；未改动任何代码/数据/roots/git）
- 触发：第 94 轮 —— `mapText(...).spans[i]` 仅有 `{ start, end, lemma, root }`，缺 span 自身的文本，导致"逐字义项归属"无法从输出自证；P1 抽样中约 **80% 不可判定**，逐字误绑率指标因此不可用。
- 提案产出物：本文件。实现点已定位但**未修改**。

---

## 0. 现状定位（只读勘察结果，供实现者对照）

生产路径：`src/index.js` → `mapText` → `matchRoots` → `matchSpans`（三重调用，同一 span 对象链路）。

| 位置 | 内容 | 说明 |
|---|---|---|
| `src/mapping/index.js:131` | `export function matchSpans(text, lex, aliases, opts)` | 唯一 span 构造点 |
| `src/mapping/index.js:149` | `spans.push({ start: i, end: i + hit.lemma.length, lemma: hit.lemma, root: hit.root })` | **唯一插入点**；改一行即可同时覆盖 `matchSpans` / `matchRoots` / `mapText` 三个出口 |
| `src/mapping/index.js:162` | `spans.filter((sp) => alignToTokens(sp, bounds))` | 分词对齐过滤，保留对象引用 → 新增字段天然透传，无需改动 |
| `src/mapping/index.js:181` | `return { roots, coverage, contentChars, matchedChars, spans }` | `matchRoots` 出口 |
| `src/mapping/index.js:211` | `return { status, roots, words, coverage, spans }` | `mapText` 出口（本次目标的出口） |

**关键发现（支持本提案的最强论据）**：仓库内另一条匹配路径 `matchSurfaces`（`src/lexicon/surfaces.js`）产出的 span **已经带 `surface` 字段**，形如 `{ start, end, surface, id }`，且被 `tests/de-case-sensitive.mjs:22`、`tests/zh-natural-entry-fixes.mjs:10-11`、`tests/semitic-*.mjs` 直接断言。

即：**`surface` 这个字段名在仓库内已是既成事实**，`src/mapping/index.js` 是唯一缺口的实现。本提案属于"对齐既有命名"，不是发明新字段。

---

## 1. 字段定义

### 1.1 形态

```ts
spans[i].surface: string
```

### 1.2 取值语义（规范性）

对任意 `span ∈ mapText(text).spans`：

> **S1（自洽性 / 可逆性）** `span.surface === text.slice(span.start, span.end)` —— 必须逐 UTF-16 code unit 相等，视为硬不变量。
>
> **S2（区间覆盖）** `0 ≤ span.start < span.end ≤ text.length`。
>
> **S3（长度）** `span.surface.length === span.end - span.start`（由 S1 直接推出，但作为独立可断言条件写进测试）。
>
> **S4（原文保真）** `surface` 是**原文原样切片**：
> - **不**做大小写折叠（`"Apple"` 命中 `apple` 时 `surface === "Apple"`，`lemma === "apple"`）；
> - **不**做 NFC/NFKC 归一化（`e` + U+0301 与 `é` 视为不同 surface）；
> - **不**做全半角转换、简繁转换、变体字折叠；
> - **不** trim、**不**折叠空白、**不**替换连续空格；
> - **不**做 HTML/JSON 转义（转义是序列化层的事）。
>
> **S5（与 lemma 解耦）** `lemma` 是**匹配键**（词表 lemma，或别名 surface），`surface` 是**原文片段**。两者可以不同，且这种不同是正常且有信息的：
> - 别名命中：`lemma = "示例_n"`（别名键），`surface = "示例"`（原文）；
> - 大小写：`lemma = "apple"`，`surface = "Apple"`；
> - 简繁/异体：`lemma = "掌声"`（词表键），`surface = "掌聲"`。
>
> **S6（不限长度）** 单字 lemma → `surface.length === 1`；多字 lemma/别名 → `surface.length === lemma.length`（当前实现按 `hit.lemma.length` 前进，故成立）。**判定归属时不得假设 `surface.length === 1`。**

### 1.3 索引语义

`start` / `end` 为 **UTF-16 code unit 下标**，与 `String.prototype.slice` 一致（当前实现即如此：`i` 由 `text.charCodeAt` 级遍历、`i += hit.lemma.length`）。**不是** code point 下标，**不是** grapheme cluster 下标，**不是** 字节下标。此点必须在文档中显式声明，否则下游用 `Array.from(text)` 建索引会错位（这是 P1 不可判定的次因之一）。

### 1.4 明确不做的事（Non-goals，防止范围蔓延）

| 不做 | 理由 |
|---|---|
| 不加 `surfaceNorm` / `surfaceLower` | 归一化策略会分裂成多份实现；需要者用 `S1` 自行从 `text` 派生，保持单一真相源 |
| 不加 `spanIndex` / `charIndex` | 可由 `(start,end)` + `surface` 推导；加了就要维护一致性 |
| 不改 `start` / `end` / `lemma` / `root` 任何现有字段 | 零回归前提 |
| 不改 span 顺序、数量、去重策略 | 同上 |
| 不在 `mapText` 之外改变行为 | `matchSpans` 直调者同样受益，属同一改动 |

### 1.5 实现点（供后续实现轮，不在本轮执行）

`src/mapping/index.js:149` 单点修改，等价于：

```js
const end = i + hit.lemma.length;
spans.push({ start: i, end, lemma: hit.lemma, root: hit.root, surface: text.slice(i, end) });
```

字段顺序建议 `surface` 放末尾（对 `Object.keys` 顺序敏感的断言影响最小）。

---

## 2. 向后兼容性分析

### 2.1 破坏性判定：**非破坏（minor / feat）**

| 维度 | 影响 |
|---|---|
| 字段新增 | 纯增量，旧调用方按需读取，不读则无感 |
| `start`/`end`/`lemma`/`root` | 完全不变（值、类型、顺序） |
| `roots` / `words` / `coverage` / `status` | 完全不变（`mapText` 上行）；`surface` 不参与 `coverage` 计算 |
| 排序 / 去重 / 命中集合 | 不变（`matchRoots` 的 `s3a:s3b` 去重键与 `matchedChars` 累加均不涉 surface） |
| 性能 | 每 span 一次 `slice`，总开销 `O(Σ matchedChars) = O(matchedChars)`，与既有 `matchedChars += sp.lemma.length` 同阶；无分配放大 |
| 内存 | 每 span 多一个短字符串；span 数通常 ≪ 文本长度，可忽略 |

### 2.2 会受影响的断言（逐条排查）

按"是否会因新增自有属性而改变比较结果"分类：

**A. 安全（不变）——比较双方都新增，或只投影既有字段**

| 测试 | 用法 | 结论 |
|---|---|---|
| `tests/zh-matcher-cache-capacity.mjs:11,14,20,27` | `deepStrictEqual(actual, fresh)` / `deepStrictEqual(matchSpans(...), matchSpans(...))` | ✅ 两侧同构，仍相等（缓存正确性测试反而更强） |
| `tests/zh-mutable-lex-cache.mjs:24,35` | `actual.spans.map(s => s.lemma)` | ✅ 只投影 `lemma` |
| `tests/zh-cross-path-consistency.mjs:30` | `seg.spans.map(s => s.surface).join(',')`（仅消息文本，断言是 `.length === 0`） | ✅ 命中数为 0，无 span |
| `tests/zh-explicit-mapping-mode.mjs:29-40` | `matchSpans(...).length` / `[0].root.s3b` | ✅ 不用深比较 |
| `tests/semitic-safety.mjs:27,32` | `deepEqual(result.spans, [])` | ✅ 空数组，不受影响 |

**B. 潜在风险（需在实现轮做一次全量跑）——`deepEqual` 对字面量数组**

- 当前 `src/mapping/index.js` 路径下**未发现**对 `spans` 的字面量深比较。`de-case-sensitive.mjs:22` 的 `deepEqual(result.spans,[{start,end,surface,id}])` 打的是 `matchSurfaces`（另一路径），字段集本就是 `{start,end,surface,id}`，**不受本次改动影响**。
- ⚠️ 但若实现轮新增"字段集合"类断言（如 `Object.keys(spans[0])`），需按新字段集更新。

**C. 需要显式核实的三个隐性耦合点**（本轮只读勘察未覆盖，标为风险项而非结论）

1. **JSON golden / 快照文件**：若存在把 `mapText` 输出整体落盘的 golden（`tests/fixtures/**`），新增字段会导致 diff。→ 实现轮 `grep -r '"spans"' tests/ data/` 确认。
2. **结构性哈希**：`canonicalJson` / `contentHash` / `stableStringify` 是否会被喂入含 `spans` 的对象。`spans` 不进 `DiwenDocument`（`mapText` 输出是映射报告而非文档），**预期不受影响**，但需一次断言确认 `contentHash(mapText 结果派生文档)` 不变。
3. **`evaluateMapping` 的行输出**（`src/mapping/index.js:246-248`）：只用 `pred.roots` 建 `Set`，不序列化 spans。✅ 安全。

### 2.3 版本与发布

- 语义化版本：`minor`。发布说明写"`mapText`/`matchRoots`/`matchSpans` 的 span 新增 `surface`，对齐 `matchSurfaces` 既有约定"。
- 消费者指引：**禁止**依赖 `JSON.stringify(spans)` 的字节相等做回归基线；需要稳定基线时应显式投影 `{start,end,lemma}`。

---

## 3. 对"逐字义项误绑率"指标的解锁

### 3.1 为什么之前的指标不可用（根因复述）

旧 span 只有 `(start, end, lemma, root)`。要把 lemma 归属到"具体哪个字"，下游必须**持有原始 `text`** 并按同一索引语义切片。P1 抽样失败的两个现实原因：

1. **自证性缺失**：样本/日志/中间产物里 `spans` 与 `text` 分离后（JSON 落盘、跨进程、模型侧只回传 spans），归属无法重建；
2. **索引语义隐含**：即使有 `text`，若按 code point 或 grapheme 建索引，遇 surrogate/组合字符即错位，静默产生假误绑。

`surface` 直接消除 (1)，并在 `S4` 明确 (2) 的口径 —— 判定时一律用 `text.slice` 语义。

### 3.2 归属算法（规范，供指标实现）

对一条样本，输入 `text` + `mapText(text).spans` + gold（字位 → 期望 lemma）：

**Step 1 — 建字位索引（UTF-16 code unit 为坐标轴）**

```
cover[j] = [ spanIndex... ]  // j ∈ [0, text.length)
对每个 span: for j in [start, end): cover[j].push(spanIndex)
```

**Step 2 — 三态归类（每个字位 j）**

| 态 | 条件 | 是否进入分母 |
|---|---|---|
| `ATTRIBUTED` | `cover[j].length === 1` | ✅ 是 |
| `AMBIGUOUS` | `cover[j].length > 1`（嵌套/重叠命中） | ❌ 否，单独上报 |
| `UNCOVERED` | `cover[j].length === 0` | ❌ 否，单独上报 |

> 说明：当前实现按 `i += hit.lemma.length` 前进，正常情况下不产生重叠；但 `alignToTokens` 过滤后仍应保留三态判定，以防未来长词优先/回溯策略引入重叠。

**Step 3 — 误绑判定（仅对 `ATTRIBUTED`）**

对该字位 j 的唯一 span `s`：

- `gold[j]` 为空（gold 未标注该字） → 记 `GOLD_ABSENT`，不入分母；
- `s.lemma === gold[j]` 或 `lemmaIndex(s.lemma)` 指向同一 root（含别名/大小写归一后的等价） → `CORRECT`；
- `s.lemma ≠ gold[j]` **且** `s.surface` 的多字区间**包含** j（即整个多字 span 压住了 j） → **`MISBIND`（真误绑）**：多字词把相邻字吞进了自己的义项；
- `s.lemma ≠ gold[j]` **且** `surface` 与 gold 期望字形不同但 `lemma` 语义等价（简繁/异体/全半角，判定用 `NFKC` 后比较） → `SURFACE_VARIANT`：**不计误绑**，单列统计（这是旧指标最大的假阳性来源）。

> 这里 `surface` 是唯一能区分 `MISBIND` 与 `SURFACE_VARIANT` 的证据：只有 `lemma` 时两者长得完全一样（都是"lemma 与 gold 不等"）。

**Step 4 — 指标**

```
decidabilityRate = (ATTRIBUTED 且 gold 存在) / gold 标注字数
surfaceMisbindRate = MISBIND / (ATTRIBUTED 且 gold 存在)
surfaceVariantRate = SURFACE_VARIANT / (ATTRIBUTED 且 gold 存在)
spanAmbiguityRate = AMBIGUOUS / 全部字位
```

- **验收门槛建议**：`decidabilityRate ≥ 0.95`（P1 现状约 0.20，即 80% 不可判定 → 目标 ≤5%）。
- **防刷分**：`surfaceMisbindRate` 必须与 `decidabilityRate` 同时上报；否则把不可判定全部丢出分母就能"优化"指标。两者构成一对制衡（类似 precision/coverage）。

### 3.3 边界情形（指标定义必须写明）

| 情形 | 归属结果 |
|---|---|
| 同一 lemma 在文本中重复出现 | 两 span 各有独立 `(start,end)`，`surface` 相同但字位不同 → 按字位区分，**不是**歧义 |
| 多字 span 覆盖 gold 标注为部分字的区间 | 整段压住即 `MISBIND`（这正是要抓的误绑），不按"部分正确"折算 |
| `surface.length !== end - start` | 触发 `S1` 违反 → 该样本标 `INVALID_SPAN`，**不计入任何率**，并计入数据质量告警（防止实现 bug 被算成误绑） |
| 零宽 span（`start === end`） | 必须视为非法（见 §4 R2）；出现即 `INVALID_SPAN` |
| 代理对被切断（孤立 surrogate） | `surface` 会含孤立代理项，JSON 序列化成 `\ud800` → 标 `INVALID_SPAN`（这类 span 本身说明匹配器越界） |

---

## 4. 测试计划草案（实现轮执行；本轮不写测试代码）

共 6 组：4 组正例（不变量）+ 5 组反例（必须显式覆盖的边界）。

### 4.1 不变量组（对全部既有 sample 语料跑，一次覆盖）

| ID | 断言 | 说明 |
|---|---|---|
| **T1** | ∀ span: `span.surface === text.slice(span.start, span.end)` | 核心不变量 `S1`；对整个 `data/**` 映射语料批量跑 |
| **T2** | ∀ span: `typeof span.surface === 'string' && span.surface.length === span.end - span.start` | `S3` |
| **T3** | ∀ span: `span.start >= 0 && span.end <= text.length && span.start < span.end` | `S2` |
| **T4** | `mapText(text).spans` 与 `matchRoots(text).spans` 逐项 `surface` 相等 | 三出口同源一致性 |

### 4.2 正例（语义正确性）

| ID | 输入 | 期望 |
|---|---|---|
| **P1** | `mapText('Apple', lex, { lang: 'en' })`（legacy 模式，词表含 `apple`） | `spans[0].surface === 'Apple'`，`lemma === 'apple'` —— 验证**不折叠大小写** |
| **P2** | 别名命中（如 `aliases.entries['示例_n'] = '示例'` 的逆向场景） | `surface === '示例'`，`lemma === '示例_n'` —— 验证 `S5` 解耦 |
| **P3** | 简繁变体（`掌聲` 命中词表键 `掌声`） | `surface === '掌聲'`，`lemma === '掌声'`；可被 §3 Step 3 归为 `SURFACE_VARIANT` 而非误绑 |
| **P4** | 多字词（`'鼓掌'`） | `surface === '鼓掌'`，`length === 2` —— 验证 `S6` 不假设单字 |

### 4.3 反例（必须全部覆盖，这是本提案的验收重点）

| ID | 场景 | 构造 | 期望 |
|---|---|---|---|
| **R1** | `end` 超出 `text.length` | 直接构造非法 span（或 mock `hit.lemma` 长度 > 剩余文本） | `String.slice` 会静默截断 → `surface.length < end - start` → **必须被 T2 捕获**；设计要求：匹配器保证 `end <= text.length`（`i + lemma.length` 在 `startsWith` 命中后天然成立），测试用"人为坏 span"验证检测器有效，而非验证运行时会产出坏 span |
| **R2** | 零宽 span | `start === end` | 非法；`surface === ''`。匹配器不应产出（`lemma` 非空 → `length >= 1`）。⚠️ 注意：`src/mapping/index.js:30` 只校验**别名键**非空，`root.lemma_zh` 的空值需在 `buildMatcher`/`loadLexicon` 侧确认；测试加一条"词表含空 lemma_zh 时不产生零宽 span" |
| **R3** | 组合字符 | `'e\u0301'`（e + 组合尖音符），以及 `'é'`（NFC 单码点） | 二者 `surface` 必须**逐 code unit 不相等**（长度 2 vs 1）；验证 `S4` 不归一化。若两者都命中同一 lemma，归属判定必须按 UTF-16 位分别记账 |
| **R4** | 代理对被切断 | 词表含 emoji/生僻字（`'𠀾'` 等 BMP 外字符，`length === 2`）；人为构造 `end = start + 1` | `surface` 含孤立代理项，`JSON.stringify` 输出 `\ud800` 类转义 → 标 `INVALID_SPAN`。同时验证**正常命中**时 `surface.length === 2`（`lemma.length` 用的是 code unit 数，天然一致） |
| **R5** | 跨空白 | `'例 示'` | 无 span（`startsWith` 逐位置比较，不会跨空格）；验证**不 trim、不折叠空白** —— 若未来引入空白容忍，必须显式改 `S4` 而非静默放宽 |
| **R6** | 空文本 / 全空白 | `''`、`'   '` | `spans === []`，且 `surface` 字段不会出现在任何对象上（空数组） |

> 反例 R1/R2/R4 的价值在于：**它们证明 §3 的 `INVALID_SPAN` 门槛是有效防线**，不是装饰。P1 抽样中若已有此类样本，应单独统计为数据质量问题，与误绑率分开。

### 4.4 回归

- 全量 `node tests/run-all.js`（含类型声明段）。
- 缓存正确性：`zh-matcher-cache-capacity.mjs`、`zh-mutable-lex-cache.mjs` 必须仍绿（`deepStrictEqual` 两侧同构）。
- 性能：`runPerfSuite` 前后对比，`mapText` ops/sec 退化应 ≤5%。

---

## 5. 与 `types/index.d.ts` 的同步需求

### 5.1 现状缺口（两处，均为既存问题）

`types/index.d.ts` 第 ~"Schema / 词典 / 框架" 段：

```ts
// 现状
export declare function mapText(text: string, lex?: unknown, opts?: { ... }): {
  status: string; roots: string[]; words: DiwenWord[]; coverage: number
};                                                    // ← 缺 spans
export declare function matchRoots(text: string, lex?: unknown, aliases?: unknown, opts?: { ... }): {
  roots: unknown[]; coverage: number; contentChars: number; matchedChars: number
};                                                    // ← 缺 spans（既存漏声明）
```

并且 `matchSpans`（`src/mapping/index.js:131` 有 `export`）在 `.d.ts` 中**完全没有声明** —— 属既存"导出符号覆盖不全"，虽然 `tests/run-all.js` 的"类型声明"段自检通过，说明其覆盖检查口径未涵盖它，但补上更安全。

### 5.2 提案改动（新增 interface + 补 spans）

```ts
/** 一个匹配片段：原文 [start,end) 与其词表命中（surface 为原文切片，非归一化） */
export interface MatchSpan {
  /** UTF-16 code unit 起始下标（含） */
  start: number;
  /** UTF-16 code unit 结束下标（不含） */
  end: number;
  /** 命中键：词表 lemma 或别名 surface；可能与 surface 不同 */
  lemma: string;
  /** 原文切片，恒等于 text.slice(start, end)；保留大小写/空白/组合字符原样 */
  surface: string;
  /** 命中的词表条目（运行时为对象引用，类型层保持宽松） */
  root?: unknown;
}

export interface MapTextResult {
  status: string;
  roots: string[];
  words: DiwenWord[];
  coverage: number;
  spans: MatchSpan[];
}

export declare function mapText(text: string, lex?: unknown, opts?: { lang?: "zh"; segmentZh?: boolean; minRoots?: number; minCoverage?: number }): MapTextResult;

export declare function matchRoots(text: string, lex?: unknown, aliases?: unknown, opts?: { lang?: "zh"; segmentZh?: boolean }): {
  roots: unknown[]; coverage: number; contentChars: number; matchedChars: number; spans: MatchSpan[]
};

export declare function matchSpans(text: string, lex?: unknown, aliases?: unknown, opts?: { lang?: "zh"; segmentZh?: boolean }): MatchSpan[];
```

### 5.3 兼容性注意（类型层）

- **`spans` 设为必需而非可选**：本次字段是运行时无条件新增，标 `optional` 会掩盖"忘了实现"的错误。若担心外部 mock 对象，可在 `MapTextResult` 上保留 `[key: string]: unknown`（现状无此索引签名，暂不加）。
- **`root?: unknown` 而非 `root: unknown`**：`MatchSpan` 可能被 `matchSpans` 直调者用于内部断言；宽松可选不收紧既有行为。若实现轮确认 `root` 恒存在，再改必填。
- **补 `matchSpans` 声明**属于顺带修复；若想严格一次一改，可拆成独立 PR，避免类型段自检一次性失败面扩大。
- **验证命令**：`npx tsc --noEmit --strict` 对 `.d.ts`（`tests/run-all.js` 类型段已含此检查）；另跑导出覆盖自检，确认新增 `MatchSpan`/`MapTextResult` 是 **interface（无运行值时）**，不会触发"多余值声明"报警。

### 5.4 文档同步（非类型）

- `src/mapping/index.js:155-163` 附近已有关于"生产路径"的注释块，建议追加一行：`spans 的 surface 为原文切片，恒等于 text.slice(start,end)，不做归一化`。
- 若有 `docs/**` 的 API 表，补 `surface` 一行（本轮不动）。

---

## 6. 交付摘要

| 项 | 结论 |
|---|---|
| 改动面 | `src/mapping/index.js:149` **一行**；`types/index.d.ts` **一处**；无其他运行时代码 |
| 破坏性 | 无（minor）；`deepStrictEqual` 类测试两侧同构，安全 |
| 指标解锁 | 逐字归属从"需外部持 text + 猜索引语义"变为"span 自证"；`decidabilityRate` 0.20 → ≥0.95 可达；`MISBIND` 与 `SURFACE_VARIANT` 首次可区分 |
| 最高风险 | 未知的 JSON golden 快照（§2.2-C1）；实现轮需先 `grep '"spans"' tests/ data/` |
| 未做的事 | 未改任何代码/数据/roots/git；未写实现、未执行测试（符合本轮 spec-only 约束） |
