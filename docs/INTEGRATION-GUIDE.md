# Diwen（迪文）技术集成指南

面向**其他项目/开发者**：如何把迪文作为组件集成、调用其 API、理解其数据与校验模型。
版本：v6.3（中文完整）。许可：自定义 source-available（见 [LICENSE](../LICENSE)），允许商用（无需授权）、允许再分发、集成须署名 Pondsi。

---

## 1. 迪文是什么 / 不是什么

- **是**：人工可机器校验的**概念坐标系统**。把自然语言词语映射到离散概念 ID，每个概念可确定性渲染为 9 格图案 / JSON / GCF / 发音，并可往返校验。
- **不是**：翻译器、不是自然语言生成器、不承诺「绝对无歧义」。
- **用途**：语义索引、概念标注、知识表示、跨语言概念对齐、可验证语义中间表示。

### 五条公理（集成时必须遵守的语义契约）

1. **迪文→自然语言 唯一**：`describeConcept(id)` 确定性返回唯一中文释义。
2. **自然语言→迪文 非机械**：须模型 WSD 选义；确定性匹配只是候选生成器/下界。
3. **多义枚举**：一个 surface 可有多个 sense，不强行合并。
4. **无证不立（verbatim）**：迪文无对应概念时返回 `verbatim/uncovered`，如实保留原文，**不伪造概念**。
5. **语言独立映射**：每语言以自身语义为锚独立映射；当前仅中文活跃，其余暂停。

---

## 2. 架构分层

| 层 | 内容 | 真相地位 |
|---|---|---|
| 本体 | 抽象结构规范（槽位/构建/解读/语义） | 规范 |
| 机器层 | JSON 文档 + GCD 关键字 | **生成侧唯一真相** |
| 传输/存储 | GCF（二进制紧凑编码） | 派生 |
| 视觉层 | 9 格图案 + 外环（SVG/ASCII） | 派生视图，不入机器层 |
| 校验格 | S8（仅视觉校验/篡改定位） | 视觉派生 |
| 发音层 | 字形读音（几何→CV 音节，与义无关） | 派生 |

**集成原则**：以机器层 JSON 为交换格式；GCF 用于紧凑传输；SVG 仅展示。不要以 SVG 作为数据真相。

---

## 3. 数据模型

### 3.1 概念根（`data/roots.json`，3055 条）

```jsonc
{
  "id": 958,
  "s3a": 35, "s3b": 18,         // 9 格码本坐标（s3a∈[0,150), s3b∈[0,25)；实测上界 127/24）
  "field": "coreSingle1",       // 语义场（194 场）
  "lemma_zh": "脸",             // 中文词形（自然语锚）
  "lemma_en": "face",           // 技术标识键（待审旧实现，非语义锚）
  "bfo_type": "Object",         // BFO 本体类型
  "place": [{ "role": "C", "type": "Object" }],  // 槽位角色
  "nsm": ["SOMETHING"],         // NSM 语义素
  "pinyin": ["liǎn"],           // 逐字读音
  "pinyin_source": "unihan@15.1"
}
```

### 3.2 表层包（`data/surfaces/<lang>.json`）
`{ concepts: { "<surface>": <rootId>, ... }, size }`。中文 3119 词形→3055 唯一概念（**全部 3055 概念已入表层包**，表层 id 集与 roots 完全相等；含 T2 新概念 3051-3055）。其他语言暂停。
> 计数口径：以 `data/surfaces/zh.json`（size=3119）为准；`data/surface-counts.json` 的 zh=3107 为旧汇总快照，与 zh.json 不一致，引用时注明以 zh.json 为准。

### 3.3 义项候选（`data/zh-sense-candidates.json`）
`{ entries: [ { surface, senses: [ { sense_key, pinyin, concept, definitionZh, example, source, verbatim, verbatimNote? } ] } ] }`。
- `concept=null && verbatim=true` → 该义迪文无概念（公理④）。
- WSD 模型从 `senses[].sense_key` 中选一（或 null）。

### 3.4 别名（`data/lexicon-aliases.json`）
`{ entries: { "<surface>": "<target lemma_zh>" } }`，机械匹配的同义扩展。

### 3.5 gold / holdout
`zh-sense-gold-draft.json`（1258 句 / 211 义项）、`zh-sense-gold-holdout.json`（116 句冻结，签名校验）。用于评测，**集成方不需要改动**。

---

## 4. 安装

```bash
npm install          # 依赖极少（node >= 18，ESM）
npm test             # run-all 718 项 + standalone 55 项；tsc --strict 在 typescript 可用时执行（当前 devDeps 未含 typescript，自动跳过）
```

包入口：`import ... from 'diwen'`（`src/index.js`）；CLI：`node src/cli.js`（bin: `diwen`）。

---

## 5. 程序化 API（核心）

```js
import {
  loadLexicon, mapText, mapChinese, describeConcept,
  renderDocument, toSVG, decodeDocument, flattenDocument,
  encode, decode, GcfSession, validateDocument,
  readingOf, selectSenses, PROVIDER_PRESETS, resolveProvider,
  loadCandidates, fillContractToDoc,
  ensembleSelect, cascadeSelect, checkModelCapacity, classifyModelError,
} from 'diwen';
```

### 5.1 加载词库
```js
const lex = loadLexicon();          // { roots, size, getId, byField, byPair, ... }
lex.getId(958);                     // → 概念根对象
```

### 5.2 中文 → 迪文（两条路径）

**机械候选（下界，无模型）**：
```js
const m = mapText('他的脸上露出了笑容。', lex);
// m.spans: [{start,end,surface,root}]  m.uncovered: [{surface,reason:'no-concept'}]
```

**模型 WSD（生产路径，公理②）**：
```js
const r = await mapChinese('他的脸上露出了笑容。', { model: 'auto' });
// r.contract.words: [{surface, root|null, verbatim, senseKey}]
// r.contract.status: 'ok'|'partial'|'unrepresentable'
// r.validation.valid, r.modelUsed, r.fallbackReason, r.semanticApproval=false
```
- `model:'off'`＝纯机械；`'deterministic'`＝零网络 MFS 保底；`'auto'`＝模型+保底。
- 自定义 provider：`{ providers:[{name:'local',baseURL:'http://localhost:11434/v1',model:'qwen3:8b',schemaMode:'strict',think:false}], transport }`。
- **verbatim 触发**：模型选 `null` 或选 `verbatim` 义项 → `root=null, kind='uncovered', reason='no-concept'`（公理④）。

### 5.3 迪文 → 中文（公理①，唯一）
```js
const d = describeConcept(958);     // 唯一中文释义 + 结构
```

### 5.4 渲染 / 解码 / 编码
```js
const doc = fillContractToDoc(r.contract, lex);   // 契约→机器层文档
const cells = renderDocument(doc, { columns: 8 });
const svg = toSVG(cells);
const back = decodeDocument(flattenDocument(cells));  // 往返校验 back.ok
const gcf = encode(doc, new GcfSession());            // JSON→GCF
const doc2 = decode(gcf, new GcfSession());           // GCF→JSON
```

### 5.5 校验
```js
validateDocument(doc);            // 机器层结构校验
validateLexicon(roots);           // 词库校验（含 pinyin 护栏）
```

### 5.6 字形读音（与义无关）
```js
readingOf(lex.getId(958));        // → CV 音节（几何决定，无多音字）
```

### 5.7 决策模型 WSD（ollama decision 接口）
决策模型（clef/clef-flash/d3/tev1）**不支持 chat/generate**，用：
```
ollama run <model> --ask "句中「X」的义项" \
  --choice <sense_key>="<定义>" ... \
  --choice __none__="迪文无对应概念，如实保留原文" < sentence.txt
```
返回 `<label> <conf>%`。**必须带 `__none__` 选项**以触发 verbatim（公理④）；选 `__none__`→verbatim。
实测：clef 0.96 / clef-flash 0.947 / d3 0.927（亚秒级）；verbatim recall clef 0.951。

### 5.8 云端集成 / 级联选义（C3 ensemble / C14 cascade）

`ensembleSelect` / `cascadeSelect`（`src/mapping/cloud-ensemble.js`，已从包入口导出，d.ts 已声明）对批量用例做云端选义；MCP 侧经 `diwen_select`（mode=cascade/ensemble）暴露。

```js
import { ensembleSelect, cascadeSelect, loadCandidates } from 'diwen';
const candidates = loadCandidates();
const cases = [{ id: 'c1', surface: '开', sentence: '学校明天开运动会。' }];

// C3 多家族加权投票（去单模型偏差）；opts.weights 按模型赋权，默认等权；opts.specs 指定成员模型
const e = await ensembleSelect(cases, candidates, { weights: { 'deepseek-v4-pro': 2 } });
// e.predictions: { c1 → {conceptId, verbatim, sense_key, votes[]} }, e.models, e.weights, e.semanticApproval=false

// C14 云内级联（小云跑易例、难例 verbatim/null 升级大云，省成本）；opts.small/large 指定模型
const c = await cascadeSelect(cases, candidates);
// c.predictions: { c1 → {conceptId, verbatim, sense_key, escalated?} }, c.models, c.escalated(升级计数), c.total, c.semanticApproval=false
```

- **密钥**：环境变量 `DIWEN_KEYS_FILE` 指向密钥文件（或 `DIWEN_CLOUD_BASE` 覆盖 base）；无密钥时抛错（MCP `diwen_select` 返回 `isError:true` 并提示设 `DIWEN_KEYS_FILE`）。离线 deterministic/off 与本地 ollama decision 路径无需密钥。
- `semanticApproval` 恒 `false`；公理④无概念→verbatim。
- 实测：C3 ensemble holdout110=0.9636（round144）；C14 云端验证覆盖扩张 5/5（round158）；详见 [IMPROVEMENT-ROADMAP.md](IMPROVEMENT-ROADMAP.md) §4。

### 5.9 私有迪文（用户自定义概念）

使用者可自行增加私有概念（id ≥ `PRIVATE_ID_MIN`=524288，地址上半区），与基础词库合并后全链路可用（map/WSD/describe/render）。

```js
import { loadLexicon, mapChinese, describeConcept, freeCoordinates, privateTemplate,
         validatePrivateRoots, loadPrivateRoots, PRIVATE_ID_MIN } from 'diwen';

// 方式一：环境变量 DIWEN_PRIVATE_LEXICON 指向私有 JSON，loadLexicon() 自动合并
const lex = loadLexicon();                       // lex.privateCount = 私有概念数
// 方式二：显式指定（覆盖环境变量；noCache 强制重读）
const lex2 = loadLexicon(undefined, { privatePath: 'my-private.json', noCache: true });

const r = await mapChinese('含私有词的句子', { model: 'auto' });
describeConcept(524288);                          // 私有概念 → 中文释义
```
- 私有候选（WSD 选义）：`DIWEN_PRIVATE_CANDIDATES` → `loadCandidates()` 按 surface 合并私有义项（标 private:true）。
- 校验/工具：`validatePrivateRoots(roots, baseRoots)`（id 分区/坐标碰撞/schema）、`freeCoordinates(baseRoots, count)` 查空闲坐标、`privateTemplate(baseRoots)` 生成模板。
- CLI：`diwen private template | free-coords | validate | list`。
- 命名空间扩展包（程序化）：`mergeLexicon(baseLex, pack)` / `validateNamespacePack(pack, baseLex)`。
- 私有数据使用者自备（明文 JSON，不入库/不再分发/无需解密核心）；详见 [PACKAGE-USAGE.md](PACKAGE-USAGE.md) §5。

---

## 6. CLI

```bash
node src/cli.js map "他的脸上露出了笑容。" --model auto [--svg out.svg] [--json]
node src/cli.js concept 958 [--svg out.svg]
node src/cli.js render doc.json [-o out.svg] [--ascii] [--columns N]
node src/cli.js decode cells.json
node src/cli.js gcf-encode doc.json / gcf-decode file.gcf
node src/cli.js validate doc.json
node src/cli.js lexicon
```

---

## 7. 可用性与模型选型（实测，gold 多义压力集）

> 口径：模型行为 round136 在 gold-1096 时代多义子集上的历史实测（盲选、零泄漏）；确定性机械行为 round175 当前 1258 全量复算。gold 已扩至 1258/211，模型路径全量重测待 #59/#60。详见 [DIWEN-ZH-USABILITY-PROOF.md](DIWEN-ZH-USABILITY-PROOF.md) §3 出处标注。

| 模型 | 接口 | 概念准确率 | verbatim recall | 速度 |
|---|---|---|---|---|
| deepseek（云端） | chat | 0.9933 | 0.9913 | — |
| qwen4（云端） | chat | 0.9923 | 0.9931 | — |
| Qwen3.6-35B-A3B | chat | 0.9667 | — | ~2s |
| clef 27B | decision | 0.96 | 0.951 | 0.45s |
| clef-flash 9.1B | decision | 0.9467 | 0.902 | 0.16s |
| d3:4b | decision | 0.9267 | 0.890 | 0.09s |
| 确定性机械 | 最长匹配 | 0.5072（下界，round175 全量复算） | 0.739 | 即时 |

**增强层 / 级联 / 集成实测**（holdout / 真实域口径，勿与上表 gold 压力集基线混用）：

| 路径 | 概念准确率 | 口径 |
|---|---|---|
| d3:4b 增强（decision+enhance） | 0.9636 | holdout110（round141-clean） |
| d3:4b 增强+按域校准 curated t40 | **0.9828**（114/116） | curated holdout（round163，verbatim recall 0.9839） |
| qwen3:8b chat 增强 | 0.9727 | holdout110（round141-clean） |
| 云端 deepseek 增强 | 1.0 | holdout110（round141-clean） |
| 跨家族 ensemble（C3 加权投票） | 0.9636 | holdout110（round144） |
| d3:4b 增强 真实域 real t50 | 0.8056 | 真实域 36 例（round145，样本小 CI 宽） |

> 三种口径不可混用：gold 多义压力集（基线表）/ holdout（增强表）/ 真实域（real t50）。

**选型建议**：质量优先云端 deepseek；本地实时 clef-flash/d3（decision+`__none__`）；离线保底 qwen3:8b。
详见 [DIWEN-ZH-USABILITY-PROOF.md](DIWEN-ZH-USABILITY-PROOF.md)。

---

## 8. 集成 checklist

- [ ] 以机器层 JSON 为交换格式，SVG 仅展示。
- [ ] 中文→迪文用 `mapChinese`（模型 WSD），不要只用 `mapText`（下界）。
- [ ] 处理 `verbatim/uncovered`：保留原文，不伪造概念（公理④）。
- [ ] 决策模型 provider 带 `__none__` 选项。
- [ ] 决策模型选项容量：`checkModelCapacity` 给建议性提示（不禁止模型）；使用出错时 `classifyModelError` 反馈是否为模型上限问题，由使用者自行调整。
- [ ] 署名：注明使用 Diwen/迪文 + 作者 Pondsi + 仓库链接（LICENSE 要求）。
- [ ] 商业使用免费、无需另行授权；再分发本项目须保留署名（见 LICENSE）。
- [ ] 不改动 gold/holdout（评测冻结）。
- [ ] `semanticApproval=false`：机器可校验≠人工语义批准；关键域自行复核。

## 9. 限制

- 仅中文活跃；其他语言暂停（公理⑤）。
- 覆盖率非 100%（公理④设计）；无概念词如实 verbatim。
- 非翻译器；不做自然语言生成。
- 自定义许可：允许商用（无需授权）、允许再分发、必须署名 Pondsi。

## 10. 决策模型选项容量：提示 + 错误反馈（round147/148）

决策模型经 `ollama run <model> --ask --choice` 选义，**选项上限按模型各异、非固定**：
- **硬上限**：接口对超限直接报错 `too many options (N), this model supports at most M`。实测本机 tev1:0.8b / d3:4b / clef-flash / clef 均为 **255**（ollama --choice 接口限制；其他模型/版本可能不同）。
- **有效判别上限**（干扰项判别法实测）：tev1:0.8b=32 / d3:4b=128 / clef-flash=255 / clef=128；产出 `data/decision-model-caps.json`。

**策略（主人指令 round148）：不禁止任何模型，由使用者自行判断选用。** 迪文只做两件事：
1. **建议性提示**（`checkModelCapacity`，`ok` 恒 true）：
```js
import { requiredChoices, checkModelCapacity, classifyModelError, loadCaps } from 'diwen';
const required = requiredChoices(cases, candidates);   // = max义项数 + 1(__none__)
const cap = checkModelCapacity('d3:4b', required);      // {ok:true, known, hardMax, effectiveMax, warn}
// warn: unprobed-model（未探测，使用者自判）/ exceeds-hard-cap（预计报错）/ exceeds-effective-cap（质量风险）
```
2. **使用时错误反馈**（`classifyModelError`）：`decisionSelect` 调用模型若报错，捕获并分类——
   - `kind:'choice-capacity'`：选项超模型上限，反馈「这是**模型能力问题**，请换更高上限模型或减少候选义项」，附 `hardMax`。
   - `kind:'model-error'`：其他模型/接口错误。
   - 预测标 `invalid:true, errorKind, modelError`；audit.attempts 记 `reason/hardMax/detail`。**使用者据此自行调整**，迪文不替使用者禁用模型。
- 当前候选库存单面最大 **10** 义（开）(+__none__=**11**)；生 8、面 7、长/重/点 6。仍远小于各模型有效上限（d3=128 等），四模型均可用。
- 换模型/版本可重跑 `probe-choice-capacity.mjs` 刷新能力表（上限非固定，未探测亦可用，仅提示）。

## 11. 分发形态集成（npm / MCP / dsh）

迪文以 **open-core** 三形态分发（同一核心）：npm `diwen`（核心）/ `diwen-mcp`（MCP server，3 工具）/ `diwen-dsh`（dsh 插件，强制层+设置开关）。当前版本 diwen@6.10.1 / diwen-mcp@6.3.2 / diwen-dsh@0.3.2。

- `import ... from 'diwen'` 的解析：**私有开发仓**＝`src/index.js`（明文）；**npm 制品**＝开源加载壳 `index.mjs`/`env.cjs` + 闭源核心 `dist/core.mjs` + 加密数据 `dist/data.enc`（运行时解密）。两者导出同一 API。
- MCP/dsh 壳均**依赖 npm `diwen`**（非 vendor、非相邻相对路径）；`npm install diwen-mcp` / `dsh plugin add diwen-dsh` 自动拉取核心。
- 集成步骤、工具清单、强制层开关与密钥前提见 [PACKAGE-USAGE.md](PACKAGE-USAGE.md) 与 [DSH-FORCE-USAGE.md](DSH-FORCE-USAGE.md)。