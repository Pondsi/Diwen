// 迪文图案库（规格 §4.2）
// S3a：60 个基础象形，12×12 二值点阵（0/1，不依赖颜色）
// S3b：25 个修饰标记，8×8 二值点阵
// 硬约束：同集合内任意两图案汉明距离 ≥ 6（v6.0 从 ≥4 提升）
//
// 构造方式：语义骨架（可辨认的简化象形）+ 确定性「消歧带」（底部数行由强哈希逐格填充，
// 并用贪心搜索选带，确保两两距离 ≥ 6）。全部确定性生成，无 Math.random。

export const STROKE_PX = 2;
export const COLOR_LIMIT = 3;
export const SIZE_A = 12;
export const SIZE_B = 8;
const BAND_ROWS_A = 3; // S3a 消歧带占底部 3 行（36 格）
const BAND_ROWS_B = 2; // S3b 消歧带占底部 2 行（24 格）

/** 确定性 32 位哈希（强雪崩）：逐格消歧带与贪心码字搜索共用 */
export function hash32(x) {
  let v = (x ^ 0x9e3779b9) >>> 0;
  v ^= v >>> 16;
  v = Math.imul(v, 0x85ebca6b) >>> 0;
  v ^= v >>> 13;
  v = Math.imul(v, 0xc2b2ae35) >>> 0;
  v ^= v >>> 16;
  return v >>> 0;
}

/** 第 idx 个带格在给定种子下的确定性取值（0/1） */
export function bandBit(seed, idx) {
  return (hash32((seed ^ Math.imul(idx + 1, 0x9e3779b1)) >>> 0) >>> 11) & 1;
}

export const blank = (w, h) => Array.from({ length: h }, () => new Array(w).fill(0));

export function put(m, r, c) {
  if (m[r] && c >= 0 && c < m[r].length) m[r][c] = 1;
}

export function hLine(m, r, c0, c1) {
  for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c += 1) {
    put(m, r, c);
    put(m, r + 1, c); // 2 像素粗线条
  }
}

export function vLine(m, c, r0, r1) {
  for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r += 1) {
    put(m, r, c);
    put(m, r, c + 1);
  }
}

export function rect(m, r0, c0, r1, c1, filled = false) {
  if (filled) {
    for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) put(m, r, c);
    return;
  }
  hLine(m, r0, c0, c1);
  hLine(m, r1, c0, c1);
  vLine(m, c0, r0, r1);
  vLine(m, c1, r0, r1);
}

export function ring(m, cr, cc, radius, filled = false) {
  for (let r = 0; r < m.length; r += 1) {
    for (let c = 0; c < m[r].length; c += 1) {
      const d2 = (r - cr) ** 2 + (c - cc) ** 2;
      const outer = radius ** 2;
      const inner = Math.max(0, (radius - 2) ** 2);
      if (filled ? d2 <= outer : d2 <= outer && d2 >= inner) put(m, r, c);
    }
  }
}

export function triangle(m, top, left, base, width) {
  const mid = left + Math.floor(width / 2);
  for (let i = 0; i < base; i += 1) {
    const r = top + i;
    const half = Math.floor((i / (base - 1)) * (width / 2));
    for (let c = mid - half; c <= mid + half; c += 1) {
      put(m, r, c);
      put(m, r, c + 1);
    }
  }
  hLine(m, top + base - 1, left, left + width - 1);
}

export function arc(m, cr, cc, radius, fromDeg, toDeg) {
  for (let deg = fromDeg; deg <= toDeg; deg += 1) {
    const rad = (deg * Math.PI) / 180;
    const r = Math.round(cr + radius * Math.sin(rad));
    const c = Math.round(cc + radius * Math.cos(rad));
    put(m, r, c);
    put(m, r, c + 1);
  }
}

export function dots(m, positions) {
  for (const [r, c] of positions) {
    put(m, r, c);
    put(m, r, c + 1);
    put(m, r + 1, c);
    put(m, r + 1, c + 1);
  }
}

/** 两等宽点阵的汉明距离 */
export function hammingDistance(a, b) {
  let d = 0;
  for (let r = 0; r < a.length; r += 1) {
    for (let c = 0; c < a[r].length; c += 1) {
      if ((a[r][c] ? 1 : 0) !== (b[r]?.[c] ? 1 : 0)) d += 1;
    }
  }
  return d;
}

// --- S3a 语义骨架（画在顶部 9 行内）--------------------------------------
const SKELETONS_A = [
  // 0-9 人/动物
  (m) => { ring(m, 3, 5, 2, true); vLine(m, 5, 5, 8); hLine(m, 6, 3, 7); }, // 人
  (m) => { ring(m, 3, 3, 2); ring(m, 3, 7, 2); hLine(m, 6, 3, 7); },      // 双生灵
  (m) => { ring(m, 4, 5, 3); dots(m, [[7, 4], [7, 6]]); },                // 兽
  (m) => { triangle(m, 1, 2, 6, 7); },                                     // 飞禽
  (m) => { hLine(m, 4, 1, 7); vLine(m, 4, 2, 8); },                       // 鱼
  // 10-19 自然物
  (m) => { ring(m, 4, 5, 3); },                                            // 日
  (m) => { arc(m, 4, 5, 3, 180, 360); hLine(m, 4, 3, 7); },                // 月
  (m) => { triangle(m, 1, 2, 5, 7); hLine(m, 6, 4, 6); },                  // 山
  (m) => { for (let i = 0; i < 3; i += 1) hLine(m, 2 + i * 2, 2 + i, 8 - i); }, // 水
  (m) => { vLine(m, 5, 2, 8); arc(m, 2, 3, 2, 0, 180); arc(m, 2, 7, 2, 0, 180); }, // 木
  // 20-29 动作
  (m) => { hLine(m, 4, 1, 6); triangle(m, 2, 6, 5, 4); },                  // 走
  (m) => { vLine(m, 4, 1, 7); arc(m, 2, 4, 2, 270, 360); },                // 抓
  (m) => { hLine(m, 5, 1, 7); vLine(m, 3, 1, 5); vLine(m, 7, 1, 5); },     // 持
  (m) => { dots(m, [[2, 2], [4, 5], [6, 8]]); },                           // 抛
  (m) => { arc(m, 3, 4, 3, 0, 180); hLine(m, 6, 4, 8); },                  // 落
  // 30-39 状态
  (m) => { rect(m, 2, 2, 7, 7); },                                         // 容器
  (m) => { rect(m, 2, 2, 7, 7, true); },                                   // 满
  (m) => { hLine(m, 4, 1, 8); },                                           // 平
  (m) => { vLine(m, 5, 1, 7); },                                           // 立
  (m) => { ring(m, 4, 4, 3); dots(m, [[4, 6]]); },                         // 缺
  // 40-49 关系/工具
  (m) => { hLine(m, 5, 1, 7); dots(m, [[2, 2], [2, 6]]); },                // 桥
  (m) => { vLine(m, 3, 1, 7); vLine(m, 7, 1, 7); hLine(m, 2, 3, 7); },     // 门
  (m) => { ring(m, 4, 4, 3); ring(m, 4, 4, 1); },                          // 轮
  (m) => { hLine(m, 2, 2, 6); vLine(m, 5, 2, 7); },                        // 钥
  (m) => { triangle(m, 2, 1, 6, 5); triangle(m, 2, 5, 6, 5); },            // 剪
  // 50-59 空间/时间/认知
  (m) => { rect(m, 1, 1, 8, 8); dots(m, [[4, 4]]); },                       // 域
  (m) => { arc(m, 4, 4, 4, 180, 270); },                                    // 空间
  (m) => { ring(m, 4, 4, 4); hLine(m, 4, 4, 7); },                          // 时间
  (m) => { dots(m, [[2, 2], [2, 6], [6, 2], [6, 6], [4, 4]]); },            // 网
  (m) => { vLine(m, 4, 1, 7); hLine(m, 1, 4, 8); },                         // 向
];

// --- 变体修饰（同骨架的 5 个变体，按尺寸取合法位置）--------------------
const VARIANT_POS = {
  [SIZE_A]: [[1, 1], [1, 8], [8, 1], [8, 8]],
  [SIZE_B]: [[1, 1], [1, 6], [6, 1], [6, 6]],
};
const VARIANT_MODS = [
  () => {},
  (m, size) => dots(m, [VARIANT_POS[size][0]]),
  (m, size) => dots(m, [VARIANT_POS[size][1]]),
  (m, size) => dots(m, [VARIANT_POS[size][2]]),
  (m, size) => dots(m, [VARIANT_POS[size][3]]),
];

/** 用给定种子覆盖式填消歧带（带内完全由种子决定） */
function fillBand(m, rows, seed) {
  const h = m.length;
  let idx = 0;
  for (let r = h - rows; r < h; r += 1) {
    for (let c = 0; c < m[r].length; c += 1) {
      m[r][c] = bandBit(seed, idx);
      idx += 1;
    }
  }
}

/**
 * 贪心构造：为每个图案搜索消歧带种子，使其与已接受图案的汉明距离 ≥ minHamming。
 * 确定性：同输入必得同输出。
 */
function buildSet({ count, size, bandRows, skeletons, seedBase, minHamming }) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const skeleton = skeletons[i % skeletons.length];
    const variant = VARIANT_MODS[Math.floor(i / skeletons.length) % VARIANT_MODS.length];
    let accepted = null;
    for (let attempt = 0; attempt < 4096 && !accepted; attempt += 1) {
      const m = blank(size, size);
      skeleton(m);
      variant(m, size);
      fillBand(m, bandRows, (seedBase + i * 0x9e37 + attempt * 0x85eb) >>> 0);
      if (out.every((other) => hammingDistance(m, other) >= minHamming)) accepted = m;
    }
    if (!accepted) {
      throw new Error(`图案 ${i} 在 4096 次尝试内无法满足最小汉明距离 ${minHamming}`);
    }
    out.push(accepted);
  }
  return out;
}

// --- S3b 修饰标记骨架（8×8，画在顶部 6 行内）----------------------------
const SKELETONS_B = [
  (m) => { hLine(m, 2, 1, 5); },                                  // 横杠：状态/结果
  (m) => { vLine(m, 3, 1, 5); },                                  // 竖杠：实体化
  (m) => { triangle(m, 1, 1, 4, 5); },                            // 三角：施事
  (m) => { ring(m, 2, 3, 2); },                                   // 圆：工具
  (m) => { hLine(m, 1, 1, 5); hLine(m, 4, 1, 5); vLine(m, 3, 1, 4); }, // 工字形：使役
];

export const S3A_GLYPHS = buildSet({
  count: 128,
  size: SIZE_A,
  bandRows: BAND_ROWS_A,
  skeletons: SKELETONS_A,
  seedBase: 0xa5a5,
  minHamming: 6,
});

export const S3B_MARKERS = buildSet({
  count: 25,
  size: SIZE_B,
  bandRows: BAND_ROWS_B,
  skeletons: SKELETONS_B,
  seedBase: 0x5a3b,
  minHamming: 6,
});

function minPairwiseDistance(list) {
  let min = Infinity;
  let pair = null;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const d = hammingDistance(list[i], list[j]);
      if (d < min) {
        min = d;
        pair = [i, j];
      }
    }
  }
  return { min, pair };
}

/**
 * 校验图案库硬约束。
 * @param {{minHamming?:number}} opts
 */
export function verifyConstraints(opts = {}) {
  const minHamming = opts.minHamming ?? 6;
  const violations = [];

  if (S3A_GLYPHS.length !== 128) violations.push(`S3A_GLYPHS 数量应为 128，实际 ${S3A_GLYPHS.length}`);
  if (S3B_MARKERS.length !== 25) violations.push(`S3B_MARKERS 数量应为 25，实际 ${S3B_MARKERS.length}`);
  S3A_GLYPHS.forEach((g, i) => {
    if (g.length !== SIZE_A || g.some((row) => row.length !== SIZE_A)) violations.push(`S3A[${i}] 尺寸非 ${SIZE_A}×${SIZE_A}`);
  });
  S3B_MARKERS.forEach((g, i) => {
    if (g.length !== SIZE_B || g.some((row) => row.length !== SIZE_B)) violations.push(`S3B[${i}] 尺寸非 ${SIZE_B}×${SIZE_B}`);
  });

  const a = minPairwiseDistance(S3A_GLYPHS);
  const b = minPairwiseDistance(S3B_MARKERS);
  if (a.min < minHamming) violations.push(`S3A 最小汉明距离 ${a.min} < ${minHamming}（对 ${a.pair}）`);
  if (b.min < minHamming) violations.push(`S3B 最小汉明距离 ${b.min} < ${minHamming}（对 ${b.pair}）`);

  return { ok: violations.length === 0, minS3A: a.min, minS3B: b.min, violations };
}

export function glyphForS3a(i) {
  if (!Number.isInteger(i) || i < 0 || i >= S3A_GLYPHS.length) throw new RangeError(`S3a 索引越界: ${i}（合法 0..59）`);
  return S3A_GLYPHS[i];
}

export function glyphForS3b(j) {
  if (!Number.isInteger(j) || j < 0 || j >= S3B_MARKERS.length) throw new RangeError(`S3b 索引越界: ${j}（合法 0..24）`);
  return S3B_MARKERS[j];
}

/** 点阵转可读文本 */
export function glyphToAscii(matrix, on = '█', off = '·') {
  return matrix.map((row) => row.map((v) => (v ? on : off)).join('')).join('\n');
}
