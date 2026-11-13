// L3 判定契约：把"有界穷举"的结果翻译成三值判定，禁止把"没找到反例"
// 当成"可满足"。
//
// 语义：
//   sat      = 在给定界限内找到模型（存在性可靠）
//   unsat    = 穷举完成且无模型（完备性依赖 bounds）
//   unknown  = 穷举未完成（complete=false）且未找到模型 —— 既不能断言 sat，
//              也不能断言 unsat

import { isSatisfiable } from './drs.js';

export const DECISION = Object.freeze({ SAT: 'sat', UNSAT: 'unsat', UNKNOWN: 'unknown' });

/**
 * @param {object} drs
 * @param {{maxIndividuals?:number,maxTimePoints?:number,maxWork?:number}} opts
 */
export function decideDrs(drs, opts = {}) {
  let r;
  try {
    r = isSatisfiable(drs, opts);
  } catch (e) {
    // 预算/规模超限不是"不可满足"，必须显式降级为 unknown
    if (/搜索空间过大|maxWork|BUDGET/.test(e.message || '')) {
      return {
        sat: false,
        complete: false,
        verdict: DECISION.UNKNOWN,
        decidable: false,
        reason: 'budget-exceeded',
        error: e.message,
      };
    }
    throw e;
  }
  let verdict;
  let decidable;
  if (r.complete) {
    verdict = r.sat ? DECISION.SAT : DECISION.UNSAT;
    decidable = true;
  } else if (r.sat) {
    // 找到见证即存在，界限不影响存在性
    verdict = DECISION.SAT;
    decidable = true;
  } else {
    verdict = DECISION.UNKNOWN;
    decidable = false;
  }
  return { ...r, verdict, decidable, reason: r.complete ? 'bounded-exhaustive' : 'bounded-incomplete' };
}

/** 只有确定结论才算通过；unknown 必须显式处理，不能默认放行 */
export function isDecided(result) {
  return result && result.verdict !== DECISION.UNKNOWN;
}
