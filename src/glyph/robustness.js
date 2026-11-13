// 图案鲁棒性：低分辨率与噪点/低对比下的可读性实测。
//
// 需求（§九 #3）要求"低分辨率与色盲测试"。图案是单色位图，
// 因此色觉类型不影响；真正影响可读性的是**采样分辨率**与**像素翻转**。
// 本模块用确定性降采样与确定性扰动，量化"降级后还能不能查回原值"。

import { SLOT_PATTERNS, SLOT_VALUES } from '../render/pattern.js';
import { hammingDistance } from './primitives.js';

/** 块平均降采样：factor=2 → 8×8 变 4×4；factor=4 → 2×2 */
export function downsample(matrix, factor) {
  if (factor === 1) return matrix.map((row) => row.slice());
  const n = matrix.length;
  const outN = Math.floor(n / factor);
  const out = Array.from({ length: outN }, () => new Array(outN).fill(0));
  for (let r = 0; r < outN; r += 1) {
    for (let c = 0; c < outN; c += 1) {
      let sum = 0;
      for (let dr = 0; dr < factor; dr += 1) {
        for (let dc = 0; dc < factor; dc += 1) sum += matrix[r * factor + dr][c * factor + dc] ? 1 : 0;
      }
      out[r][c] = sum * 2 >= factor * factor ? 1 : 0;
    }
  }
  return out;
}

/** 确定性像素扰动：按线性同余挑 ratio*n*n 个格子翻转 */
export function perturb(matrix, flips, seed = 1) {
  const out = matrix.map((row) => row.slice());
  const n = out.length;
  let x = seed >>> 0;
  for (let k = 0; k < flips; k += 1) {
    x = (x * 1664525 + 1013904223) >>> 0;
    const r = x % n;
    x = (x * 1664525 + 1013904223) >>> 0;
    const c = x % n;
    out[r][c] = out[r][c] ? 0 : 1;
  }
  return out;
}

function nearestInSlots(slot, matrix, factor) {
  const patterns = SLOT_PATTERNS[slot];
  const values = SLOT_VALUES[slot];
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < patterns.length; i += 1) {
    const d = hammingDistance(downsample(patterns[i], factor), matrix);
    if (d < bestD) { bestD = d; best = values[i]; }
  }
  return { value: best, distance: bestD };
}

/**
 * 单槽位、单条件的准确率。
 * @param {string} slot
 * @param {{factor?:number, flips?:number, seed?:number}} cond
 */
export function slotAccuracy(slot, cond = {}) {
  const factor = cond.factor ?? 1;
  const flips = cond.flips ?? 0;
  const seed = cond.seed ?? 1;
  const patterns = SLOT_PATTERNS[slot];
  const values = SLOT_VALUES[slot];
  let correct = 0;
  const misses = [];
  for (let i = 0; i < patterns.length; i += 1) {
    const input = perturb(downsample(patterns[i], factor), flips, seed + i);
    const got = nearestInSlots(slot, input, factor);
    if (got.value === values[i]) correct += 1;
    else misses.push({ value: values[i], got: got.value, distance: got.distance });
  }
  return { slot, factor, flips, total: patterns.length, correct, accuracy: Number((correct / patterns.length).toFixed(4)), misses };
}

export const ROBUST_SLOTS = Object.freeze(['S1', 'S2', 'S3a', 'S3b', 'S4', 'S5', 'S6', 'S7']);

/** 全槽位矩阵：分辨率 × 噪点 */
export function robustnessMatrix(options = {}) {
  const factors = options.factors ?? [1, 2, 4];
  const flips = options.flips ?? [0, 1, 2];
  const rows = [];
  for (const slot of ROBUST_SLOTS) {
    for (const factor of factors) {
      for (const f of flips) {
        rows.push(slotAccuracy(slot, { factor, flips: f }));
      }
    }
  }
  return rows;
}
