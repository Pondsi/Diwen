// ============================================================================
// 迪文（Diwen）字形读音层 —— 按造型定音（主人 2026-11-17 指令）
//
// 规格：docs/DIWEN-FORM-READING.md（规划）；迪文完整设计 v6.1 §五 28 CV 音系（冻结）。
//   主人指令：读音按字形（造型）区分，与意义无关；单字一个读音，多字=单字读音连读；
//   没有多音字（一个造型恒对应一个读音）；复用 7 辅音 × 4 元音 = 28 CV 音标。
//
// 核心规律「凡此造型即此读音」：
//   辅音 C ← S3a 基础象形骨架的视觉几何类（Ring/Triangle/Line/Arc/Dot/Rect）。
//   元音 V ← S3b 修饰标记骨架的视觉几何类（Line/Triangle/Ring/Composite）。
//   几何类由骨架的基元构成（ring/triangle/hLine/vLine/arc/dots/rect）确定——纯视觉造型，
//   不 consult 语义标签/词根义/其他槽位。同一骨架几何 → 同一辅音/元音，与它表示什么意义无关。
//
// 不变式：
//   - 确定性（无多音字）：同一 (S3a 骨架, S3b 骨架) 造型恒得同一音节。
//   - 与意义无关：readingOf 只读 s3a/s3b 的骨架几何，不读 lemma/field/语义槽值。
//   - 组合性：多字序列读音 = 各单字读音按序拼接。
//   - 同音字允许：28 音节 < 造型数，不同造型可共享读音（设计 §五 已允许）。
//   - 28 CV 音系冻结：音节必 ∈ SYLLABLES，严格 /^[mknjswp][iuao]$/。
//
// 本模块为纯函数集合：无随机、无副作用、不读写外部状态。附加式新增，不改旧 syllableFor
// （语义哈希保留供 S8 视觉校验对齐）；本字形读音层为主人指定的权威读音层。
// ============================================================================

import { SYLLABLES, CONSONANTS, VOWELS, DEFAULT_GLYPH } from '../core/constants.js';
import { SYLLABLE_RE } from './syllables.js';

// ---------------------------------------------------------------------------
// 骨架几何类（由 src/glyph/primitives.js 的 SKELETONS_A/B 基元构成核定）
// 索引 = 骨架号（S3a: i % 30；S3b: j % 5）。变体角点与消歧带为视觉消歧噪声，不入读音。
// ---------------------------------------------------------------------------

/** S3a 30 骨架的视觉几何类（据基元构成：ring/triangle/hLine+vLine/arc/dots/rect）。 */
export const S3A_GEOMETRY = [
  'Ring',      // 0  人：ring(实心头)+vLine+hLine —— 圆头为主造型
  'Ring',      // 1  双生灵：ring+ring+hLine
  'Ring',      // 2  兽：ring+dots
  'Triangle',  // 3  飞禽：triangle
  'Line',      // 4  鱼：hLine+vLine
  'Ring',      // 5  日：ring
  'Arc',       // 6  月：arc+hLine
  'Triangle',  // 7  山：triangle+hLine
  'Line',      // 8  水：hLine×3
  'Arc',       // 9  木：vLine+arc+arc（双弧枝为主造型）
  'Triangle',  // 10 走：hLine+triangle
  'Arc',       // 11 抓：vLine+arc
  'Line',      // 12 持：hLine+vLine+vLine
  'Dot',       // 13 抛：dots
  'Arc',       // 14 落：arc+hLine
  'Rect',      // 15 容器：rect
  'Rect',      // 16 满：rect(实心)
  'Line',      // 17 平：hLine
  'Line',      // 18 立：vLine
  'Ring',      // 19 缺：ring+dots
  'Line',      // 20 桥：hLine+dots
  'Line',      // 21 门：vLine+vLine+hLine
  'Ring',      // 22 轮：ring+ring
  'Line',      // 23 钥：hLine+vLine
  'Triangle',  // 24 剪：triangle+triangle
  'Rect',      // 25 域：rect+dots
  'Arc',       // 26 空间：arc
  'Ring',      // 27 时间：ring+hLine
  'Dot',       // 28 网：dots
  'Line',      // 29 向：vLine+hLine
];

/** S3b 5 骨架的视觉几何类。 */
export const S3B_GEOMETRY = [
  'Line',      // 0 横杠：hLine（状态/结果）
  'Line',      // 1 竖杠：vLine（实体化）
  'Triangle',  // 2 三角：triangle（施事）
  'Ring',      // 3 圆：ring（工具）
  'Composite', // 4 工字形：hLine+hLine+vLine（使役）
];

/** 几何类 → 辅音（6 类映射 6 辅音；p 系列预留扩展）。造型定辅音，与义无关。 */
export const CONSONANT_BY_GEOMETRY = {
  Ring: 'm', Triangle: 'k', Line: 'n', Arc: 'j', Dot: 's', Rect: 'w',
};

/** 几何类 → 元音（4 类映射 4 元音，全覆盖）。造型定元音，与义无关。 */
export const VOWEL_BY_GEOMETRY = {
  Line: 'i', Triangle: 'u', Ring: 'a', Composite: 'o',
};

export const S3A_SKELETON_COUNT = 30;
export const S3B_SKELETON_COUNT = 5;

// ---------------------------------------------------------------------------
// 造型 → 几何类
// ---------------------------------------------------------------------------

/** S3a 索引（0..149）→ 骨架几何类。骨架号 = i % 30（变体不改骨架几何）。 */
export function s3aGeometry(i) {
  if (!Number.isInteger(i) || i < 0) throw new RangeError(`S3a 索引须为非负整数: ${i}`);
  return S3A_GEOMETRY[i % S3A_SKELETON_COUNT];
}

/** S3b 索引（0..24）→ 骨架几何类。骨架号 = j % 5。 */
export function s3bGeometry(j) {
  if (!Number.isInteger(j) || j < 0) throw new RangeError(`S3b 索引须为非负整数: ${j}`);
  return S3B_GEOMETRY[j % S3B_SKELETON_COUNT];
}

// ---------------------------------------------------------------------------
// 字形读音（单字单音节，确定性，无多音字）
// ---------------------------------------------------------------------------

/**
 * 造型 (S3a 索引, S3b 索引) → 唯一 CV 音节。
 * 辅音由 S3a 骨架几何定，元音由 S3b 骨架几何定；与意义无关，无多音字。
 * @param {number} s3a S3a 基础象形索引
 * @param {number} s3b S3b 修饰标记索引
 * @returns {string} 28 CV 音节之一
 */
export function readingOfGlyph(s3a, s3b) {
  const c = CONSONANT_BY_GEOMETRY[s3aGeometry(s3a)];
  const v = VOWEL_BY_GEOMETRY[s3bGeometry(s3b)];
  const syl = c + v;
  if (!SYLLABLE_RE.test(syl)) throw new Error(`字形读音非法音节: ${syl}（s3a=${s3a}, s3b=${s3b}）`);
  return syl;
}

/**
 * 单字（一个迪文 9 格词/词根）→ 读音。只取 s3a/s3b 造型几何，不读语义。
 * @param {{s3a:number, s3b:number}} word 含 s3a/s3b 的词对象或词根
 * @returns {string} CV 音节
 */
export function readingOf(word) {
  if (!word || typeof word !== 'object') throw new TypeError('readingOf 需要词对象');
  // 无字形概念（s3a/s3b=null）共默认字形读音（round181）；24 活跃音节不变。
  const glyphless = word.s3a == null && word.s3b == null;
  return readingOfGlyph(glyphless ? DEFAULT_GLYPH.s3a : word.s3a, glyphless ? DEFAULT_GLYPH.s3b : word.s3b);
}

/**
 * 多字序列 → 读音连读（各单字读音按序拼接，无分隔）。
 * @param {Array<{s3a:number,s3b:number}>} words 词序列
 * @param {{separator?:string}} [opts] separator 默认 ''（连读）；可设 ' ' 便于人读
 * @returns {string} 拼接读音
 */
export function readingOfSequence(words, opts = {}) {
  if (!Array.isArray(words)) throw new TypeError('readingOfSequence 需要词数组');
  const sep = typeof opts.separator === 'string' ? opts.separator : '';
  return words.map((w) => readingOf(w)).join(sep);
}

/** 校验读音是否为合法 28 CV 音节。 */
export function isValidReading(s) {
  return typeof s === 'string' && SYLLABLE_RE.test(s);
}

/** 读音 → 几何类组合（反查造型特征，供「凡此造型即此读音」核验）。 */
export function geometryOfReading(syl) {
  if (!isValidReading(syl)) return null;
  const c = syl[0], v = syl[1];
  const cGeoms = Object.keys(CONSONANT_BY_GEOMETRY).filter((g) => CONSONANT_BY_GEOMETRY[g] === c);
  const vGeoms = Object.keys(VOWEL_BY_GEOMETRY).filter((g) => VOWEL_BY_GEOMETRY[g] === v);
  return { consonant: c, vowel: v, s3aGeometries: cGeoms, s3bGeometries: vGeoms };
}

/** 当前造型词表实际用到的音节集（28 字母表的子集；p 系列预留）。 */
export function activeReadings() {
  const set = new Set();
  for (let i = 0; i < S3A_SKELETON_COUNT; i += 1) {
    for (let j = 0; j < S3B_SKELETON_COUNT; j += 1) set.add(readingOfGlyph(i, j));
  }
  return [...set].sort();
}

export { SYLLABLES, CONSONANTS, VOWELS };