// S8 视觉校验格（§4.3）
// 仅存在于视觉层，不进入机器层 JSON。
// 生成方式：前 8 格的图案 ID 加权和取模 → 映射到 8×8 点阵列（确定性，无损可复现）。
import { S1, S2_VALUES, S3A_MAX, S3A_VISUAL_MAX, S3B_MAX, S4_VALUES, S5_VALUES, S6_VALUES, S7_VALUES, DATA_SLOTS, SLOT_TO_FIELD } from './constants.js';

/** 把 JSON 字段写法（s1/s2/...）归一化为槽位写法（S1/S2/...） */
export function normalizeSlots(input) {
  const out = {};
  for (const slot of DATA_SLOTS) {
    const field = SLOT_TO_FIELD[slot];
    out[slot] = input?.[slot] !== undefined ? input[slot] : input?.[field];
  }
  return out;
}

/** 各槽位权重（互质组合，降低不同槽位互相抵消的概率） */
export const S8_WEIGHTS = {
  S1: 1,
  S2: 3,
  S4: 5,
  S6: 7,
  S3a: 11,
  S5: 13,
  S7: 17,
  S3b: 19,
};

export const S8_MODULUS = 4096;
export const S8_SIZE = 8;

/** 槽位取值 → 稳定整数图案 ID */
export function slotPatternId(slot, value) {
  switch (slot) {
    case 'S1': return S1.indexOf(value);
    case 'S2': return S2_VALUES.indexOf(value);
    case 'S4': return S4_VALUES.indexOf(value);
    case 'S5': return S5_VALUES.indexOf(value);
    case 'S6': return S6_VALUES.indexOf(value);
    case 'S7': return S7_VALUES.indexOf(value);
    case 'S3a': return Number(value);
    case 'S3b': return Number(value);
    default: return -1;
  }
}

/**
 * 计算 S8 校验码。
 * @param {Record<string, string|number>} slots 需含 S1,S2,S4,S6,S3a,S5,S7,S3b
 * @returns {number} 0 .. S8_MODULUS-1
 */
export function s8Code(rawSlots) {
  const slots = normalizeSlots(rawSlots);
  let sum = 0;
  for (const [slot, weight] of Object.entries(S8_WEIGHTS)) {
    const id = slotPatternId(slot, slots[slot]);
    if (id < 0) throw new Error(`S8: 槽位 ${slot} 取值非法 (${slots[slot]})`);
    sum += weight * (id + 1); // +1 使 0 值也参与贡献，避免零权重抵消
  }
  return sum % S8_MODULUS;
}

/**
 * 校验码 → 8×8 点阵（1 = 有点）
 * 使用确定性 LCG，点数恒为 5—7 个，保证任意两码的汉明距离期望足够大。
 */
export function s8Matrix(code) {
  let state = (code * 2654435761 + 1013904223) >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state >>> 16;
  };
  const cellCount = S8_SIZE * S8_SIZE;
  const dotCount = 5 + (code % 3); // 5..7
  const picked = new Set();
  let guard = 0;
  while (picked.size < dotCount && guard < 200) {
    picked.add(next() % cellCount);
    guard += 1;
  }
  const matrix = Array.from({ length: S8_SIZE }, () => new Array(S8_SIZE).fill(0));
  for (const p of picked) matrix[Math.floor(p / S8_SIZE)][p % S8_SIZE] = 1;
  return matrix;
}

/** S8 第 r 行对应哪个数据槽（行序=权重顺序，便于人工核对） */
export const S8_ROW_SLOTS = ['S1', 'S2', 'S4', 'S6', 'S3a', 'S5', 'S7', 'S3b'];

/** 整数二进制中 1 的个数 */
export function popcount(n) {
  let x = n >>> 0;
  let c = 0;
  while (x > 0) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

/** 槽位名 → 行内扰乱种子（固定常数，只影响视觉分布，不影响可逆性） */
export function s8SlotSeed(slot) {
  const i = S8_ROW_SLOTS.indexOf(slot);
  return (i < 0 ? 0 : i) * 7 + 3;
}

/** 序号 → 6 位扰乱码（乘奇数 + 模 64 是双射，再加固定偏移；保证同槽内不碰撞） */
export function s8ScrambleId(slot, id) {
  return ((id * 37 + s8SlotSeed(slot)) & 0x3f);
}

/**
 * 槽位取值 → 8 位签名（S8 的一行）。
 * 低 6 位 = 该值在本槽取值表序号的 6 位双射扰乱码；
 * 第 6 位 = 低 6 位 code 与岸位 half 的合并偶校验；第 7 位 = 岸位（0 = 序号 0..63，1 = 序号 64..127）。
 * 岸位使每槽可容纳 128 个取值（v6.1 扩码本：S3a 0..127 × S3b 0..24 = 3200 ≥ 3000 概念）。
 * 校验必须含岸位：否则单独翻转 bit7 会解成另一合法值（v^64），把校验格涂抹误判成数据格篡改。
 * 含岸位后 128 个签名构成 [8,7] 偶校验码，两两汉明距离 ≥ 2，任意单比特涂抹必被检出并判 S8_ROW。
 * 对序号 0..63 的旧签名完全向后兼容（岸位 0，合并校验退化为原低 6 位偶校验）。
 * 同一槽内不同取值的签名必然不同 → 单格改动一定能被检出并定位到行。
 */
export function s8SlotSignature(slot, value) {
  const values = S8_SLOT_VALUES[slot];
  if (!values) return null;
  const id = values.indexOf(value);
  if (id < 0 || id > 0x7f) return null;
  const half = id >= 0x40 ? 1 : 0;
  const code = s8ScrambleId(slot, id - half * 0x40);
  return code | (((popcount(code) + half) & 1) << 6) | (half << 7);
}

/** 8 位签名 → 槽位取值；偶校验不对、序号越界则返回 null */
export function s8SignatureValue(slot, sig) {
  const values = S8_SLOT_VALUES[slot];
  if (!values || !Number.isInteger(sig) || sig < 0 || sig > 0xff) return null;
  const code = sig & 0x3f;
  const half = (sig >> 7) & 1;
  if (((sig >> 6) & 1) !== ((popcount(code) + half) & 1)) return null;
  const limit = Math.min(values.length, 128);
  for (let i = 0; i < limit; i += 1) {
    if (s8SlotSignature(slot, values[i]) === sig) return values[i];
  }
  return null;
}

/** 8 个数据槽 → 8 行签名（每槽一行，行序 S8_ROW_SLOTS） */
export function s8RowsOf(rawSlots) {
  const slots = normalizeSlots(rawSlots);
  return S8_ROW_SLOTS.map((slot) => {
    const sig = s8SlotSignature(slot, slots[slot]);
    if (sig === null) throw new Error(`S8: 槽位 ${slot} 取值非法 (${slots[slot]})`);
    return sig;
  });
}

/** 行签名 → 8×8 点阵（每行高位在左） */
export function s8MatrixFromRows(rows) {
  return rows.map((row) => {
    const bits = new Array(S8_SIZE);
    for (let c = 0; c < S8_SIZE; c += 1) bits[c] = (row >> (S8_SIZE - 1 - c)) & 1;
    return bits;
  });
}

/** 8×8 点阵 → 8 行签名 */
export function s8RowsFromMatrix(matrix) {
  const rows = [];
  for (let r = 0; r < S8_SIZE; r += 1) {
    let byte = 0;
    for (let c = 0; c < S8_SIZE; c += 1) byte = (byte << 1) | (matrix?.[r]?.[c] ? 1 : 0);
    rows.push(byte);
  }
  return rows;
}

/**
 * 由前 8 格得到 S8 点阵。
 * 每格占一行：本格取值一变，对应行必然变 → 8/8 数据格都参与校验，且可定位到具体格。
 */
export function computeS8(slots) {
  return s8MatrixFromRows(s8RowsOf(slots));
}

/** 校验给定点阵是否与前 8 格一致 */
export function verifyS8(matrix, slots) {
  if (!matrix || matrix.length !== S8_SIZE) return false;
  return hamming(computeS8(slots), matrix) === 0;
}

/** 数据槽 → 合法取值全集（供单格篡改定位枚举，S8 自身不在内） */
export const S8_SLOT_VALUES = {
  S1,
  S2: S2_VALUES,
  S3a: Array.from({ length: Math.min(S3A_MAX + 1, S3A_VISUAL_MAX + 1) }, (_, i) => i),
  S3b: Array.from({ length: S3B_MAX + 1 }, (_, i) => i),
  S4: S4_VALUES,
  S5: S5_VALUES,
  S6: S6_VALUES,
  S7: S7_VALUES,
};

/**
 * 校验格比对 + 逐格篡改定位。
 * S8 每行是某一个数据槽取值的签名，所以：
 *   行与数据格一致 → 这格干净；
 *   行能解出另一个合法取值 → 数据格被改（行上的值即推断原值）；
 *   行自己校验不过/保留位不对/解不出合法值 → 是 S8 行本身被涂抹，该数据格没被改。
 * 多格同时被改也能逐行报出来（不再像旧版加权和那样会互相混淆）。
 * @param {Record<string, string|number>} rawSlots 解出来的 8 个数据槽（观测值）
 * @param {Array<Array<number>>} actualMatrix 图上观测到的 S8 点阵
 * @returns {{ok:boolean, reason:string, culprits:Array<object>, rows:number[], expected:Array<Array<number>>|null}}
 *   reason: CLEAN | DATA_CELL 单格被改 | MULTI_DATA_CELL 多格被改 |
 *   S8_ROW 校验格本身被涂抹 | MIXED 两者都有 | SHAPE 结构/取值非法
 */
export function localizeS8(rawSlots, actualMatrix) {
  if (!actualMatrix || actualMatrix.length !== S8_SIZE) {
    return { ok: false, reason: 'SHAPE', culprits: [], rows: [], expected: null };
  }
  const slots = normalizeSlots(rawSlots);
  let expected;
  let expectRows;
  try {
    expected = computeS8(slots);
    expectRows = s8RowsOf(slots);
  } catch (err) {
    return {
      ok: false, reason: 'SHAPE', culprits: [{ row: -1, slot: null, kind: 'SHAPE', message: String(err?.message || err) }], rows: [], expected: null,
    };
  }
  const rows = s8RowsFromMatrix(actualMatrix);
  const culprits = [];
  for (let r = 0; r < S8_SIZE; r += 1) {
    if (rows[r] === expectRows[r]) continue;
    const slot = S8_ROW_SLOTS[r];
    const claimed = s8SignatureValue(slot, rows[r]);
    if (claimed !== null && claimed !== slots[slot]) {
      culprits.push({ row: r, slot, kind: 'DATA_CELL', observed: slots[slot], value: claimed });
    } else {
      culprits.push({ row: r, slot, kind: 'S8_ROW', observed: slots[slot], value: null });
    }
  }
  if (culprits.length === 0) {
    return { ok: true, reason: 'CLEAN', culprits, rows, expected };
  }
  const kinds = new Set(culprits.map((c) => c.kind));
  let reason = 'DATA_CELL';
  if (kinds.size > 1) reason = 'MIXED';
  else if (kinds.has('S8_ROW')) reason = 'S8_ROW';
  else if (culprits.length > 1) reason = 'MULTI_DATA_CELL';
  return { ok: false, reason, culprits, rows, expected };
}

/** 两矩阵汉明距离 */
export function hamming(a, b) {
  let d = 0;
  for (let r = 0; r < a.length; r += 1) {
    for (let c = 0; c < a[r].length; c += 1) {
      if ((a[r][c] ? 1 : 0) !== (b[r]?.[c] ? 1 : 0)) d += 1;
    }
  }
  return d;
}
