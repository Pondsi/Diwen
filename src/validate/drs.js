// ============================================================================
// L3 DRS 引擎（迪文 v6.0）——嵌套量词 / 否定 / 时态作用域的可判定检查
//
// 设计取向：
//   1) DRS 为 JSON 可序列化的表达式（Kamp 式：参照物 refs + 条件 conds），
//      条件支持 原子 atom / 时态关系 rel / 否定 not / 蕴含 imp（全称量词）/
//      析取 or / 嵌入存在 exists —— 因此嵌套量词与否定辖域都能显式表达。
//   2) 语义求值 drsTrue 严格按 DRS 真值语义：
//      · DRS 真 = 存在对 refs 的扩展使全部条件为真（存在量化）
//      · not(K) 真 = K 假；imp(K1,K2) 真 = 对 K1 参照物的每个扩展，K1 真则 K2 真
//      · 时态关系在模型的线性时间点序上解释（before/after/equal）
//   3) 可满足性 isSatisfiable 采用有界模型穷举（个体域 ≤ maxIndividuals，
//      时间点 ≤ maxTimePoints）。无等词的该片段具小模型性质，本模块的可判定
//      用例（data/drs-cases.json）在 (2,2) 与 (3,3) 两组界限下结果一致；
//      结构性矛盾（P(a)∧¬P(a)、时态循环等）在任意界限下均不可满足。
//
// 约定：纯函数、无副作用、不打印日志、不读文件（用例文件由测试层读取）。
// ============================================================================

/** 支持的时态关系（时间点上的严格/非严格序） */
export const TEMPORAL_RELATIONS = Object.freeze(['before', 'after', 'equal']);

const REL_SET = new Set(TEMPORAL_RELATIONS);

function drsError(message) {
  const err = new Error(`DRS_ERROR: ${message}`);
  err.code = 'DRS_ERROR';
  return err;
}

// ---------------------------------------------------------------------------
// 构造器（也可直接手写同形状 JSON）
// ---------------------------------------------------------------------------

/** DRS：{ refs: string[], conds: Cond[] } */
export function drs(refs = [], conds = []) {
  return { refs: [...refs], conds: [...conds] };
}

/** 原子条件：pred(arg1, ...) */
export function atom(pred, ...args) {
  return { k: 'atom', pred, args: [...args] };
}

/** 时态关系：rel('before', t1, t2) */
export function rel(relation, ...args) {
  return { k: 'rel', rel: relation, args: [...args] };
}

/** 否定：not(K) 真 = K 假 */
export function not(inner) {
  return { k: 'not', drs: inner };
}

/** 蕴含（全称量词）：imp(K1, K2) ≈ ∀(K1 ⇒ K2) */
export function imp(ifDrs, thenDrs) {
  return { k: 'imp', if: ifDrs, then: thenDrs };
}

/** 析取 */
export function or(left, right) {
  return { k: 'or', left, right };
}

/** 嵌入存在：exists(K) ≈ ∃(K) */
export function exists(inner) {
  return { k: 'exists', drs: inner };
}

// ---------------------------------------------------------------------------
// 校验：结构 / 谓词元数一致 / 名字排序（个体名与时态名不得混用）
// ---------------------------------------------------------------------------

/**
 * 校验 DRS 表达式形状。非法即抛 DRS_ERROR。
 * @param {object} d
 * @returns {object} 原样返回 d
 */
export function validateDrs(d) {
  /** @type {Map<string, number>} pred -> arity */
  const preds = new Map();
  /** @type {Map<string, string>} name -> 'ind' | 'time' */
  const sorts = new Map();
  walk(d, new Set(), sorts, preds, '顶层');
  return d;
}

function markSort(sorts, name, sort, where) {
  const prev = sorts.get(name);
  if (prev && prev !== sort) {
    throw drsError(`名字 "${name}" 同时作个体名与时间名使用（${where}）`);
  }
  sorts.set(name, sort);
}

function walk(d, declared, sorts, preds, where) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.refs) || !Array.isArray(d.conds)) {
    throw drsError(`${where}：DRS 必须形如 { refs: [], conds: [] }`);
  }
  const inner = new Set(declared);
  for (const r of d.refs) {
    if (typeof r !== 'string' || r.length === 0) throw drsError(`${where}：refs 必须是非空字符串数组`);
    if (inner.has(r)) throw drsError(`${where}：参照物 "${r}" 重复声明`);
    inner.add(r);
  }
  d.conds.forEach((c, i) => walkCond(c, inner, sorts, preds, `${where}.conds[${i}]`));
}

function walkCond(c, declared, sorts, preds, where) {
  if (!c || typeof c !== 'object') throw drsError(`${where}：条件必须为对象`);
  switch (c.k) {
    case 'atom': {
      if (typeof c.pred !== 'string' || c.pred.length === 0) throw drsError(`${where}：atom.pred 必须是非空字符串`);
      if (!Array.isArray(c.args) || c.args.length === 0 || c.args.some((a) => typeof a !== 'string' || a.length === 0)) {
        throw drsError(`${where}：atom.args 必须是非空字符串数组`);
      }
      const arity = c.args.length;
      const prev = preds.get(c.pred);
      if (prev !== undefined && prev !== arity) {
        throw drsError(`${where}：谓词 "${c.pred}" 元数不一致（${prev} vs ${arity}）`);
      }
      preds.set(c.pred, arity);
      for (const a of c.args) markSort(sorts, a, 'ind', where);
      break;
    }
    case 'rel': {
      if (!REL_SET.has(c.rel)) throw drsError(`${where}：未知时态关系 "${c.rel}"（仅支持 ${TEMPORAL_RELATIONS.join('/')}）`);
      if (!Array.isArray(c.args) || c.args.length !== 2 || c.args.some((a) => typeof a !== 'string' || a.length === 0)) {
        throw drsError(`${where}：rel.args 必须是两个时间名`);
      }
      for (const a of c.args) markSort(sorts, a, 'time', where);
      break;
    }
    case 'not':
    case 'exists':
      walk(c.drs, declared, sorts, preds, `${where}.drs`);
      break;
    case 'imp':
      walk(c.if, declared, sorts, preds, `${where}.if`);
      walk(c.then, declared, sorts, preds, `${where}.then`);
      break;
    case 'or':
      walkCond(c.left, declared, sorts, preds, `${where}.left`);
      walkCond(c.right, declared, sorts, preds, `${where}.right`);
      break;
    default:
      throw drsError(`${where}：未知条件类型 "${c.k}"（仅支持 atom/rel/not/imp/or/exists）`);
  }
}

// ---------------------------------------------------------------------------
// 语义求值：drsTrue(drs, model, g)
// model = { n: 个体域大小, m: 时间点数, interp: Map<pred, Set<"a,b">>, sorts }
// g = 名字 → 自然数（个体名 < n，时间名 < m）
// ---------------------------------------------------------------------------

function allTuples(arity, n) {
  if (arity === 1) return Array.from({ length: n }, (_, v) => [v]);
  const out = [];
  const rec = (acc, left) => {
    if (left === 0) {
      out.push(acc);
      return;
    }
    for (let v = 0; v < n; v++) rec([...acc, v], left - 1);
  };
  rec([], arity);
  return out;
}

/** 枚举 names 在 model 下对 g 的全部扩展；已指派的名字沿用外层值（同名共享参照物）；cb 返回 true 则短路 */
function everyAssign(names, model, g, cb) {
  const rest = names.filter((n) => !(n in g));
  const rec = (left, cur) => {
    if (left.length === 0) return cb(cur);
    const [name, ...tail] = left;
    const limit = model.sorts.get(name) === 'time' ? model.m : model.n;
    for (let v = 0; v < limit; v++) {
      if (rec(tail, { ...cur, [name]: v })) return true;
    }
    return false;
  };
  return rec(rest, g);
}

/** DRS 真值语义：存在对 d.refs 的扩展使全部条件为真 */
export function drsTrue(d, model, g) {
  return everyAssign(d.refs, model, g, (h) => d.conds.every((c) => condTrue(c, model, h)));
}

function condTrue(c, model, h) {
  switch (c.k) {
    case 'atom': {
      const key = c.args.map((a) => h[a]).join(',');
      const set = model.interp.get(c.pred);
      return set !== undefined && set.has(key);
    }
    case 'rel': {
      const [a, b] = c.args;
      const ta = h[a];
      const tb = h[b];
      if (c.rel === 'before') return ta < tb;
      if (c.rel === 'after') return ta > tb;
      return ta === tb; // equal
    }
    case 'not':
      return !drsTrue(c.drs, model, h);
    case 'imp': {
      // 全称语义：对 if 参照物的每个扩展都必须「if 真则 then 真」；
      // 找到任一反例（if 真且 then 假）即不成立
      const violated = everyAssign(c.if.refs, model, h, (h2) => drsTrue(c.if, model, h2) && !drsTrue(c.then, model, h2));
      return !violated;
    }
    case 'or':
      return condTrue(c.left, model, h) || condTrue(c.right, model, h);
    case 'exists':
      return drsTrue(c.drs, model, h);
    default:
      throw drsError(`未知条件类型 "${c.k}"`);
  }
}

// ---------------------------------------------------------------------------
// 可满足性：有界模型穷举
// ---------------------------------------------------------------------------

function* interpModels(entries, n) {
  const tupleLists = entries.map(([, arity]) => allTuples(arity, n));
  const slotSizes = tupleLists.map((ts) => Math.pow(2, ts.length));
  const total = slotSizes.reduce((p, s) => p * s, 1);
  for (let idx = 0; idx < total; idx++) {
    const interp = new Map();
    let rem = idx;
    for (let i = 0; i < entries.length; i++) {
      const [name] = entries[i];
      const ts = tupleLists[i];
      const mask = rem % slotSizes[i];
      rem = Math.floor(rem / slotSizes[i]);
      const set = new Set();
      for (let ti = 0; ti < ts.length; ti++) {
        if ((mask >> ti) & 1) set.add(ts[ti].join(','));
      }
      interp.set(name, set);
    }
    yield interp;
  }
}

/**
 * 有界模型穷举判定可满足性。
 *
 * 完备性：本片段无等词、无函数符号，可满足即存在个体域 ≤ 个体名数、
 * 时间点 ≤ 时间名数的小模型；当界限覆盖全部名字时结果完备（complete=true）。
 * 界限被 maxWork 钳制时会缩小搜索框并标记 complete=false——此时 sat 仍可信
 * （找到的是真模型），unsat 不下定论（调用方不应据此拒收）。
 *
 * @param {object} d DRS 表达式
 * @param {{maxIndividuals?:number, maxTimePoints?:number, maxWork?:number}} [opts]
 *   maxIndividuals 个体域上限（默认 3）；maxTimePoints 时间点上限（默认 3）；
 *   maxWork 求值次数上限（默认 2e6，超出抛 DRS_ERROR）
 * @returns {{sat:boolean, complete:boolean, bounds?:{n:number,m:number}, witness?:object, boundsExhausted?:boolean}}
 */
export function isSatisfiable(d, opts = {}) {
  validateDrs(d);
  const maxInd = Math.max(1, opts.maxIndividuals ?? 3);
  const maxTime = Math.max(1, opts.maxTimePoints ?? 3);
  const maxWork = opts.maxWork ?? 2_000_000;

  /** @type {Map<string, number>} */
  const preds = new Map();
  /** @type {Map<string, string>} */
  const sorts = new Map();
  const declared = new Set();
  collect(d, declared, sorts, preds);

  const indCount = [...sorts.values()].filter((s) => s === 'ind').length;
  const timeCount = [...sorts.values()].filter((s) => s === 'time').length;
  const freeNames = [...sorts.keys()].filter((nm) => !declared.has(nm));
  const entries = [...preds.entries()];

  // 单个 (n,m) 盒子的求值次数 ≈ 谓词解释数 × 个体名指派数 × 时间名指派数
  const comboEst = (n, m) => {
    let interps = 1;
    for (const [, arity] of entries) interps *= Math.pow(2, Math.pow(n, arity));
    return interps * Math.pow(n, indCount) * Math.pow(m, timeCount);
  };
  const totalEst = (N, M) => {
    let s = 0;
    for (let n = 1; n <= N; n++) for (let m = 1; m <= M; m++) s += comboEst(n, m);
    return s;
  };

  const needN = Math.min(Math.max(indCount, 1), maxInd);
  const needM = Math.min(Math.max(timeCount, 1), maxTime);
  let N = needN;
  let M = needM;
  while (totalEst(N, M) > maxWork && (N > 1 || M > 1)) {
    if (N > 1 && N >= M) N--;
    else if (M > 1) M--;
    else N--;
  }
  if (totalEst(N, M) > maxWork) {
    throw drsError(`搜索空间过大（预计求值 > ${maxWork} 次），请收紧界限或表达式`);
  }
  const complete = (indCount === 0 || N >= indCount) && (timeCount === 0 || M >= timeCount);

  let work = 0;
  for (let n = 1; n <= N; n++) {
    for (let m = 1; m <= M; m++) {
      for (const interp of interpModels(entries, n)) {
        const model = { n, m, interp, sorts };
        let found = false;
        everyAssign(freeNames, model, {}, (g) => {
          work += 1;
          if (work > maxWork) throw drsError(`搜索空间过大（求值 > ${maxWork} 次），请收紧界限或表达式`);
          if (drsTrue(d, model, g)) {
            found = true;
            return true;
          }
          return false;
        });
        if (found) return { sat: true, complete, bounds: { n, m }, witness: { individuals: n, timePoints: m } };
      }
    }
  }
  return { sat: false, complete, bounds: { n: N, m: M }, boundsExhausted: true };
}

function collect(d, declared, sorts, preds) {
  for (const r of d.refs) declared.add(r);
  for (const c of d.conds) collectCond(c, declared, sorts, preds);
}

function collectCond(c, declared, sorts, preds) {
  switch (c.k) {
    case 'atom': {
      const prev = preds.get(c.pred);
      if (prev === undefined) preds.set(c.pred, c.args.length);
      for (const a of c.args) sorts.set(a, 'ind');
      break;
    }
    case 'rel':
      for (const a of c.args) sorts.set(a, 'time');
      break;
    case 'not':
    case 'exists':
      collect(c.drs, declared, sorts, preds);
      break;
    case 'imp':
      collect(c.if, declared, sorts, preds);
      collect(c.then, declared, sorts, preds);
      break;
    case 'or':
      collectCond(c.left, declared, sorts, preds);
      collectCond(c.right, declared, sorts, preds);
      break;
    default:
      throw drsError(`未知条件类型 "${c.k}"`);
  }
}

// ---------------------------------------------------------------------------
// 词项数组 → DRS 翻译（嵌套量词由 scope 字段表达）
//
// 每个词 w[i]：
//   · 参照物 x{i}；谓词名 = w.pred ?? w.lemma_en ?? 'R{s3a}_{s3b}' ?? 'W{i}'（同名共用谓词）
//   · 量词取 s1 末字母：
//       A 全称 → imp(drs([x],[]), drs([],[谓词 + 时态 + 子条件]))   ≈ ∀x
//       E 否定 → not(drs([x],[谓词 + 时态 + 子条件]))               ≈ ¬∃x
//       O 存在 / I 定指 / U 未指定 → exists(drs([x],[...]))         ≈ ∃x
//   · w.tense = 'PAST'|'PRES'|'FUT' → 时态条件进入该词自己的辖域
//     （before(T,'now') / equal / after，因此否定可罩住时态 → 时态作用域）；
//     时名默认 t{i}，w.time 可指定共享时名（如 'e1'）以表达同一时刻
//   · w.scope = j（词下标）→ 本词条件嵌套进词 j 的辖域（A 的后件 / E 的否定内部 /
//     O·I·U 的存在内部），形成嵌套量词；成环抛 DRS_ERROR
// ---------------------------------------------------------------------------

const TENSE_REL = Object.freeze({ PAST: 'before', PRES: 'equal', FUT: 'after' });

function quantifierOf(s1) {
  if (typeof s1 === 'string' && s1.length >= 3 && 'AOEIU'.includes(s1[2])) return s1[2];
  return 'U';
}

function predNameOf(w, i) {
  if (typeof w.pred === 'string' && w.pred.length > 0) return w.pred;
  // 语言独立映射（公理⑤）：谓词名优先 lemma_zh（中文锚），lemma_en 仅作兼容 fallback，非语义锚。
  if (typeof w.lemma_zh === 'string' && w.lemma_zh.length > 0) return w.lemma_zh;
  if (typeof w.lemma_en === 'string' && w.lemma_en.length > 0) return w.lemma_en;
  if (Number.isInteger(w.s3a) && Number.isInteger(w.s3b)) return `R${w.s3a}_${w.s3b}`;
  return `W${i}`;
}

/**
 * 词项数组 → 顶层 DRS。
 * @param {Array<object>} words
 * @returns {object} DRS 表达式（已通过 validateDrs）
 */
export function wordsToDrs(words) {
  if (!Array.isArray(words)) throw drsError('words 必须是数组');

  const children = new Map(); // parent -> number[]
  const parentOf = new Map();
  words.forEach((w, i) => {
    if (!w || typeof w !== 'object') throw drsError(`词项 [${i}] 必须为对象`);
    if (w.scope !== undefined && w.scope !== null) {
      if (!Number.isInteger(w.scope) || w.scope < 0 || w.scope >= words.length) {
        throw drsError(`词项 [${i}].scope 非法：${w.scope}`);
      }
      if (w.scope === i) throw drsError(`词项 [${i}].scope 不能指向自身`);
      parentOf.set(i, w.scope);
      if (!children.has(w.scope)) children.set(w.scope, []);
      children.get(w.scope).push(i);
    }
  });

  // 环检测
  for (const start of parentOf.keys()) {
    const seen = new Set([start]);
    let cur = start;
    while (parentOf.has(cur)) {
      cur = parentOf.get(cur);
      if (seen.has(cur)) throw drsError(`词项 scope 成环（起点 ${start}）`);
      seen.add(cur);
    }
  }

  const emit = (i) => {
    const w = words[i];
    const name = `x${i}`;
    const inner = [atom(predNameOf(w, i), name)];
    const tenseRel = TENSE_REL[w.tense];
    if (tenseRel) inner.push(rel(tenseRel, (typeof w.time === 'string' && w.time.length > 0 ? w.time : `t${i}`), 'now'));
    for (const child of children.get(i) ?? []) inner.push(emit(child));

    switch (quantifierOf(w.s1)) {
      case 'A':
        return imp(drs([name], []), drs([], inner));
      case 'E':
        return not(drs([name], inner));
      default: // O 存在 / I 定指 / U 未指定
        return exists(drs([name], inner));
    }
  };

  const topConds = [];
  for (let i = 0; i < words.length; i++) {
    if (!parentOf.has(i)) topConds.push(emit(i));
  }
  const out = drs([], topConds);
  validateDrs(out);
  return out;
}

export default { drs, atom, rel, not, imp, or, exists, validateDrs, drsTrue, isSatisfiable, wordsToDrs, TEMPORAL_RELATIONS };
