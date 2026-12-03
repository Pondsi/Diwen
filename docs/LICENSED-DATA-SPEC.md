# 授权数据规格书（给版权方 / 数据供应商）

> 本文件是《汉语大字典》《中华字海》等辞书授权谈判的**技术附件**。
> 谈判时可直接发给对方，让对方按此格式报价与交付。

## 1. 我们要什么（一句话）

只需**单字 → 释义正文**的对照表。不要例证、不要插图、不要字形图、不要索引结构。

## 2. 我方开出的三个硬条件（不满足则不导入）

导入脚本 `scripts/import-licensed-meanings.mjs` 会在读数据前先校验授权记录，以下三项任一不满足即拒绝执行：

| 字段 | 必须值 | 含义 |
|---|---|---|
| `commercialUse` | `true` | 允许商业使用（含 SaaS、本地部署、API 输出） |
| `derivativeAllowed` | `true` | 允许压缩、改写、结构化为机器可读数据 |
| `scope` | 非空字符串 | 授权标的范围（如「扩展B区 11,184 字单字释义」） |

## 3. 授权记录格式（`license-record.json`）

```json
{
  "holder": "四川辞书出版社有限公司",
  "licenseId": "SCS-2027-HYDZD-001",
  "effectiveDate": "2027-01-01",
  "expiresDate": "2037-12-31",
  "scope": "《汉语大字典》（第二版）单字释义正文，U+20000 及以后区段，约 11,184 字",
  "commercialUse": true,
  "derivativeAllowed": true,
  "redistributable": true,
  "attributionRequirement": "在产品 NOTICE 文件中注明「释义数据来源：四川辞书出版社《汉语大字典》（第二版）」",
  "territory": "全球",
  "exclusive": false,
  "recordSha256": "（由我方在收到正式授权书后填写，用于防篡改）"
}
```

字段说明：

| 字段 | 必填 | 说明 |
|---|---|---|
| `holder` | ✅ | 权利人全称 |
| `licenseId` | ✅ | 授权编号，我方会写进每条数据的 `licenseId` |
| `effectiveDate` | ✅ | 生效日（ISO 日期） |
| `expiresDate` | 建议 | 到期日；缺失视为永久 |
| `scope` | ✅ | 授权标的的文字描述，须与我们实际导入的字集一致 |
| `commercialUse` | ✅ | 必须 `true` |
| `derivativeAllowed` | ✅ | 必须 `true` |
| `redistributable` | 建议 | 是否可随软件包分发（我方发行形态是 npm 加密数据包） |
| `attributionRequirement` | 建议 | 署名要求原文，我方照此执行 |
| `territory` | 建议 | 地域范围 |
| `exclusive` | 建议 | 是否排他 |

## 4. 数据格式（`licensed.json`）

最简形式是二列表。三种均可：

**A. 数组**
```json
[
  { "char": "𠀓", "definition": "①同「斯」。②姓。" },
  { "char": "𠔻", "definition": "（释义正文）" }
]
```

**B. 带包装**
```json
{ "entries": [ { "char": "…", "definition": "…" } ] }
```

**C. 也可接受字段别名**
`char` 可写作 `head` / `headword`；`definition` 可写作 `meaningZh` / `gloss`。

**硬性要求：**

1. `char` 必须是**单个字符**（一个 Unicode 码位）。多字条目请拆开或忽略。
2. `definition` 非空。
3. 编码 UTF-8，无 BOM。
4. 释义内的例证、书证如含受版权保护的引文，请**预先剥离**——我们不需要，且不想承担转授权风险。

## 5. 我方如何导入（透明度）

```bash
# 1) 试运行，只看会填多少、填哪些
node scripts/import-licensed-meanings.mjs \
  --data licensed.json --license license-record.json --dry-run

# 2) 正式导入（自动备份 + SHA256 台账）
node scripts/import-licensed-meanings.mjs \
  --data licensed.json --license license-record.json --commit

# 3) 重跑报告与回归
node scripts/grounding-report.mjs && node tests/run-all.js
```

**导入行为承诺：**

- **只填缺口**。当前已有释义的字（43,700 字）**一字不动**，只填 11,300 个义阙字。
- 每条记录写入 `licenseId` / `grantedBy` / `importedAt`，可追溯到授权文件。
- 授权文件 SHA256 存进 `data/l0-zh-meanings.json` 的 `sources`，任何人可核验。
- 导入前自动备份原文件并写 SHA256 台账到 `tmp/mimo-p1-work/backup/`。

## 6. 导入后会怎样

| 指标 | 现在 | 补齐 11,184 字后 |
|---|---|---|
| 扩展区释义覆盖 | 60.45% | **100.00%** |
| 合并释义覆盖 | 79.45% | **100.00%** |
| 主表释义覆盖 | 99.57% | 99.57%（不变） |
| 语义锚点覆盖 | 100.00% | 100.00%（不变，义类/构形仍保留） |

注意：主表口径不变，因为缺的本就是扩展区生僻字。这笔授权的价值在**完备性**，不在提升主表指标。

## 7. 双方需要交换什么

| 我方提供 | 对方提供 |
|---|---|
| 本规格书 | 授权记录（第 3 节字段） |
| 目标字表（11,184 字的 Unicode 码位清单） | 按第 4 节格式的释义数据 |
| 产品说明与现有数据许可台账（`docs/ROUND238-STATUS.md` 第四节） | 署名要求的准确表述 |
| 导入后的核验报告（覆盖率变化、抽样比对） | 如需：数据使用情况回执 |

## 8. 目标字表怎么拿

```bash
node -e "const d=require('./data/l0-zh-meanings-ext.json');const G=new Set(['tier2b-structural','kangxi-pron-only']);console.log(d.chars.filter(c=>G.has(c.source)).map(c=>c.char+'\t'+c.cp+'\t'+(c.pinyin||'')).join('\n'))" > target-chars.tsv
```

输出为 TSV：字 / 码位 / 读音。可直接发给对方核对授权范围。
