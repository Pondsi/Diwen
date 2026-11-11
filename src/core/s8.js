// S8 视觉校验格（§4.3）
// 仅存在于视觉层，不进入机器层 JSON。
// 生成方式：前 8 格的图案 ID 加权和取模 → 映射到 8×8 点阵列（确定性，无损可复现）。
import { S1, S2_VALUES, S3A_MAX, S3B_MAX, S4_VALUES, S5_VALUES, S6_VALUES, S7_VALUES, DATA_SLOTS, SLOT_TO_FIELD } from './constants.js';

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

/** 由前 8 格直接得到 S8 点阵 */
export function computeS8(slots) {
  return s8Matrix(s8Code(slots));
}

/** 校验给定点阵是否与前 8 格一致 */
export function verifyS8(matrix, slots) {
  const expected = computeS8(slots);
  if (!matrix || matrix.length !== S8_SIZE) return false;
  for (let r = 0; r < S8_SIZE; r += 1) {
    for (let c = 0; c < S8_SIZE; c += 1) {
      if ((matrix[r]?.[c] ? 1 : 0) !== expected[r][c]) return false;
    }
  }
  return true;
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
