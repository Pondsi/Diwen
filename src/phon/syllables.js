// ============================================================================
// 迪文（Diwen）发音层：音节映射（28 严格 CV 音节）
//
// 规格来源：迪文完整设计 v6.0.md §五（发音层，已冻结）
//   - 辅音 7（外层）x 元音 4（内层）= 28 音节
//   - 唯一合法形态：/^[mknjswp][iuao]$/
//   - 槽位 -> 音节采用确定性加权哈希（无随机、无状态、同音字允许）
//
// 本模块为纯函数集合：无随机性、无副作用、不读写外部状态。
// ============================================================================

import { SYLLABLES, CONSONANTS, VOWELS, PRAGMATIC_CLASSES } from '../core/constants.js';

export { SYLLABLES };

// ---------------------------------------------------------------------------
// 槽位常量与权重（权重取自槽位在 9 格布局中的位置与语义重要性）
// ---------------------------------------------------------------------------

/** 参与发音计算的槽位（S8 为流式占位，不进录音节；S2 亦不参与音节定位） */
export const SYLLABLE_SLOTS = ['S1', 'S2', 'S4', 'S6', 'S3a', 'S5', 'S7', 'S3b'];

/** 固定权重表：顺序固定、值固定，保证跨进程/跨平台完全一致 */
export const SLOT_WEIGHTS = {
  S1: 1,
  S2: 3,
  S4: 5,
  S6: 7,
  S3a: 11,
  S5: 13,
  S7: 17,
  S3b: 19,
};

/** FNV-1a 32 位偏移基数与质数 */
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** 合法音节正则（严格：7 辅音 x 4 元音，小写、定长 2） */
export const SYLLABLE_RE = /^[mknjswp][iuao]$/;

// ---------------------------------------------------------------------------
// 内部工具
// ---------------------------------------------------------------------------

/**
 * 把任意槽位值规范化为确定字符串。
 * 约定：null/undefined -> ''；数字 -> 十进制字符串；其余 -> trim 后的 String。
 * 不做大小写折叠，避免把语义上不同的值混为一谈。
 * @param {unknown} value
 * @returns {string}
 */
function canonValue(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value).trim();
}

/** 32 位循环左移（避免依赖平台无关的 >> 对有符号数的行为） */
function rotl32(x, n) {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

/**
 * 加权 FNV-1a 哈希：按 SYLLABLE_SLOTS 固定顺序，
 * 先混入该槽位权重字节，再逐字符混入该槽位规范化后的值（字符码乘以权重）。
 * @param {object} slots
 * @returns {number} 无符号 32 位整数
 */
function weightedHash(slots) {
  const src = slots && typeof slots === 'object' ? slots : {};
  let h = FNV_OFFSET_BASIS >>> 0;

  for (const slot of SYLLABLE_SLOTS) {
    const weight = SLOT_WEIGHTS[slot];
    // 分隔标记：权重本身入哈希，使同一值出现在不同槽位得到不同结果
    h ^= weight & 0xff;
    h = Math.imul(h, FNV_PRIME) >>> 0;

    const text = canonValue(src[slot]);
    for (let i = 0; i < text.length; i += 1) {
      const mixed = (text.charCodeAt(i) * weight) >>> 0;
      h ^= mixed & 0xff;
      h = Math.imul(h, FNV_PRIME) >>> 0;
      h ^= (mixed >>> 8) & 0xff;
      h = Math.imul(h, FNV_PRIME) >>> 0;
    }
    // 值长度入哈希，避免前缀相同的值碰撞（如 '1' 与 ''）
    h ^= text.length & 0xff;
    h = Math.imul(h, FNV_PRIME) >>> 0;
  }

  return h >>> 0;
}

/** 32 位雪崩混合，改善取模前的低位分布 */
function avalanche(h) {
  let x = h >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  x = rotl32(x, 0); // 保持无符号语义
  return x >>> 0;
}

// ---------------------------------------------------------------------------
// 公开 API
// ---------------------------------------------------------------------------

/**
 * 把槽位对象规范化成稳定字符串键。
 * 固定顺序、固定标记、缺失槽位一律以空值占位，保证同一输入恒得同一键。
 * @param {object} slots 含 S1,S2,S4,S6,S3a,S5,S7,S3b 的对象（可缺省）
 * @returns {string}
 */
export function slotsToKey(slots) {
  const src = slots && typeof slots === 'object' ? slots : {};
  return SYLLABLE_SLOTS.map((slot) => `${slot}=${canonValue(src[slot])}`).join('|');
}

/**
 * 槽位 -> 音节索引（0..27），确定性加权哈希取模。
 * @param {object} slots
 * @returns {number} 0..27 的整数
 */
export function syllableIndex(slots) {
  const mixed = avalanche(weightedHash(slots));
  const idx = mixed % SYLLABLES.length;
  return idx < 0 ? idx + SYLLABLES.length : idx;
}

/**
 * 槽位 -> 音节字符串（同音字允许，但同一输入恒定）。
 * @param {object} slots
 * @returns {string} 形如 'mi' / 'ko' 的 28 音节之一
 */
export function syllableFor(slots) {
  return SYLLABLES[syllableIndex(slots)];
}

/**
 * 严格校验音节是否合法。
 * @param {unknown} s
 * @returns {boolean}
 */
export function isValidSyllable(s) {
  return typeof s === 'string' && SYLLABLE_RE.test(s);
}

/**
 * 解析音节为辅音 + 元音。
 * @param {unknown} s
 * @returns {{consonant: string, vowel: string}|null} 非法输入返回 null
 */
export function parseSyllable(s) {
  if (!isValidSyllable(s)) return null;
  const consonant = s[0];
  const vowel = s[1];
  if (!CONSONANTS.includes(consonant) || !VOWELS.includes(vowel)) return null;
  return { consonant, vowel };
}

/**
 * 语用类别 -> 声调走向（韵律轮廓）。
 * flat-slight-fall 陈述（轻微下降）/ rise-final 指令（句末上升）/
 * fall-then-flat 承诺（先降后平）/ wave 表达（起伏）/ strong-fall 宣告（强降）
 */
export const TONE_CONTOURS = {
  ASSERTIVE: 'flat-slight-fall',
  DIRECTIVE: 'rise-final',
  COMMISSIVE: 'fall-then-flat',
  EXPRESSIVE: 'wave',
  DECLARATIVE: 'strong-fall',
};

/**
 * 语用类别 -> 声调轮廓字符串；未知类别返回 null。
 * 大小写与首尾空白会被归一化，但必须是 5 个已冻结类别之一。
 * @param {unknown} pragmaticClass
 * @returns {string|null}
 */
export function toneFor(pragmaticClass) {
  if (typeof pragmaticClass !== 'string') return null;
  const key = pragmaticClass.trim().toUpperCase();
  if (!PRAGMATIC_CLASSES.includes(key)) return null;
  const contour = TONE_CONTOURS[key];
  return typeof contour === 'string' ? contour : null;
}
