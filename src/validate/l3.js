// ============================================================================
// L3 情境一致性校验（迪文 v6.0）
// 四件事：
//   1) 示证位 S4 × 论元 BFO 类型的相容性（示证方式能否用于该类实体）
//   2) confidence 区间量化（[lower, upper] → 中点值 + 方法标记）
//   3) 极简 DRS 可满足性（同一句法角色下 全称 A 与 否定 E 并存 → 不可满足）
//   4) 完整 DRS 判定（./drs.js）：嵌套量词 / 否定辖域 / 时态作用域，
//      词项数组 → DRS → 有界模型穷举；可判定用例见 data/drs-cases.json
//
// 约定：纯函数、无副作用、不打印日志、不读文件。
// S1/S4 枚举一律从 ../core/constants.js 导入，禁止在本模块硬编码。
// ============================================================================

import { S1, S4_VALUES } from '../core/constants.js';
import { wordsToDrs, isSatisfiable } from './drs.js';

// ---------------------------------------------------------------------------
// 1. 示证 × BFO 相容表
//    行 = 6 个 S4 示证值；列 = BFO 顶层/常用节点；值 true 相容，false 不相容。
//    只列本实现实际使用的 16 个节点（≥12 的要求已满足）。
//    依据（inferred，见文档 §L3）：
//      · 亲见 OBS 只能直接感知时空中的持续体与其性质；过程本身不能被"一眼看完"，
//        倾向/角色/功能等依赖体也无法直接看到 → 这些为 false。
//      · 推断 INF 可从痕迹推知过程与性质，也能定位空间区域 → 大部分为 true。
//      · 传闻 REP / 猜想 ITU / 假想 IMG 对类型宽容（对"内容"不设感知通道限制）。
//      · 未标记 UNM 不承载示证承诺 → 全部 true。
// ---------------------------------------------------------------------------
export const S4_BFO_COMPAT = Object.freeze({
  OBS: Object.freeze({
    Object: true,
    ObjectAggregate: true,
    FiatObjectPart: true,
    MaterialEntity: true,
    Site: true,
    Continuant: true,
    Quality: true,
    SpatialRegion: true,
    Disposition: false,
    Role: false,
    Function: false,
    GenericallyDependentContinuant: false,
    Process: false,            // 硬约束：亲见与过程不相容
    ProcessBoundary: false,
    TemporalRegion: false,
    SpatiotemporalRegion: false,
  }),
  INF: Object.freeze({
    Object: true,
    ObjectAggregate: true,
    FiatObjectPart: true,
    MaterialEntity: true,
    Site: true,
    Continuant: true,
    Quality: true,             // 硬约束：推断与性质相容
    SpatialRegion: true,       // 硬约束：推断与空间区域相容
    Disposition: true,
    Role: true,
    Function: true,
    GenericallyDependentContinuant: true,
    Process: true,
    ProcessBoundary: true,
    TemporalRegion: true,
    SpatiotemporalRegion: true,
  }),
  REP: Object.freeze({
    Object: true,
    ObjectAggregate: true,
    FiatObjectPart: true,
    MaterialEntity: true,
    Site: true,
    Continuant: true,
    Quality: true,
    SpatialRegion: true,
    Disposition: true,
    Role: true,
    Function: true,
    GenericallyDependentContinuant: true,
    Process: true,
    ProcessBoundary: true,
    TemporalRegion: true,
    SpatiotemporalRegion: true,
  }),
  ITU: Object.freeze({
    Object: true,
    ObjectAggregate: true,
    FiatObjectPart: true,
    MaterialEntity: true,
    Site: true,
    Continuant: true,
    Quality: true,
    SpatialRegion: true,
    Disposition: true,
    Role: true,
    Function: true,
    GenericallyDependentContinuant: true,
    Process: true,
    ProcessBoundary: true,
    TemporalRegion: true,
    SpatiotemporalRegion: true,
  }),
  IMG: Object.freeze({
    Object: true,
    ObjectAggregate: true,
    FiatObjectPart: true,
    MaterialEntity: true,
    Site: true,
    Continuant: true,
    Quality: true,
    SpatialRegion: true,
    Disposition: true,
    Role: true,
    Function: true,
    GenericallyDependentContinuant: true,
    Process: true,
    ProcessBoundary: true,
    TemporalRegion: true,
    SpatiotemporalRegion: true,
  }),
  UNM: Object.freeze({
    Object: true,
    ObjectAggregate: true,
    FiatObjectPart: true,
    MaterialEntity: true,
    Site: true,
    Continuant: true,
    Quality: true,
    SpatialRegion: true,
    Disposition: true,
    Role: true,
    Function: true,
    GenericallyDependentContinuant: true,
    Process: true,
    ProcessBoundary: true,
    TemporalRegion: true,
    SpatiotemporalRegion: true,
  }),
});

const S1_BY_CODE = new Map(S1.map((v) => [v, v]));
const S4_SET = new Set(S4_VALUES);

// 加载期一致性断言：防止表被改坏（尤其是三条硬约束）
if (Object.keys(S4_BFO_COMPAT).length !== 6) throw new Error('S4_BFO_COMPAT 必须覆盖 6 个示证值');
if (S4_BFO_COMPAT.OBS.Process !== false) throw new Error('硬约束：OBS × Process 必须为 false');
if (S4_BFO_COMPAT.INF.Quality !== true) throw new Error('硬约束：INF × Quality 必须为 true');
if (S4_BFO_COMPAT.INF.SpatialRegion !== true) throw new Error('硬约束：INF × SpatialRegion 必须为 true');
if (Object.values(S4_BFO_COMPAT.UNM).some((v) => v !== true)) throw new Error('硬约束：UNM 必须全 true');

/**
 * 判断某示证值能否用于某 BFO 类型。
 * 未知示证值或未知 BFO 类型一律视为相容（宽容策略，不抛错）。
 *
 * @param {string} s4 S4 示证值（OBS/INF/REP/ITU/IMG/UNM）
 * @param {string} bfoType BFO 节点名，如 'Process'、'Object'
 * @returns {boolean} 相容返回 true
 */
export function isCompatible(s4, bfoType) {
  if (typeof s4 !== 'string' || typeof bfoType !== 'string') return true;
  const row = S4_BFO_COMPAT[s4];
  if (!row) return true;                       // 未知示证值：不判定
  if (!Object.prototype.hasOwnProperty.call(row, bfoType)) return true; // 未知类型：不判定
  return row[bfoType] === true;
}

/** 取 S1 的角色码（首字母）与量词码（末字母），非法格式返回 null */
function splitS1(s1) {
  if (typeof s1 !== 'string' || !S1_BY_CODE.has(s1)) return null;
  return { role: s1[0], quantifier: s1[2] };
}

/**
 * 极简 DRS 可满足性：同一角色下"全称 A"与"否定 E"并存 → 不可满足。
 * 只做量词矛盾这一个判定，供 checkSituational 复用。
 *
 * @param {Array<{s1?:string}>} words 词项数组
 * @returns {{ok:boolean, violations:Array<{type:string, role:string, indices:number[]}>}}
 */
export function checkSatisfiability(words) {
  /** @type {Array<{type:string, role:string, indices:number[]}>} */
  const violations = [];
  if (!Array.isArray(words)) return { ok: false, violations: [{ type: 'INVALID_INPUT', role: null, indices: [] }] };

  /** role -> { A: number[], E: number[] } */
  const buckets = new Map();
  words.forEach((w, index) => {
    const parsed = splitS1(w && w.s1);
    if (!parsed) return;
    const b = buckets.get(parsed.role) || { A: [], E: [] };
    if (parsed.quantifier === 'A') b.A.push(index);
    else if (parsed.quantifier === 'E') b.E.push(index);
    buckets.set(parsed.role, b);
  });

  for (const [role, b] of buckets) {
    if (b.A.length > 0 && b.E.length > 0) {
      violations.push({ type: 'UNSATISFIABLE_QUANTIFIER', role, indices: [...b.A, ...b.E].sort((x, y) => x - y) });
    }
  }
  return { ok: violations.length === 0, violations };
}

/**
 * 完整 DRS 判定：词项数组 → DRS（嵌套量词 / 否定 / 时态作用域）→ 有界模型穷举。
 *
 * 语义：每词一个谓词（pred ?? lemma_zh ?? lemma_en ?? R{s3a}_{s3b} ?? W{i}，同名共用谓词；语言独立公理⑤优先 lemma_zh）；
 *   量词 A → ∀x、E → ¬∃x、O/I/U → ∃x；tense 进入该词辖域（否定可罩住时态）；
 *   scope 字段使某词嵌套进另一词辖域（嵌套量词）。
 * 只有「已证明不可满足」（sat=false 且 complete=true）才算违例；
 * 搜索被钳制（complete=false）时不下定论。
 *
 * @param {Array<object>} words 词项数组
 * @param {{maxIndividuals?:number, maxTimePoints?:number, maxWork?:number}} [opts]
 * @returns {{ok:boolean, sat:boolean|null, complete:boolean, provenUnsat:boolean, bounds?:object, drs?:object, error?:string}}
 */
export function checkDrs(words, opts = {}) {
  if (!Array.isArray(words)) return { ok: false, sat: null, complete: false, provenUnsat: false, error: 'words 必须为数组' };
  if (words.length === 0) return { ok: true, sat: true, complete: true, provenUnsat: false, bounds: { n: 1, m: 1 } };
  try {
    const d = wordsToDrs(words);
    const r = isSatisfiable(d, {
      maxIndividuals: opts.maxIndividuals ?? 3,
      maxTimePoints: opts.maxTimePoints ?? 3,
      maxWork: opts.maxWork ?? 300000,
    });
    const proven = !r.sat && r.complete;
    return { ok: !proven, sat: r.sat, complete: r.complete, provenUnsat: proven, bounds: r.bounds, drs: d };
  } catch (e) {
    return { ok: false, sat: null, complete: false, provenUnsat: false, error: e.message };
  }
}

/**
 * 情境一致性总检：示证×BFO 相容 + confidence 区间 + 量词可满足性 + 完整 DRS 判定。
 *
 * words 每项形如：
 *   { s1:'S_A', s4:'OBS', bfo_type:'Object', confidence:{lower:0.6, upper:0.9} }
 * bfo_type / confidence 缺失时跳过对应检查（由调用方注入）。
 *
 * @param {Array<object>} words 词项数组
 * @param {{checkSatisfiability?:boolean}} [opts] 选项；checkSatisfiability=false 时跳过 DRS
 * @returns {{ok:boolean, violations:Array<object>, confidence:{value:number|null, method:string, count:number}}}
 */
export function checkSituational(words, opts = {}) {
  /** @type {Array<object>} */
  const violations = [];

  /** @type {number[]} 各词 confidence 区间中点（仅统计合法区间） */
  const midpoints = [];

  if (!Array.isArray(words)) {
    return {
      ok: false,
      violations: [{ type: 'INVALID_INPUT', message: 'words 必须为数组' }],
      confidence: { value: null, method: 'interval-midpoint', count: 0 },
    };
  }

  words.forEach((word, index) => {
    if (!word || typeof word !== 'object') {
      violations.push({ index, type: 'INVALID_INPUT', message: '词项必须为对象' });
      return;
    }

    // --- (a) 示证 × BFO 相容性（二者齐全才检查） ---
    const { s4, bfo_type: bfoType } = word;
    if (S4_SET.has(s4) && typeof bfoType === 'string' && bfoType.length > 0) {
      if (!isCompatible(s4, bfoType)) {
        violations.push({ index, type: 'S4_BFO_INCOMPATIBLE', s4, bfoType });
      }
    }

    // --- (b) confidence 区间合法性 ---
    if (word.confidence && typeof word.confidence === 'object') {
      const { lower, upper } = word.confidence;
      const valid =
        Number.isFinite(lower) && Number.isFinite(upper) &&
        lower >= 0 && upper <= 1 && lower <= upper;
      if (!valid) {
        violations.push({ index, type: 'CONFIDENCE_RANGE', lower, upper });
      } else {
        midpoints.push((lower + upper) / 2);
      }
    }
  });

  // --- (c) 极简 DRS 可满足性 ---
  if (opts.checkSatisfiability !== false) {
    const sat = checkSatisfiability(words);
    // INVALID_INPUT 已由上面覆盖，避免重复
    for (const v of sat.violations) {
      if (v.type !== 'INVALID_INPUT') violations.push(v);
    }
  }

  // --- (d) 完整 DRS 判定（嵌套量词 / 否定 / 时态作用域）---
  if (opts.drs !== false) {
    const d = checkDrs(words, opts);
    if (d.error) violations.push({ type: 'DRS_ERROR', message: d.error });
    else if (d.provenUnsat) violations.push({ type: 'DRS_UNSATISFIABLE', bounds: d.bounds });
  }

  const value = midpoints.length > 0
    ? midpoints.reduce((a, b) => a + b, 0) / midpoints.length
    : null;

  return {
    ok: violations.length === 0,
    violations,
    confidence: { value, method: 'interval-midpoint', count: midpoints.length },
  };
}

export default checkSituational;
