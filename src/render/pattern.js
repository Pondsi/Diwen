// 每个槽位取值的确定性图案（8×8，S3a 为 12×12，S3b 为 8×8）
//
// 逆向解析的唯一依据：同一槽位内任意两个取值的图案汉明距离 ≥ 6，
// 因此"图 → 值"是精确查表（0 歧义），不需要阈值匹配。
import {
  blank, put, hLine, vLine, rect, ring, triangle, arc, dots,
  hash32, bandBit, hammingDistance,
  S3A_GLYPHS, S3B_MARKERS,
} from '../glyph/primitives.js';
import {
  S1, S2_VALUES, S4_VALUES, S5_VALUES, S6_VALUES, S7_VALUES,
  CELL_PX, S3A_MIN, S3A_MAX, S3B_MIN, S3B_MAX,
} from '../core/constants.js';

const SIZE = CELL_PX; // 8
const BAND_ROWS = 2; // 底部 2 行 = 消歧带（16 格）
const SHAPE_ROWS = SIZE - BAND_ROWS; // 6 行语义区

// --- 6×6 语义区形状掩码 -------------------------------------------------
function maskOf(kind) {
  const m = Array.from({ length: SHAPE_ROWS }, () => new Array(6).fill(0));
  for (let r = 0; r < SHAPE_ROWS; r += 1) {
    for (let c = 0; c < 6; c += 1) {
      if (kind === 'triangle') m[r][c] = c >= 2 - Math.floor(r * 0.45) && c <= 3 + Math.floor(r * 0.45) ? 1 : 0;
      else if (kind === 'circle') m[r][c] = (r - 2.5) ** 2 + (c - 2.5) ** 2 <= 7.6 ? 1 : 0;
      else m[r][c] = 1; // square
    }
  }
  return m;
}

const MASKS = {
  triangle: maskOf('triangle'),
  circle: maskOf('circle'),
  square: maskOf('square'),
};

const SHAPE_OF_ROLE = {
  C: 'triangle', L: 'triangle',
  S: 'circle', T: 'circle', V: 'circle', X: 'circle', N: 'circle',
  M: 'square', K: 'square',
};

const QUANTIFIER_FILL = ['A', 'O', 'I', 'E', 'U'];

function boundary(mask, r, c) {
  if (!mask[r]?.[c]) return false;
  return !mask[r - 1]?.[c] || !mask[r + 1]?.[c] || !mask[r]?.[c - 1] || !mask[r]?.[c + 1];
}

/** 把 6×6 掩码按填充模式画进 8×8 目标（左上对齐，列偏移 1） */
function paint(m, mask, fill, colOffset = 1) {
  for (let r = 0; r < mask.length; r += 1) {
    for (let c = 0; c < mask[r].length; c += 1) {
      if (!mask[r][c]) continue;
      let on = false;
      switch (fill) {
        case 'solid': on = true; break;
        case 'hollow': on = boundary(mask, r, c); break;
        case 'dotted': on = (r + c) % 2 === 0; break;
        case 'hatched': on = (r + c) % 3 === 0; break;
        case 'blank': on = r === 2 && c === 2; break;
        default: on = true;
      }
      if (on) put(m, r, c + colOffset);
    }
  }
}

// --- 各槽位语义骨架 -----------------------------------------------------
function drawS1(value) {
  const [role, quant] = String(value).split('_');
  const m = blank(SIZE, SIZE);
  paint(m, MASKS[SHAPE_OF_ROLE[role] ?? 'circle'], quant === 'A' ? 'solid' : quant === 'O' ? 'hollow' : quant === 'I' ? 'dotted' : quant === 'E' ? 'hatched' : 'blank');
  return m;
}

const S2_DRAW = {
  A: (m) => { hLine(m, 2, 1, 6); },
  E: (m) => { vLine(m, 3, 1, 5); },
  I: (m) => { for (let i = 0; i < 5; i += 1) put(m, 1 + i, 1 + i); put(m, 1, 6); put(m, 5, 2); },
  O: (m) => { rect(m, 1, 1, 4, 5); },
  U: (m) => { ring(m, 2, 3, 2); },
  Z: (m) => { hLine(m, 1, 2, 5); hLine(m, 3, 2, 5); },
  '?': (m) => { hLine(m, 1, 2, 4); vLine(m, 4, 1, 2); dots(m, [[5, 4]]); },
};

const S4_DRAW = {
  OBS: (m) => { ring(m, 2, 3, 2); dots(m, [[2, 3]]); },
  INF: (m) => { ring(m, 2, 3, 2); for (let i = 0; i < 4; i += 1) { put(m, 0, 0 + i); put(m, 4, 0 + i); } },
  REP: (m) => { arc(m, 3, 3, 3, 200, 340); arc(m, 4, 3, 2, 200, 340); },
  ITU: (m) => { hLine(m, 1, 1, 3); vLine(m, 4, 1, 2); dots(m, [[5, 3]]); },
  IMG: (m) => { for (let i = 0; i < 5; i += 1) { put(m, i, i); put(m, i, 5 - i); } },
  UNM: (m) => { dots(m, [[2, 2]]); },
};

const S5_DRAW = {
  LG: (m) => { dots(m, [[2, 3]]); },
  PS: (m) => { dots(m, [[1, 1], [1, 4], [4, 2]]); },
  ZS: (m) => { hLine(m, 1, 1, 5); hLine(m, 3, 1, 5); vLine(m, 2, 1, 3); vLine(m, 4, 1, 3); },
  PL: (m) => { dots(m, [[2, 1], [2, 4]]); hLine(m, 2, 2, 4); },
  PK: (m) => { dots(m, [[1, 1], [3, 4]]); for (let i = 0; i < 4; i += 1) put(m, 1 + i, 1 + i); },
  ZK: (m) => { rect(m, 1, 1, 4, 4); },
};

const S6_DRAW = {
  PRED: (m) => { hLine(m, 2, 1, 4); triangle(m, 1, 4, 4, 3); },
  ARG: (m) => { hLine(m, 2, 3, 6); triangle(m, 1, 1, 4, 3); },
  MOD: (m) => { rect(m, 1, 1, 4, 4); dots(m, [[2, 3]]); },
};

function drawS7(value) {
  const m = blank(SIZE, SIZE);
  const bars = { N: 1, S: 2, L: 3, G: 4, X: 5, Z: 0 }[value] ?? 1;
  hLine(m, 5, 1, 5);
  for (let i = 0; i < bars; i += 1) vLine(m, 1 + i, 5 - i, 5);
  return m;
}

const SLOT_DRAW = {
  S1: drawS1,
  S2: (v) => { const m = blank(SIZE, SIZE); (S2_DRAW[v] ?? S2_DRAW.A)(m); return m; },
  S4: (v) => { const m = blank(SIZE, SIZE); (S4_DRAW[v] ?? S4_DRAW.UNM)(m); return m; },
  S5: (v) => { const m = blank(SIZE, SIZE); (S5_DRAW[v] ?? S5_DRAW.LG)(m); return m; },
  S6: (v) => { const m = blank(SIZE, SIZE); (S6_DRAW[v] ?? S6_DRAW.PRED)(m); return m; },
  S7: drawS7,
};

export const SLOT_VALUES = {
  S1,
  S2: S2_VALUES,
  // 由常量推导，禁止硬编码：S3A 已放开到 149，S3b 到 24。
  S3a: Array.from({ length: S3A_MAX - S3A_MIN + 1 }, (_, i) => S3A_MIN + i),
  S3b: Array.from({ length: S3B_MAX - S3B_MIN + 1 }, (_, i) => S3B_MIN + i),
  S4: S4_VALUES,
  S5: S5_VALUES,
  S6: S6_VALUES,
  S7: S7_VALUES,
};

/** 底部消歧带（覆盖写入，完全由种子决定） */
function fillBand(m, seed) {
  let idx = 0;
  for (let r = SIZE - BAND_ROWS; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      m[r][c] = bandBit(seed, idx);
      idx += 1;
    }
  }
}

function buildSlotPatterns(values, drawFn, seedBase, minHamming) {
  const out = [];
  for (let i = 0; i < values.length; i += 1) {
    let accepted = null;
    for (let attempt = 0; attempt < 4096 && !accepted; attempt += 1) {
      const m = drawFn(values[i]);
      fillBand(m, (seedBase + i * 0x9e37 + attempt * 0x85eb) >>> 0);
      if (out.every((o) => hammingDistance(m, o) >= minHamming)) accepted = m;
    }
    if (!accepted) throw new Error(`槽位图案 ${i} 无法满足汉明距离 ≥ ${minHamming}`);
    out.push(accepted);
  }
  return out;
}

const SEEDS = { S1: 0x1111, S2: 0x2222, S4: 0x3333, S5: 0x4444, S6: 0x5555, S7: 0x6666 };

export const SLOT_PATTERNS = {
  S1: buildSlotPatterns(SLOT_VALUES.S1, SLOT_DRAW.S1, SEEDS.S1, 6),
  S2: buildSlotPatterns(SLOT_VALUES.S2, SLOT_DRAW.S2, SEEDS.S2, 6),
  S3a: S3A_GLYPHS,
  S3b: S3B_MARKERS,
  S4: buildSlotPatterns(SLOT_VALUES.S4, SLOT_DRAW.S4, SEEDS.S4, 6),
  S5: buildSlotPatterns(SLOT_VALUES.S5, SLOT_DRAW.S5, SEEDS.S5, 6),
  S6: buildSlotPatterns(SLOT_VALUES.S6, SLOT_DRAW.S6, SEEDS.S6, 6),
  S7: buildSlotPatterns(SLOT_VALUES.S7, SLOT_DRAW.S7, SEEDS.S7, 6),
};

/** 取某槽位某取值的图案 */
export function patternFor(slot, value) {
  const values = SLOT_VALUES[slot];
  if (!values) throw new Error(`未知槽位: ${slot}`);
  const idx = values.indexOf(value);
  if (idx < 0) throw new Error(`槽位 ${slot} 无取值: ${value}`);
  return SLOT_PATTERNS[slot][idx];
}

/** 精确反查：图案 → 取值（唯一匹配，否则 null） */
export function valueForPattern(slot, matrix) {
  const values = SLOT_VALUES[slot];
  const patterns = SLOT_PATTERNS[slot];
  if (!values || !patterns) throw new Error(`未知槽位: ${slot}`);
  for (let i = 0; i < patterns.length; i += 1) {
    if (hammingDistance(patterns[i], matrix) === 0) return values[i];
  }
  return null;
}

/** 最近邻反查（容错；仅用于人工核对，解码器不使用） */
export function nearestPattern(slot, matrix) {
  const values = SLOT_VALUES[slot];
  const patterns = SLOT_PATTERNS[slot];
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < patterns.length; i += 1) {
    const d = hammingDistance(patterns[i], matrix);
    if (d < bestD) { bestD = d; best = values[i]; }
  }
  return { value: best, distance: bestD };
}

/** 槽位内两两图案最小汉明距离 */
export function slotMinDistance(slot) {
  const list = SLOT_PATTERNS[slot];
  let min = Infinity;
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const d = hammingDistance(list[i], list[j]);
      if (d < min) min = d;
    }
  }
  return min;
}
