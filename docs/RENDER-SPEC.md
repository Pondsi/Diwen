# 迪文（Diwen）v6.0 渲染规范

> 目标读者：需要用**其他语言/其他技术栈**独立实现迪文渲染与解析的第三方。
> 本文只描述 **可观察的几何、常量、图案与算法**，不依赖本仓库内部代码组织。
> 一致性要求：同输入必得同版面（逐字节确定性），且必须满足
> `render(decode(render(json))) === render(json)`（整幅 SVG 逐字节一致）。

- 文档格式标识：`diwen-doc/1`
- 实现版本：`6.0.0`

---

## 1. 术语

| 术语 | 含义 |
| --- | --- |
| 词（word） | 一个语义单元，机器层为对象 `{s1..s7}` |
| 格（cell） | 3×3 九宫格中的一格，绘制为 8×8 二值点阵 |
| 词块（block） | 一个词的 3×3 九宫格整体 |
| 文档 | `{reasoning, pragmatics?, words:[词...]}` |
| 外环 | 词块外侧的语用/置信/接地装饰，**不进入机器层 JSON** |
| S8 | 校验格，位于九宫格右下角，由 8 个数据格确定性计算 |

---

## 2. 坐标系与几何常量

单位均为 CSS px，坐标保留 2 位小数。原点在整幅画布左上角，x 向右、y 向下。

| 常量 | 值 | 说明 |
| --- | --- | --- |
| `CELL_SIZE` | 72 | 单个词块内一格的绘制边长 |
| `CELL_GAP` | 6 | 词块内相邻格间距 |
| `CORNER_SIZE` | 12 | 词块角标边长 |
| `OUTER_PAD` | 28 | 整幅画布四周内边距 |
| `WORD_GAP` | 28 | 相邻词块间距（列间、行间同值） |
| `MAX_COLUMNS` | 6 | 单行最多词块数 |
| `CELL_PX` | 8 | 每格点阵分辨率（8×8 二值） |
| `S3A_PX` | 12 | S3a 格图案分辨率（12×12 二值） |

派生量：

```
blockW = blockH = CELL_SIZE * 3 + CELL_GAP * 2      // 72*3 + 6*2 = 228
width  = OUTER_PAD*2 + columns*blockW + (columns-1)*WORD_GAP
height = OUTER_PAD*2 + rows*blockH   + (rows-1)*WORD_GAP
```

---

## 3. 九宫格布局

九宫格固定为 3 行 × 3 列，槽位位置如下（行、列均从 0 起）：

| | 列 0 | 列 1 | 列 2 |
| --- | --- | --- | --- |
| **行 0** | S1 | S2 | S4 |
| **行 1** | S6 | S3a | S5 |
| **行 2** | S7 | S3b | S8 |

- **阅读顺序**（同时也是校验与指纹的读取顺序）：
  `S1, S2, S4, S6, S3a, S5, S7, S3b, S8`
- **数据槽**（8 个）：`S1, S2, S3a, S3b, S4, S5, S6, S7`
- **校验槽**（1 个）：`S8`，位于 (row=2, col=1) 的右邻格 (row=2, col=2)
- 机器层字段映射：`S1→s1, S2→s2, S3a→s3a, S3b→s3b, S4→s4, S5→s5, S6→s6, S7→s7`

---

## 4. 图案集

### 4.1 通用结构

- 每个数据格绘制为 **8×8 二值点阵**；S3a 格为 **12×12**。
- 图案由两部分组成：
  1. **语义区**：顶部 6 行（S3a 为顶部 10 行）承载形状（三角/圆/方）等语义区分；
  2. **消歧带**：底部 2 行共 16 位，由槽位种子 `bandBit(seed, idx)` 确定性生成，用于把同形状的不同取值拉开距离。
- **反查是封闭集精确查表**，不是 OCR、不做阈值匹配：`图案 → 取值` 命中唯一项，未命中即 `null`。
- 同槽位内任意两个取值的图案汉明距离 **≥ 6**（`MIN_HAMMING = 6`）。
  最近邻反查仅用于人工核对，解码器禁止使用。

### 4.2 各槽位取值域

| 槽位 | 取值数 | 取值域 |
| --- | --- | --- |
| S1 | 45 | 9 类角色 × 5 变体：`{C,L,S,T,V,X,M,N,K} × {A,O,I,E,U}`，如 `C_A`、`S_O` |
| S2 | 7 | `A, E, I, O, U, Z, ?` |
| S3a | 60 | 整数 `0..59`（词根 A 分量） |
| S3b | 25 | 整数 `0..24`（词根 B 分量） |
| S4 | 6 | `OBS, INF, REP, ITU, IMG, UNM` |
| S5 | 6 | `LG, PS, ZS, PL, PK, ZK` |
| S6 | 3 | `PRED, ARG, MOD` |
| S7 | 7 | `N, S, L, G, X, Z, ?` |

S3a 与 S3b 合起来标识词根（60×25 = 1500 个组合），语义原语总数 `NSM_COUNT = 65`。

### 4.3 S8 校验格

- 由 8 个数据格按 `S8_ROW_SLOTS = [S1, S2, S4, S6, S3a, S5, S7, S3b]` 顺序确定性计算得出，绘制为 8×8 点阵（同 4.1 结构）。
- 槽位权重表在发音层与视觉层**双向一致**（同一槽位同一权重），权重缺失/重复/不一致均视为实现缺陷。
- 校验能力：任一数据格被改动即可检出，并能**定位到具体格（行列号）**。
- 局限（必须如实声明）：
  - 仅视觉校验，**不进入机器层 JSON**，不参与语义校验；
  - **非密码学强度**，不抗主动伪造；
  - 数据格与其校验行**同时被改**时无法区分（校验格本身被覆盖则失去参照）。

### 4.4 参照常量（机器可校验）

以下 JSON 块由测试直接与实现逐项比对，第三方实现也必须与本表一致：

```json
{
  "format": "diwen-doc/1",
  "version": "6.0.0",
  "cellSize": 72,
  "cellGap": 6,
  "cornerSize": 12,
  "outerPad": 28,
  "wordGap": 28,
  "maxColumns": 6,
  "cellPx": 8,
  "s3aPx": 12,
  "minHamming": 6,
  "nsmCount": 65,
  "s3aMax": 149,
  "s3bMax": 24,
  "s1Count": 45,
  "readingOrder": ["S1", "S2", "S4", "S6", "S3a", "S5", "S7", "S3b", "S8"],
  "dataSlots": ["S1", "S2", "S3a", "S3b", "S4", "S5", "S6", "S7"],
  "gridLayout": [["S1", "S2", "S4"], ["S6", "S3a", "S5"], ["S7", "S3b", "S8"]],
  "s8RowSlots": ["S1", "S2", "S4", "S6", "S3a", "S5", "S7", "S3b"],
  "slotValues": {
    "S2": ["A", "E", "I", "O", "U", "Z", "?"],
    "S4": ["OBS", "INF", "REP", "ITU", "IMG", "UNM"],
    "S5": ["LG", "PS", "ZS", "PL", "PK", "ZK"],
    "S6": ["PRED", "ARG", "MOD"],
    "S7": ["N", "S", "L", "G", "X", "Z", "?"]
  },
  "outerGroundBits": 32,
  "forceLevels": 5,
  "confidenceTickCount": 20,
  "confidenceTickStep": 0.05
}
```

---

## 5. 外环

外环是词块外侧的装饰层，承载**语用、置信、接地**三类信息，全部可由几何形状独立重建。

### 5.1 语用类与语力

- 语用类（pragmatics.class）：`ASSERTIVE`（断言）、`DIRECTIVE`（指令）、`COMMISSIVE`（承诺）、`EXPRESSIVE`（表达）、`DECLARATION`（宣告）。
- 语力（force）规范化为 5 级，同义词需按表归一：

| 级别 | 标签 | 可接受同义词 |
| --- | --- | --- |
| 0 | NONE | none, zero, 无, 0 |
| 1 | LOW | low, weak, mild, 低, 弱, 1 |
| 2 | MEDIUM | medium, mid, moderate, normal, default, 中, 中等, 2 |
| 3 | HIGH | high, strong, firm, 高, 强, 3 |
| 4 | MAX | max, maximum, total, absolute, very_high, highest, 极高, 最强, 4 |

未知取值一律按 `MEDIUM`（级别 2）处理，不得报错中断渲染。

### 5.2 置信区间

- 输入：`confidence: {lower, upper}`，均在 `[0,1]`。
- 输出：一对刻度（tick），`tick = round(value / 0.05)`，取值范围 `0..20`，共 21 个刻度位。
- 缺省（无 `confidence`）时不绘制置信标记，解析侧得到 `null`。

### 5.3 接地指纹

- 输入：`grounding_id`（任意字符串，全串只存在于机器层）。
- 外环只存 **32 位指纹**：`fnv1a32(grounding_id)`，以 32 个点位的二值序列绘制。
- 恢复规则：外环只能恢复「是否存在接地 + 32 位指纹」，**不可逆推原串**。
- 核对方式：实现方用同一 `fnv1a32` 对候选串重算指纹，与解析值比对。

### 5.4 外环与机器层的关系

- 外环字段**不写回**机器层 JSON（`confidence`/`grounding_id` 由机器层提供，渲染时外化）。
- 外环解析基于本实现写入的结构化标记；同时保留几何量（边数、刻度位置），因此第三方只靠形状也能重建主要字段。

---

## 6. 版面算法（多词文档）

输入：`doc.words`（长度 n ≥ 1）与可选 `columns` 或 `maxWidth`（二者互斥，同时给出即报错）。

```
blockW = blockH = CELL_SIZE*3 + CELL_GAP*2 = 228

if maxWidth 给定:
    columnsWanted = floor((maxWidth - OUTER_PAD*2 + WORD_GAP) / (blockW + WORD_GAP))
else if columns 给定:
    columnsWanted = columns
else:
    columnsWanted = min(n, 4)            // 默认每行最多 4 块

columns = max(1, min(columnsWanted, MAX_COLUMNS, n))
rows    = ceil(n / columns)

width  = OUTER_PAD*2 + columns*blockW + (columns-1)*WORD_GAP
height = OUTER_PAD*2 + rows*blockH    + (rows-1)*WORD_GAP

fits = (maxWidth 未给) ? true : (width <= maxWidth)
```

词块定位（第 `i` 个词，0 起）：

```
col = i % columns
row = floor(i / columns)
x   = OUTER_PAD + col * (blockW + WORD_GAP)
y   = OUTER_PAD + row * (blockH + WORD_GAP)
```

规则：

- `maxWidth` 放不下一块时，`columns` 仍为 1，并置 `layout.fits = false`（不缩小、不裁剪、不抛错）。
- `columns`/`maxWidth` 只影响版面，不影响图案与语义编码，因此**同一文档的任意版面都能解回同一机器层 JSON**。
- 版面是纯算术、无随机、无时间依赖；同一输入任意次渲染必须逐字节一致。

---

## 7. 逆向解析

1. **单词**：3×3 点阵 → 逐格 `图案 → 取值`（精确查表）→ `{s1..s7}`，并用 S8 校验。
2. **文档**：`{layout, words:[{cells}|3×3...]}` 或 `flattenDocument` 产物 → 逐词还原 → `{reasoning, words}`；外环若存在则回填 `pragmatics` 与接地指纹（仅指纹）。
3. 任何一格查表未命中，即返回失败并给出**格的行列号**与槽位名，不做"最接近"猜测。

不变式（实现方自检必须覆盖）：

```
render(decode(render(json))) === render(json)     // 整幅 SVG 逐字节一致
decode(render(json)) ≡ json 的语义等价（words 逐字段）
```

---

## 8. 分块与几何切块

- 整幅 SVG 中每个词块是独立的 `<g class="word">` 分组，带有词序与词块矩形信息。
- 几何切块：按 `blockW/blockH` 与 `WORD_GAP` 网格从画布中切出词块矩形；允许由标注反推 `cell`/`gap`（`inferCellSize`）。
- 切块结果用于：批量解码、裁剪导出、局部重渲染。切块只依赖几何，不依赖颜色。

---

## 9. 实现检查清单

第三方实现完成后，至少应通过以下检查：

1. 九宫格槽位位置、阅读顺序、数据槽/校验槽划分与第 3 节一致。
2. 同槽位图案两两汉明距离 ≥ 6；反查唯一且无阈值。
3. S8 能检出单格篡改并定位到格；权重表与发音层一致。
4. 版面公式与第 6 节逐项一致（含 `fits=false` 行为）。
5. 外环语力 5 级归一、置信 21 刻度、接地 32 位指纹。
6. `render(decode(render(json)))` 逐字节一致。
7. 常量块（4.4）与实现逐项相等。

---

## 10. 已知限制

- 版面支持按宽度自动换行，但**未实现分页与跨页词块连续标注**。
- S8 仅视觉校验，非密码学强度；数据格与校验格同时被改无法区分。
- 外环只存 32 位指纹（可核验、不可逆推），全串必须由机器层提供。
- 图案反查是封闭集查表，不支持手绘/失真图案的容错识别。

---

## 11. v7 格式：概念码文档（`diwen-code/1`）

v1（`diwen-doc/1`）用九宫格装七个数据槽 + S8，一个词一块。v7 是并列的新格式：
一个词只携带一个 **20 位概念编号**，把编号直接铺成点阵。两套格式互不替代，
v1 文档不需要迁移，`src/render/index.js` 保持不变；v7 实现在 `src/render/v7.js`。

### 11.1 编号与码字

- 概念空间 `ROOT_SPACE = 2^20 = 1,048,576`，编号 `0 .. 1048575`。
- `CODE_S3A = 12`：高 12 位，用 **12×12 重复码**承载（每 bit 占 12 格）。
- `CODE_S3B = 8`：低 8 位，用 **8×8 重复码**承载（每 bit 占 8 格）。
- 解码按每格多数表决，得到 12 + 8 位后合成编号；单块内翻转不超过半数仍可正确解码。

### 11.2 几何常量

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `V7_CELL_PX` | 8 | 单 bit 格显示边长（px） |
| `V7_CELL_GAP` | 2 | 格间距（px） |
| `V7_BLOCK_GAP` | 24 | 词块间距（px） |
| `V7_OUTER_PAD` | 24 | 外环留白（px） |
| `V7_MAX_COLUMNS` | 8 | 单行最多词块数 |
| `V7_BLOCK_W` / `V7_BLOCK_H` | 118 / 118 | 12 格主块边长（正方形） |

主块（S3a）在上，附属块（S3b）紧贴主块下方，两者水平左对齐。

### 11.3 版面公式

对 `n` 个概念、列数 `columns = min(maxColumns, max(1, n))`、`rows = ceil(n / columns)`：

```
width  = V7_OUTER_PAD*2 + columns*V7_BLOCK_W + (columns-1)*V7_BLOCK_GAP
height = V7_OUTER_PAD*2 + rows*V7_BLOCK_H    + (rows-1)*V7_BLOCK_GAP
x(i)   = V7_OUTER_PAD + (i % columns)     * (V7_BLOCK_W + V7_BLOCK_GAP)
y(i)   = V7_OUTER_PAD + floor(i/columns)  * (V7_BLOCK_H + V7_BLOCK_GAP)
```

纯算术、无随机量，同一输入必得同一版面。

### 11.4 SVG 与分组

- 每词一个 `<g class="concept" data-index data-x data-y>`，内部只为置 1 的 bit 输出 `<rect>`。
- `<metadata>` 记录 `generator/version/format/columns/words`。
- 同一文档两次渲染**逐字节一致**；换配色只改 `fill`，不影响几何与解码。

### 11.5 不变式与容错

- `v7RoundTrip(doc).ok === true`：渲染后解码得到原概念列表，`correctedCells === 0`。
- 单块翻一格仍解回原编号；翻过半数会解错，这是重复码的已知上限（与 v1 的 S8 限制同源）。
- 空 `concepts`、越界 id、非整数 id 一律在入口抛错，不进入渲染。

### 11.6 实现检查清单（v7）

1. `V7_DOC_FORMAT === 'diwen-code/1'`。
2. S3a 块 12×12、S3b 块 8×8，主块在上、附属块在下。
3. 版面公式与 11.3 逐项一致。
4. 同文档渲染两次逐字节一致。
5. 单概念与多概念往返均无损。
6. v1 渲染产物不受 v7 实现影响。
