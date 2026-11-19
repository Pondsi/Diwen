# 私有迪文包规范（Private Diwen Package Spec）

版本：diwen-private-package/1 ｜ 定稿：round181（2026-11-19）｜ 状态：待实现
口径：semanticApproval=false 恒成立；基础包不可变（id<699051 永不修改/删除）。

> 本文档是私有迪文包导出/导入/卸载的权威规范。实现见 `src/lexicon/private-package.js` + CLI `diwen private export|import|validate|uninstall|list`。

---

## 1. 设计原则

- **基础包不可变**：基础概念（id ∈ [0, 699051)）不可被私有包修改、覆盖、删除。任何 import/uninstall 后基础词库哈希必须不变。
- **私有分区**：私有概念 id ∈ **[699051, 1048576)**（`CUSTOM_START`..`ROOT_SPACE-1`）。越界=非法包。
- **字形非必须**：私有包**不含字形坐标**（s3a/s3b）。只有基础包 3200 个人类可读概念有独立字形；其余（含私有）共用**默认字形**。机器通讯靠 id/根码，不靠字形。
- **概念本体 = id + 语义结构**（field/bfo_type/nsm/place）+ definition；lemma_zh 是 NL 接口规范渲染词（非映射必经锚，NL→迪文走 surface）。
- **冲突裁决保守**：撞基础=整包拒绝（不污染基础）；私有间按规则共存/覆盖/重映射。

## 2. 包格式（`.diwenpkg` = ZIP 或目录）

```
pkg.diwenpkg/
├── manifest.json      # 必需
├── concepts.json      # 必需，私有概念数组
├── candidates.json    # 可选，私有义项候选（供 WSD）
├── enhance.json       # 可选，对比定义/few-shot/notes
├── README.md          # 可选
└── LICENSE            # 可选
```

### 2.1 manifest.json
```json
{
  "format": "diwen-private-package/1",
  "name": "medical-terms",
  "namespace": "pondsi.medical",
  "version": "1.0.0",
  "author": "Pondsi",
  "license": "CC-BY-4.0",
  "description": "医学私有概念包",
  "createdAt": "2026-11-19T00:00:00Z",
  "baseCompatibility": {
    "diwenVersion": ">=6.8.0",
    "baseRootsHash": "sha256:<基础词库指纹>",
    "customStart": 699051
  },
  "counts": { "concepts": 50, "senses": 80, "enhance": 30 },
  "dependencies": [],
  "signature": null
}
```
- `namespace`：全局唯一命名空间（建议反向域名 `author.domain`），跨包隔离 + 卸载定位键。
- `baseCompatibility.baseRootsHash`：构建时基础词库 SHA-256；导入时比对，漂移→告警+重新检测碰撞。
- `dependencies`：依赖包 `namespace@version`（可选）。

### 2.2 concepts.json（每项）
```json
{
  "id": 699051,
  "field": "medical",
  "lemma_zh": "心肌梗死",
  "lemma_en": "myocardial_infarction",
  "bfo_type": "Process",
  "place": [{ "role": "C", "type": "Process" }],
  "nsm": ["HAPPEN", "BODY", "BAD"],
  "pinyin": ["xīn", "jī", "gěng", "sǐ"],
  "definitionZh": "心肌缺血性坏死。",
  "namespace": "pondsi.medical"
}
```
- **无 s3a/s3b**（字形非必须，导入后共用默认字形）。
- `id`：建议私有 id（≥699051）；私有间碰撞时导入自动重映射到空闲私有 id。
- `lemma_zh`：必需，纯文本禁下划线（公理⑤锚）。
- `lemma_en`：可选技术标识（OWL 标签/谓词 fallback）。
- `definitionZh`：必需（公理④不伪造）。
- `field`：可用基础已有 field 或私有新 field（私有域）。
- `bfo_type`/`place`/`nsm`/`pinyin`：须合法（BFO 节点 / role∈{CLSTVXMKN} / NSM 65 原语库存 / 逐字带调）。

### 2.3 candidates.json（可选）
```json
{ "entries": [ { "surface": "梗", "senses": [
  { "sense_key": "infarction", "concept": 699051, "definitionZh": "梗死。", "pinyin": "gěng" }
] } ] }
```
- `concept` 引用 concepts.json 的 id；id 重映射时**同步更新引用**。

### 2.4 enhance.json（可选）
```json
{ "梗": { "contrastive": { "infarction": "梗死，组织坏死。" },
          "fewshot": [{ "sentence": "心肌梗死。", "sense_key": "infarction" }], "notes": "" } }
```
- contrastive 须覆盖该面候选全 sense_key（覆盖不变式）；few-shot 禁 holdout 泄漏。

## 3. 冲突规则（裁决表）

检测集合 = 基础包 + 所有已装私有包累计。检测顺序：结构→id 分区→id 碰撞→lemma_zh→lemma_en→义项键→引用。

| 冲突 | 与基础包 | 私有包之间 |
|---|---|---|
| **id 越界**（<699051 或 ≥1048576）| **整包拒绝（非法）** | — |
| **id 碰撞** | 不可能（基础 id<699051，私有≥699051）| **自动分配空闲私有 id** + 同步 remap 包内引用 |
| **lemma_zh 同名** | **整包拒绝（非法）** | **允许共存**（同形多义，WSD 消歧）|
| **lemma_en 同名**（有值）| **整包拒绝（非法）** | **允许共存** |
| **义项键 (surface,sense_key)** | **整包拒绝（非法，不污染基础）** | **新包覆盖旧包** |
| **概念重合**（方案 B）| 语义全同→去重不重复导入 | 语义全同→去重；仅同名不同义→共存 |

**整包拒绝**：任一概念/义项触发「与基础冲突」或「id 越界」→ 整个包拒绝导入（返回 errors，不部分导入）。
**方案 B 判重**：`lemma_zh 相同 AND field 相同 AND bfo_type 相同 AND nsm 集合等价 AND place 结构等价` → 真重复（去重）；仅 lemma_zh 同其余不同 → 同形多义（共存）。
**id 重映射引用同步**：私有间 id 碰撞分配新 id 时，建 idMap，遍历包内 candidates.concept + enhance 引用同步替换。

## 4. 接口

### 4.1 CLI
```
diwen private export [-o out.diwenpkg] [--name N --namespace NS --version V --author A --license L] [--candidates] [--enhance] [--zip]
diwen private import <pkg> [--dry] [--target <privateDir>]
diwen private validate <pkg>
diwen private uninstall <namespace> [--dry] [--backup]
diwen private list
```

### 4.2 API（src/lexicon/private-package.js）
```js
exportPrivatePackage(lex, opts) → { manifest, concepts, candidates, enhance }
writePrivatePackage(path, pkg, { zip }) → void
validatePrivatePackage(pkg, baseRoots, installedPrivate) → { valid, errors, warnings, conflicts }
importPrivatePackage(pkg, baseRoots, installedPrivate, opts) → { added, remapped, rejected, conflicts, namespaces }
uninstallPrivatePackage(namespace, opts) → { removedConcepts, removedSenses, removedEnhance, baseIntact, danglingFixed }
listPrivatePackages(privateDir) → [{ namespace, version, counts }]
```

## 5. 存储（方案 B：目录）

- 私有包目录：`~/.diwen/private/<namespace>/`（每包独立目录，含 manifest/concepts/candidates/enhance）。
- 可由 `DIWEN_PRIVATE_DIR` 覆盖（默认 `~/.diwen/private`）。
- `loadLexicon` 遍历 privateDir 下所有包，合并基础 + 全部私有概念/候选。
- 兼容旧 `DIWEN_PRIVATE_LEXICON` 单文件（视为一个无 namespace 包）。
- 卸载/升级按 namespace 目录隔离。

## 6. 校验层（合规）

1. **结构**：manifest format 版本、concepts 数组、必需字段。
2. **语义**：id 分区；lemma_zh 纯文本禁下划线；bfo_type 合法；place role/type 合法；nsm∈65 原语；pinyin 逐字带调；definitionZh 必需。
3. **基础兼容**：baseRootsHash 比对（漂移告警）；diwenVersion 范围。
4. **碰撞**：vs 基础 + 已装私有（id/lemma_zh/lemma_en/义项键），按 §3 裁决。
5. **引用完整性**：candidates.concept 有效；enhance 覆盖全 sense_key；few-shot 零 holdout 泄漏；孤儿检测。
6. **公理**：④definitionZh 不伪造；⑤lemma_zh 锚；semanticApproval=false。
7. **安全**：包内禁含密钥/凭据；异常 counts/非法 JSON 拒绝。

## 7. 卸载（基础零丢失）

步骤：
1. 按 namespace 定位包目录。
2. `--backup`：导出当前私有词库快照（供回滚）。
3. 删该 namespace 概念（id≥699051）；**断言不删任何 id<699051**。
4. 删该包 candidates；共享 surface 仅删私有 sense，保留基础 sense。
5. 删该包独占面 enhance；共享面保留基础 enhance。
6. 修悬空引用（剩余 candidates.concept 指向已删 id → 移除/告警）。
7. **baseRootsHash 不变断言**（基础逐字节相同）。
8. holdout 签名不变（holdout 属基础）。
9. 依赖检查（他包依赖被卸包→告警/拒）。
10. 报告 `{ removedConcepts, removedSenses, removedEnhance, baseIntact:true, danglingFixed }`。

不变式：基础零丢失；幂等（重复卸载 no-op）；可回滚（备份恢复）。

## 8. 生命周期

- **幂等导入**：同 namespace+version 重复导入 → 方案 B 判重去重，no-op。
- **升级**：同 namespace 新版本 → 先卸旧再装新（保基础零丢失）。
- **字形**：私有概念无坐标 → 默认字形（coord:null + 渲染 fallback 统一占位图案）；自然语渲染（lemma_zh）仍唯一确定（公理①）。

## 9. 与现有功能集成

- WSD：私有 candidates 参与模型选义；私有 field → 按域阈值（未知域回退全局）。
- 表层包：私有 lemma_zh/surface 加入 zh.concepts（基础键不动）；同名共存机械基线取首义，WSD 消歧。
- 增强层：私有 enhance 参与 decision 提示。
- 本体导出：私有概念可选入 OWL。

## 10. 示例

导出：`diwen private export --namespace pondsi.medical --name medical-terms -o medical.diwenpkg --candidates --enhance`
校验：`diwen private validate medical.diwenpkg`
导入：`diwen private import medical.diwenpkg`（撞基础→整包拒；私有间 id 撞→remap；lemma 同名→共存）
列出：`diwen private list`
卸载：`diwen private uninstall pondsi.medical --backup`（基础零丢失）

## 11. 冲突再裁决与完美卸载（核心架构：pristine 存储 + 确定性合并重算）

**要求**：导入 A,B,C,D,E 多包，冲突经裁决（如 B 义项键覆盖 A、id 重映射）；卸载**任意**包不影响其余包功能，且先前冲突裁决**重新调整为当前正确态**（卸 B→A 被覆盖的义项键还原；卸 A→B 对剩余包重新裁决）。

**架构决策：pristine 存储 + 纯函数合并重算**（不 mutate 包，不记裁决历史）：

1. **pristine 存储**：每包按**作者原样**存于 `~/.diwen/private/<namespace>/`（建议 id、原始义项键、原始 lemma，**不做任何冲突改写**）。另存 `order.json` 记录导入顺序（序号递增）。
2. **确定性合并纯函数** `computeMergedPrivate(baseRoots, orderedPackages)`：
   - 按导入序 fold 各 pristine 包，逐概念/义项应用 §3 冲突规则：
     - id 越界/撞基础/lemma 撞基础/义项键撞基础 → 该包非法（导入时已拒，存储里不会有）。
     - 私有间 id 碰撞 → 分配空闲私有 id（按当前已合并占用动态分配）+ remap 该包内引用。
     - 私有间 lemma_zh/lemma_en 同名 → 共存。
     - 私有间义项键碰撞 → **后导入包覆盖先导入包**（按 order）。
     - 方案 B 语义全同 → 去重。
   - 输出合并后的私有概念/候选/增强视图（含动态 id 映射结果）。
   - **纯函数**：相同 (base, orderedPackages) 必得相同合并视图（确定性）。
3. **loadLexicon** = 基础 + `computeMergedPrivate(base, 按order排序的pristine包)`。
4. **import** = 校验（撞基础整包拒）→ 存 pristine 包目录 + 分配 order 序号 → 重算合并视图。
5. **uninstall** = 删除该 namespace 包目录 + 移除 order 条目 → **重算合并视图**。
   - 因合并是纯函数重算，移除 B 后 A 的被覆盖义项键**自动还原**（B 不再覆盖）；移除 A 后 B 对剩余 C,D,E **重新裁决**（id 可能重新分配、覆盖关系重算）。
   - **无需记裁决历史/无需逆向操作**——重算天然得到正确当前态。
6. **完美还原保证**：
   - 基础包永不参与改写（baseRootsHash 不变断言）。
   - 卸载某包后，其余包的合并视图 = 「仿佛该包从未导入」的确定性结果（因 pristine + 纯函数）。
   - 幂等：重复卸载 no-op；重导入同包恢复原 order 末尾（或保留原 order，可配）。

**为什么不用「记录裁决+逆向」**：逆向操作需精确记录每次 remap/覆盖并逆推，多包交错时极易出错且难验证。pristine+重算把「正确性」归约到「合并纯函数的确定性」，卸载只是减少输入重算，天然正确、易测（属性测试：卸任意包后视图==剩余包从头合并）。

**测试属性**（须验证）：
- 对任意包集合 {P1..Pn} 与任意卸载子集，`uninstall 后视图 === computeMergedPrivate(base, 剩余 pristine 按 order)`。
- 卸 B 后 A 的义项键还原；卸 A 后 B 不受损。
- 基础哈希全程不变。
- id 重映射引用一致性（candidates.concept 跟随）。