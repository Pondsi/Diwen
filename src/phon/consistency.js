// ============================================================================
// 迪文（Diwen）发音层 ↔ S8 校验层 —— 双向查表一致性与冲突检测
//
// 校验三组双向表：
//   1. 槽位权重表：slot → weight（正查）与 weight → slot（反查），
//      发音层 SLOT_WEIGHTS 与 S8 层 S8_WEIGHTS 必须逐项一致且互为双射；
//   2. 音节分配表：(辅音, 元音) ↔ 音节串 ↔ 音节索引，28 项三向往返；
//   3. 槽位 → 音节查表：正查（slotsToKey → syllable）与反查（syllable → slots），
//      在确定性探针网格上互逆，同音字（多键一音）合法但必须可检出。
//
// 冲突检测：
//   - 权重缺失 / 多出 / 数值不一致 / 权重重复；
//   - 音节数量、重复、索引错位、正则越界；
//   - S8 盲区：同一槽位任意两个不同取值必须产生不同校验码（单槽灵敏度）；
//   - 查表非确定性与正反表不互逆。
//
// 本模块为纯函数集合：无随机性、无副作用、不读写外部状态。
// ============================================================================

import {
  S1, S2_VALUES, S3A_MAX, S3B_MAX, S4_VALUES, S5_VALUES, S6_VALUES, S7_VALUES,
  CONSONANTS, VOWELS, SYLLABLES, PRAGMATIC_CLASSES,
} from '../core/constants.js';
import { S8_WEIGHTS, s8Code } from '../core/s8.js';
import {
  SYLLABLE_SLOTS, SLOT_WEIGHTS, SYLLABLE_RE, syllableFor,
  parseSyllable, slotsToKey, toneFor, TONE_CONTOURS,
} from './syllables.js';

// ---------------------------------------------------------------------------
// 槽位取值域
// ---------------------------------------------------------------------------

/**
 * 单槽取值域（合法值全集，顺序稳定）。
 * @param {string} slot 槽位名（S1/S2/S3a/S3b/S4/S5/S6/S7）
 * @returns {Array<string|number>} 合法值数组；未知槽位返回空数组
 */
export function slotDomain(slot) {
  switch (slot) {
    case 'S1': return S1.slice();
    case 'S2': return S2_VALUES.slice();
    case 'S3a': return Array.from({ length: S3A_MAX + 1 }, (_, i) => i);
    case 'S3b': return Array.from({ length: S3B_MAX + 1 }, (_, i) => i);
    case 'S4': return S4_VALUES.slice();
    case 'S5': return S5_VALUES.slice();
    case 'S6': return S6_VALUES.slice();
    case 'S7': return S7_VALUES.slice();
    default: return [];
  }
}

/** 基线槽位配置：每槽取域内首值，保证全部合法。 */
function baselineConfig() {
  const out = {};
  for (const slot of SYLLABLE_SLOTS) out[slot] = slotDomain(slot)[0];
  return out;
}

/** 探针网格的相邻槽位对（环形相邻，覆盖两两组合的代表切片） */
const ADJACENT_PAIRS = [
  ['S1', 'S2'], ['S2', 'S4'], ['S4', 'S6'], ['S6', 'S3a'],
  ['S3a', 'S5'], ['S5', 'S7'], ['S7', 'S3b'], ['S3b', 'S1'],
];

/**
 * 确定性探针网格：基线 + 单槽全扫 + 相邻槽位对全叉积。
 * 无随机、跨进程一致，用于建正反查表与冲突普查。
 * @returns {Array<Record<string, string|number>>} 槽位配置数组
 */
export function buildProbeGrid() {
  const base = baselineConfig();
  const grid = [{ ...base }];
  for (const slot of SYLLABLE_SLOTS) {
    for (const v of slotDomain(slot)) {
      grid.push({ ...base, [slot]: v });
    }
  }
  for (const [a, b] of ADJACENT_PAIRS) {
    for (const va of slotDomain(a)) {
      for (const vb of slotDomain(b)) {
        grid.push({ ...base, [a]: va, [b]: vb });
      }
    }
  }
  return grid;
}

// ---------------------------------------------------------------------------
// 双向查表
// ---------------------------------------------------------------------------

/**
 * 在探针网格上建正反查表。
 * 正查：slotsToKey(config) → 音节；反查：音节 → 命中的配置数组。
 * @param {Array<Record<string, string|number>>} [grid] 探针网格（默认 buildProbeGrid()）
 * @returns {{forward: Map<string, string>, reverse: Map<string, Array<object>>, grid: Array<object>}} 正反表
 */
export function buildLookupTables(grid = buildProbeGrid()) {
  const forward = new Map();
  const reverse = new Map();
  for (const cfg of grid) {
    const key = slotsToKey(cfg);
    const syl = syllableFor(cfg);
    if (!forward.has(key)) forward.set(key, syl);
    if (!reverse.has(syl)) reverse.set(syl, []);
    const list = reverse.get(syl);
    if (!list.some((c) => slotsToKey(c) === key)) list.push({ ...cfg });
  }
  return { forward, reverse, grid };
}

/**
 * 反查：音节 → 产生它的槽位配置列表（探针网格内）。
 * @param {unknown} syllable 音节串
 * @param {Array<Record<string, string|number>>} [grid] 探针网格
 * @returns {Array<Record<string, string|number>>} 配置数组；非法音节或无命中返回空数组
 */
export function slotsForSyllable(syllable, grid = buildProbeGrid()) {
  if (typeof syllable !== 'string') return [];
  const { reverse } = buildLookupTables(grid);
  return reverse.get(syllable) || [];
}

// ---------------------------------------------------------------------------
// 一致性检查
// ---------------------------------------------------------------------------

/** 音节正则必须拒绝的非法形态（大小写 / 空白 / 超长 / 域外辅音元音） */
const ILLEGAL_SYLLABLE_FORMS = ['Mi', 'MI', 'M I', 'mii', 'bx', 'mm', 'xm', '', 'm', 'mi ', ' mi', 'm1', '1m', 'm-a'];

/**
 * 发音层 ↔ S8 双向查表一致性总检。
 * @param {object} [opts]
 * @param {Record<string, number>} [opts.phonWeights] 发音层权重表（默认 SLOT_WEIGHTS，供变异测试注入）
 * @param {Record<string, number>} [opts.s8Weights] S8 权重表（默认 S8_WEIGHTS，供变异测试注入）
 * @returns {{ok: boolean, violations: Array<{type: string, message: string}>, stats: object}} 检查结果
 */
export function checkPhonS8Consistency(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const phonW = o.phonWeights && typeof o.phonWeights === 'object' ? o.phonWeights : SLOT_WEIGHTS;
  const s8W = o.s8Weights && typeof o.s8Weights === 'object' ? o.s8Weights : S8_WEIGHTS;
  const violations = [];
  const push = (type, message) => violations.push({ type, message });

  // ---- 1. 槽位权重表双向一致 ----
  const phonSlots = Object.keys(phonW).sort();
  const s8Slots = Object.keys(s8W).sort();
  const canonSlots = SYLLABLE_SLOTS.slice().sort();
  if (phonSlots.join(',') !== canonSlots.join(',')) {
    push('SLOT_SET_MISMATCH', `发音层槽位集与 SYLLABLE_SLOTS 不一致：[${phonSlots}]`);
  }
  if (s8Slots.join(',') !== canonSlots.join(',')) {
    push('SLOT_SET_MISMATCH', `S8 槽位集与 SYLLABLE_SLOTS 不一致：[${s8Slots}]`);
  }
  for (const slot of canonSlots) {
    const pw = phonW[slot];
    const sw = s8W[slot];
    if (typeof pw !== 'number') push('WEIGHT_MISSING', `发音层缺权重：${slot}`);
    if (typeof sw !== 'number') push('WEIGHT_MISSING', `S8 缺权重：${slot}`);
    if (typeof pw === 'number' && typeof sw === 'number' && pw !== sw) {
      push('WEIGHT_MISMATCH', `${slot} 权重不一致：发音层 ${pw} vs S8 ${sw}`);
    }
  }
  // 正查 weight→slot 与反查 slot→weight 必须双射（权重不得重复）
  const byWeight = new Map();
  for (const slot of canonSlots) {
    const w = s8W[slot];
    if (typeof w !== 'number') continue;
    if (byWeight.has(w)) {
      push('DUPLICATE_WEIGHT', `权重 ${w} 被 ${byWeight.get(w)} 与 ${slot} 重复占用，反查歧义`);
    } else {
      byWeight.set(w, slot);
    }
  }
  // S8 行序槽位集必须一致（顺序可不同，集合必须相同）
  const rowSlots = [...new Set([...(Array.isArray(o.s8RowSlots) ? o.s8RowSlots : [])])].sort();
  if (o.s8RowSlots !== undefined && rowSlots.join(',') !== canonSlots.join(',')) {
    push('SLOT_SET_MISMATCH', `S8_ROW_SLOTS 集合不一致：[${rowSlots}]`);
  }

  // ---- 2. 音节分配表三向往返 ----
  if (SYLLABLES.length !== CONSONANTS.length * VOWELS.length || SYLLABLES.length !== 28) {
    push('SYLLABLE_COUNT', `音节应为 28 项，实为 ${SYLLABLES.length}`);
  }
  const seen = new Set();
  for (const s of SYLLABLES) {
    if (seen.has(s)) push('SYLLABLE_DUPLICATE', `音节重复：${s}`);
    seen.add(s);
    if (!SYLLABLE_RE.test(s)) push('SYLLABLE_RE_CONFLICT', `音节不被正则接受：${s}`);
    const parsed = parseSyllable(s);
    if (!parsed) {
      push('SYLLABLE_PARSE_CONFLICT', `音节解析失败：${s}`);
      continue;
    }
    if (parsed.consonant + parsed.vowel !== s) {
      push('SYLLABLE_PARSE_CONFLICT', `音节解析不还原：${s}`);
    }
  }
  // 正查 (辅音,元音) → 索引 → 音节串；反查 音节串 → (辅音,元音) → 索引
  for (let i = 0; i < CONSONANTS.length; i += 1) {
    for (let j = 0; j < VOWELS.length; j += 1) {
      const c = CONSONANTS[i];
      const v = VOWELS[j];
      const idx = i * VOWELS.length + j;
      const forwardSyl = c + v;
      const back = parseSyllable(SYLLABLES[idx]);
      if (SYLLABLES[idx] !== forwardSyl) {
        push('SYLLABLE_INDEX_CONFLICT', `索引 ${idx} 应为 ${forwardSyl}，实为 ${SYLLABLES[idx]}`);
      }
      if (!back || back.consonant !== c || back.vowel !== v) {
        push('SYLLABLE_INDEX_CONFLICT', `反查错位：${forwardSyl} @ ${idx}`);
      }
    }
  }
  for (const bad of ILLEGAL_SYLLABLE_FORMS) {
    if (SYLLABLE_RE.test(bad)) push('SYLLABLE_RE_CONFLICT', `正则误接受非法形态：'${bad}'`);
  }

  // ---- 3. S8 单槽灵敏度（盲区检测，穷举单槽取值对） ----
  let s8PairsChecked = 0;
  const base = baselineConfig();
  for (const slot of SYLLABLE_SLOTS) {
    const dom = slotDomain(slot);
    for (let i = 0; i < dom.length; i += 1) {
      for (let j = i + 1; j < dom.length; j += 1) {
        s8PairsChecked += 1;
        const a = s8Code({ ...base, [slot]: dom[i] });
        const b = s8Code({ ...base, [slot]: dom[j] });
        if (a === b) {
          push('S8_BLIND_SPOT', `${slot} 取值 ${dom[i]} 与 ${dom[j]} 的 S8 校验码相同（${a}）`);
        }
      }
    }
  }

  // ---- 4. 槽位 → 音节正反查表互逆 ----
  const grid = buildProbeGrid();
  const { forward, reverse } = buildLookupTables(grid);
  const rebuild = buildLookupTables(grid).forward;
  for (const [key, syl] of forward) {
    if (rebuild.get(key) !== syl) {
      push('LOOKUP_NONDETERMINISM', `查表非确定：${key}`);
    }
    const list = reverse.get(syl) || [];
    if (!list.some((c) => slotsToKey(c) === key)) {
      push('LOOKUP_ROUNDTRIP', `正表条目未出现在反表：${key} → ${syl}`);
    }
  }
  for (const [syl, list] of reverse) {
    for (const cfg of list) {
      const key = slotsToKey(cfg);
      if (forward.get(key) !== syl) {
        push('LOOKUP_ROUNDTRIP', `反表条目未出现在正表：${syl} ← ${key}`);
      }
    }
  }

  // ---- 5. 声调轮廓覆盖 ----
  for (const cls of PRAGMATIC_CLASSES) {
    const contour = toneFor(cls);
    if (typeof contour !== 'string' || !contour || TONE_CONTOURS[cls] !== contour) {
      push('TONE_CONTOUR_CONFLICT', `语用类别 ${cls} 的声调轮廓缺失或不一致`);
    }
  }
  if (toneFor('UNKNOWN_CLASS') !== null) {
    push('TONE_CONTOUR_CONFLICT', '未知语用类别应返回 null');
  }

  // ---- 统计（同音字合法，仅普查不判违规） ----
  let homophoneSyllables = 0;
  let maxHomophoneKeys = 0;
  for (const [, list] of reverse) {
    if (list.length > 1) homophoneSyllables += 1;
    if (list.length > maxHomophoneKeys) maxHomophoneKeys = list.length;
  }

  return {
    ok: violations.length === 0,
    violations,
    stats: {
      probeSize: grid.length,
      forwardSize: forward.size,
      reverseSize: reverse.size,
      homophoneSyllables,
      maxHomophoneKeys,
      s8PairsChecked,
    },
  };
}
