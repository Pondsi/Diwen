/**
 * @file L4 最小协议状态机 —— C_S_L 框架的承诺-义务追踪（三轮：承诺 → 质询 → 回应）
 *
 * 设计约束：
 *  1) 纯函数式：applyMove 不修改传入 state，永远返回新 state（非法 move 时返回原 state 引用）；
 *  2) 状态可序列化：全部为普通对象 / 数组 / 字符串 / 数字 / 布尔，JSON.stringify → JSON.parse 无损；
 *  3) 最小内核：只做「谁承诺了什么、谁欠谁一个回应、是否自相矛盾」三件事，不做推理。
 *
 * @module validate/l4
 */

/**
 * 协议允许的言语行为（move）类型。
 * @type {ReadonlyArray<string>}
 */
export const MOVES = ['ASSERT', 'COMMIT', 'CHALLENGE', 'RESPOND', 'WITHDRAW', 'DECLARE'];

/** 承诺（commitment）的生命周期状态。 @type {ReadonlyArray<string>} */
const COMMITMENT_STATUS = ['open', 'defended', 'withdrawn', 'breached'];

/** 义务（obligation）的生命周期状态。 @type {ReadonlyArray<string>} */
const OBLIGATION_STATUS = ['open', 'closed', 'breached'];

/** 否定词前缀（中英文 + 逻辑符号），用于判定命题极性与矛盾。 @type {string[]} */
const NEGATION_TOKENS = ['\u00ac', '!', '~', '\u975e', '\u4e0d', 'not'];

/**
 * 深拷贝：走 JSON 往返，顺带保证 state 始终是「可序列化」的。
 * @template T
 * @param {T} value 任意可序列化值
 * @returns {T} 深拷贝副本
 */
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * 归一化命题：剥离否定前缀，得到「基命题 + 极性」。
 * 例：`not-p1` → { key: 'p1', polarity: -1 }；`p1` → { key: 'p1', polarity: 1 }。
 * @param {unknown} raw 原始命题
 * @returns {{key: string, polarity: number}} 归一化结果；key 为空串表示命题缺失
 */
function normalizeProposition(raw) {
  let text = String(raw === undefined || raw === null ? '' : raw).trim();
  let polarity = 1;
  let stripped = true;
  while (stripped) {
    stripped = false;
    const lower = text.toLowerCase();
    for (const token of NEGATION_TOKENS) {
      const t = token.toLowerCase();
      if (lower.startsWith(t) && text.length > token.length) {
        const rest = text.slice(token.length).replace(/^[\s\-:：]+/, '').trim();
        if (rest) {
          text = rest;
          polarity = -polarity;
          stripped = true;
          break;
        }
      }
    }
  }
  const key = text.replace(/\s+/g, ' ').toLowerCase();
  return { key, polarity };
}

/**
 * 创建一个空协议状态。
 * @param {object} [opts] 预留配置项
 * @param {string} [opts.protocolId] 协议标识，默认 'L4-CSL'
 * @returns {{protocolId: string, turn: number, seq: number, commitments: Object<string, object>, obligations: object[], history: object[], closed: object[], assertions: object[]}} 全新状态
 */
export function createProtocol(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  return {
    protocolId: typeof o.protocolId === 'string' && o.protocolId ? o.protocolId : 'L4-CSL',
    turn: 0,
    seq: 0,
    /** @type {Object<string, {id:string, agent:string, proposition:string, evidence:(string|null), status:string, turn:number, challengedBy:(string|null)}>} */
    commitments: {},
    /** @type {Array<{id:string, commitmentId:string, agent:string, kind:string, status:string, turn:number, closedTurn:(number|null)}>} */
    obligations: [],
    /** @type {Array<object>} 全部已发生的 move（按时间序） */
    history: [],
    /** @type {Array<object>} 已关闭的义务记录 */
    closed: [],
    /** @type {Array<{agent:string, proposition:string, key:string, polarity:number, move:string, turn:number}>} 断言集（用于矛盾检测） */
    assertions: [],
    /** @type {Array<{type:string, obligationId:string, commitmentId:string, agent:string, turn:number, deadline?:number}>} 违约记录（OVERDUE 逾期 / RENEGE 撤销被质询承诺） */
    breaches: [],
    /** 回应义务的默认期限（轮数）；deadline = 质询轮次 + deadlineTurns。 @type {number} */
    deadlineTurns: (o.deadlineTurns !== undefined && Number(o.deadlineTurns) > 0 ? Number(o.deadlineTurns) : 2),
  };
}

/**
 * 生成唯一 id（依赖 state.seq，序列化后继续递增不会重号）。
 * @param {object} state 状态
 * @param {string} prefix id 前缀
 * @returns {string} 形如 `c1` / `o2`
 */
function nextId(state, prefix) {
  state.seq = (Number(state.seq) || 0) + 1;
  return prefix + state.seq;
}

/**
 * 判断对象是否像一个协议状态（缺失字段时按空状态补齐，便于反序列化后直接使用）。
 * @param {unknown} value 待判断值
 * @returns {boolean} 是否为对象
 */
function isStateLike(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 取承诺快照（数组，按创建顺序）。
 * @param {object} state 协议状态
 * @returns {Array<object>} 承诺副本数组
 */
export function commitments(state) {
  if (!isStateLike(state) || !isStateLike(state.commitments)) return [];
  return Object.keys(state.commitments).map((id) => clone(state.commitments[id]));
}

/**
 * 取仍然开放（未回应）的义务列表。
 * @param {object} state 协议状态
 * @returns {Array<object>} 开放义务副本数组
 */
export function openObligations(state) {
  if (!isStateLike(state) || !Array.isArray(state.obligations)) return [];
  return state.obligations.filter((ob) => ob && ob.status === 'open').map((ob) => clone(ob));
}

/**
 * 一致性判定：
 *  ① 不存在未关闭的义务；
 *  ② 不存在自相矛盾断言（同一 agent 同时对 p 与 not-p 表态）。
 * @param {object} state 协议状态
 * @returns {boolean} 是否一致
 */
export function isConsistent(state) {
  if (!isStateLike(state)) return false;
  if (Array.isArray(state.breaches) && state.breaches.length > 0) return false;
  if (openObligations(state).length > 0) return false;
  const seen = new Map();
  const list = Array.isArray(state.assertions) ? state.assertions : [];
  for (const item of list) {
    if (!item || !item.agent || !item.key) continue;
    const key = item.agent + '\u0000' + item.key;
    const set = seen.get(key) || new Set();
    set.add(item.polarity >= 0 ? 1 : -1);
    seen.set(key, set);
    if (set.has(1) && set.has(-1)) return false;
  }
  return true;
}

/**
 * 应用一条 move，返回新状态（不可变更新）。
 *
 * 校验规则：
 *  - move 类型不在 MOVES 中 → `UNKNOWN_MOVE`
 *  - 缺少 agent → `MISSING_AGENT`
 *  - COMMIT / ASSERT 缺少命题 → `MISSING_PROPOSITION`
 *  - CHALLENGE 的 target 缺失或不是已存在的承诺 → `CHALLENGE_TARGET_MISSING`
 *  - RESPOND 找不到匹配的未关闭义务 → `UNEXPECTED_RESPONSE`
 *  - WITHDRAW 的 target 缺失 → `WITHDRAW_TARGET_MISSING`；非本人承诺 → `WITHDRAW_NOT_OWNER`
 *
 * @param {object} state 当前状态（不会被修改）
 * @param {{move:string, agent?:string, proposition?:string, evidence?:string, target?:string}} move 言语行为
 * @returns {{state: object, ok: boolean, violations: Array<{type:string, message:string, turn:number, index?:number}>}} 结果
 */
export function applyMove(state, move) {
  const base = isStateLike(state) ? state : createProtocol();
  const violations = [];

  if (!move || typeof move !== 'object' || Array.isArray(move)) {
    return {
      state: base,
      ok: false,
      violations: [{ type: 'UNKNOWN_MOVE', message: 'move 必须是对象', turn: base.turn || 0 }],
    };
  }

  const rawTypeRaw = typeof move.move === 'string' ? move.move : (typeof move.type === 'string' ? move.type : '');
  const rawType = rawTypeRaw.trim().toUpperCase();
  if (!MOVES.includes(rawType)) {
    return {
      state: base,
      ok: false,
      violations: [
        { type: 'UNKNOWN_MOVE', message: '未知的 move 类型：' + String(move.move), turn: base.turn || 0 },
      ],
    };
  }

  const next = clone(base);
  if (!isStateLike(next.commitments)) next.commitments = {};
  if (!Array.isArray(next.obligations)) next.obligations = [];
  if (!Array.isArray(next.history)) next.history = [];
  if (!Array.isArray(next.closed)) next.closed = [];
  if (!Array.isArray(next.assertions)) next.assertions = [];
  if (!Array.isArray(next.breaches)) next.breaches = [];
  if (!(Number(next.deadlineTurns) > 0)) next.deadlineTurns = 2;
  next.turn = (Number(next.turn) || 0) + 1;
  const turn = next.turn;
  // 轮次推进后先做违约检测：逾期未回应的义务转为 breached
  markBreaches(next);

  const agent =
    typeof move.agent === 'string' && move.agent.trim() ? move.agent.trim() : null;
  const propRaw = typeof move.proposition === 'string' ? move.proposition : (typeof move.content === 'string' ? move.content : '');
  const proposition = propRaw.trim();
  const evidence = typeof move.evidence === 'string' && move.evidence ? move.evidence : null;
  const target = typeof move.target === 'string' && move.target ? move.target.trim() : null;

  const push = (type, message) => {
    violations.push({ type, message, turn });
  };

  if (!agent && rawType !== 'DECLARE') {
    push('MISSING_AGENT', '该 move 必须指定 agent');
  }

  switch (rawType) {
    case 'ASSERT':
    case 'COMMIT': {
      if (!proposition) {
        push('MISSING_PROPOSITION', rawType + ' 必须给出 proposition');
        break;
      }
      const norm = normalizeProposition(proposition);
      next.assertions.push({
        agent,
        proposition,
        key: norm.key,
        polarity: norm.polarity,
        move: rawType,
        turn,
      });
      next.history.push({ turn, move: rawType, agent, proposition, evidence, target: null, ok: true });

      if (rawType === 'COMMIT') {
        const id = nextId(next, 'c');
        next.commitments[id] = {
          id,
          agent,
          proposition,
          evidence,
          status: 'open',
          turn,
          challengedBy: null,
        };
      }
      break;
    }

    case 'CHALLENGE': {
      if (!target || !next.commitments[target]) {
        push('CHALLENGE_TARGET_MISSING', '质询目标不存在：' + String(move.target));
        break;
      }
      const targetCommitment = next.commitments[target];
      if (targetCommitment.status === 'withdrawn') {
        push('CHALLENGE_TARGET_MISSING', '质询目标已被撤销：' + target);
        break;
      }
      const obId = nextId(next, 'o');
      next.obligations.push({
        id: obId,
        commitmentId: target,
        agent: targetCommitment.agent, // 被质询者负有回应义务
        challenger: agent,
        kind: 'CHALLENGE_RESPONSE',
        status: 'open',
        turn,
        deadline: turn + (Number(next.deadlineTurns) > 0 ? Number(next.deadlineTurns) : 2),
        closedTurn: null,
      });
      targetCommitment.status = 'open';
      targetCommitment.challengedBy = agent;
      next.history.push({ turn, move: 'CHALLENGE', agent, proposition, evidence, target, ok: true });
      break;
    }

    case 'RESPOND': {
      const open = next.obligations.filter((ob) => ob && ob.status === 'open');
      let matched = null;
      if (target) {
        matched =
          open.find((ob) => ob.id === target || ob.commitmentId === target) || null;
      } else {
        matched = open.find((ob) => ob.agent === agent) || null;
      }
      if (!matched || (agent && matched.agent !== agent)) {
        push('UNEXPECTED_RESPONSE', '没有匹配的未关闭义务：' + String(move.target));
        break;
      }
      matched.status = 'closed';
      matched.closedTurn = turn;
      const cm = next.commitments[matched.commitmentId];
      if (cm) cm.status = 'defended';
      next.closed.push({
        obligationId: matched.id,
        commitmentId: matched.commitmentId,
        agent,
        turn,
      });
      const norm = normalizeProposition(proposition || (cm ? cm.proposition : ''));
      if (proposition) {
        next.assertions.push({
          agent,
          proposition,
          key: norm.key,
          polarity: norm.polarity,
          move: 'RESPOND',
          turn,
        });
      }
      next.history.push({ turn, move: 'RESPOND', agent, proposition, evidence, target, ok: true });
      break;
    }

    case 'WITHDRAW': {
      if (!target || !next.commitments[target]) {
        push('WITHDRAW_TARGET_MISSING', '撤销目标不存在：' + String(move.target));
        break;
      }
      const cm = next.commitments[target];
      if (cm.agent !== agent) {
        push('WITHDRAW_NOT_OWNER', '只能撤销自己发出的承诺：' + target);
        break;
      }
      if (cm.status === 'withdrawn') {
        push('WITHDRAW_ALREADY_WITHDRAWN', '该承诺已被撤销：' + target);
        break;
      }
      cm.status = 'withdrawn';
      cm.withdrawnTurn = turn;
      for (const ob of next.obligations) {
        if (ob.status === 'open' && ob.commitmentId === target) {
          const reneged = !!cm.challengedBy;
          ob.status = 'closed';
          ob.closedTurn = turn;
          next.closed.push({
            obligationId: ob.id,
            commitmentId: target,
            agent: ob.agent,
            turn,
            reason: reneged ? 'renege' : 'withdraw',
          });
          if (reneged) {
            // 撤销被质询承诺 = RENEGE 违约
            next.breaches.push({ type: 'RENEGE', obligationId: ob.id, commitmentId: target, agent: ob.agent, turn });
          }
        }
      }
      next.history.push({ turn, move: 'WITHDRAW', agent, proposition, evidence, target, ok: true });
      break;
    }

    case 'DECLARE': {
      next.history.push({
        turn,
        move: 'DECLARE',
        agent: agent || 'system',
        proposition,
        evidence,
        target,
        ok: true,
      });
      break;
    }

    default:
      push('UNKNOWN_MOVE', '未知的 move 类型：' + rawType);
  }

  if (violations.length > 0) {
    // 非法 move：状态保持不变（返回原引用，保证调用方看到「没有发生」）
    return { state: base, ok: false, violations };
  }

  return { state: next, ok: true, violations: [] };
}

/**
 * 违约检测（内部，原地修改 state 副本）：
 *  - OVERDUE：义务 deadline 被轮次越过仍未回应 → 义务与承诺均转 breached。
 * @param {object} state 已是可变副本的状态
 */
function markBreaches(state) {
  if (!Array.isArray(state.obligations)) state.obligations = [];
  if (!Array.isArray(state.breaches)) state.breaches = [];
  const now = Number(state.turn) || 0;
  for (const ob of state.obligations) {
    if (ob && ob.status === 'open' && Number.isFinite(ob.deadline) && now > ob.deadline) {
      ob.status = 'breached';
      state.breaches.push({
        type: 'OVERDUE',
        obligationId: ob.id,
        commitmentId: ob.commitmentId,
        agent: ob.agent,
        turn: now,
        deadline: ob.deadline,
      });
      const cm = isStateLike(state.commitments) ? state.commitments[ob.commitmentId] : null;
      if (cm && cm.status !== 'withdrawn') cm.status = 'breached';
    }
  }
}

/**
 * 违约检测（纯函数）：返回检测后的新状态，不修改传入值。
 * 幂等：已 breached 的义务不再重复记录。
 * @param {object} state 协议状态
 * @returns {object} 新状态
 */
export function detectBreaches(state) {
  const base = isStateLike(state) ? state : createProtocol();
  const next = clone(base);
  if (!Array.isArray(next.obligations)) next.obligations = [];
  if (!Array.isArray(next.breaches)) next.breaches = [];
  markBreaches(next);
  return next;
}

/**
 * 取违约记录列表（副本）。
 * @param {object} state 协议状态
 * @returns {Array<{type:string, obligationId:string, commitmentId:string, agent:string, turn:number}>} 违约记录
 */
export function breaches(state) {
  if (!isStateLike(state) || !Array.isArray(state.breaches)) return [];
  return clone(state.breaches);
}

/**
 * 状态转移表（可导出）：覆盖承诺 / 义务 / 全局三个实体的全部合法转移与违约路径。
 * event 为触发事件（move 类型或「轮次超过 deadline」）。
 * @returns {Array<{entity:string, from:string, event:string, to:string, guard:string, effect:string}>} 转移表行
 */
export function transitionTable() {
  return [
    { entity: 'commitment', from: '(新建)', event: 'COMMIT', to: 'open', guard: 'agent 与 proposition 齐备', effect: '创建承诺并写入断言集' },
    { entity: 'commitment', from: 'open', event: 'CHALLENGE', to: 'open', guard: '目标承诺存在且未撤销', effect: '记录 challengedBy；生成 CHALLENGE_RESPONSE 义务（deadline=当前轮+deadlineTurns）' },
    { entity: 'commitment', from: 'open', event: 'RESPOND', to: 'defended', guard: '存在匹配的开放义务', effect: '关闭义务；承诺转 defended' },
    { entity: 'commitment', from: 'open/defended', event: 'WITHDRAW', to: 'withdrawn', guard: '本人撤销且无开放义务', effect: '撤销承诺；保持一致' },
    { entity: 'commitment', from: 'open/defended', event: 'WITHDRAW', to: 'withdrawn', guard: '本人撤销但存在开放义务', effect: '撤销承诺；记 RENEGE 违约并关闭义务（reason=renege）' },
    { entity: 'commitment', from: 'open', event: '轮次超过 deadline', to: 'breached', guard: '挑战义务未按期回应', effect: '记 OVERDUE 违约；义务与承诺同转 breached' },
    { entity: 'commitment', from: 'withdrawn', event: 'CHALLENGE', to: '(拒绝)', guard: '目标已撤销', effect: '抛 CHALLENGE_TARGET_MISSING' },
    { entity: 'obligation', from: '(新建 by CHALLENGE)', event: 'CHALLENGE', to: 'open', guard: '目标承诺存在且未撤销', effect: '被质询者负回应义务；deadline=当前轮+deadlineTurns' },
    { entity: 'obligation', from: 'open', event: 'RESPOND', to: 'closed', guard: '义务所属 agent 回应', effect: 'closedTurn=当前轮；承诺转 defended' },
    { entity: 'obligation', from: 'open', event: 'WITHDRAW', to: 'closed', guard: '承诺被撤销且未受质询', effect: 'reason=withdraw；无违约' },
    { entity: 'obligation', from: 'open', event: 'WITHDRAW', to: 'closed', guard: '承诺被撤销且曾受质询', effect: 'reason=renege；记 RENEGE 违约' },
    { entity: 'obligation', from: 'open', event: '轮次超过 deadline', to: 'breached', guard: '未按期回应', effect: '记 OVERDUE 违约' },
    { entity: 'state', from: '(任意)', event: 'DECLARE', to: '不变', guard: '无约束', effect: '仅记录入 history' },
    { entity: 'state', from: '(任意)', event: 'ASSERT', to: '不变', guard: 'proposition 齐备', effect: '仅写入断言集（供矛盾检测）' },
  ];
}

/**
 * 导出状态转移表。
 * @param {'json'|'csv'|'markdown'} [format='json'] 导出格式
 * @returns {string} 转移表文本
 * @throws {Error} 未知格式抛 `EXPORT_FORMAT_ERROR`
 */
export function exportTransitionTable(format = 'json') {
  const rows = transitionTable();
  const f = String(format === undefined || format === null ? 'json' : format).trim().toLowerCase();
  if (f === 'json') return JSON.stringify(rows, null, 2);
  if (f === 'csv') {
    const head = 'entity,from,event,to,guard,effect';
    return [head]
      .concat(rows.map((r) => [r.entity, r.from, r.event, r.to, r.guard, r.effect].join(',')))
      .join('\r\n');
  }
  if (f === 'markdown') {
    const head = '| entity | from | event | to | guard | effect |';
    const sep = '| --- | --- | --- | --- | --- | --- |';
    return [head, sep]
      .concat(rows.map((r) => '| ' + [r.entity, r.from, r.event, r.to, r.guard, r.effect].join(' | ') + ' |'))
      .join('\r\n');
  }
  throw new Error('EXPORT_FORMAT_ERROR: 未知导出格式：' + String(format));
}

/**
 * 跑一段对话：逐条 applyMove，收集违规与逐轮记录。
 * ok = 全部 move 合法 且 终态一致（无开放义务、无自相矛盾）。
 * @param {Array<object>} moves move 序列
 * @returns {{ok:boolean, state:object, violations:Array<object>, transcript:Array<object>}} 结果
 */
export function runDialogue(moves) {
  let state = createProtocol();
  const violations = [];
  const transcript = [];
  const list = Array.isArray(moves) ? moves : [];

  for (let i = 0; i < list.length; i += 1) {
    const result = applyMove(state, list[i]);
    state = result.state;
    if (!result.ok) {
      for (const v of result.violations) {
        violations.push(Object.assign({ index: i }, v));
      }
    }
    transcript.push({
      index: i,
      turn: state.turn,
      move: list[i] === undefined ? null : list[i],
      ok: result.ok,
      violations: result.violations,
    });
  }

  const ok = violations.length === 0 && isConsistent(state);
  return { ok, state, violations, transcript };
}
