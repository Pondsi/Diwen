// 结构层校验（P0）：词级 scope 树 + tense/time 的确定性检查。
//
// 设计取向：
//   1) 只做"能判定"的检查：下标合法性、自指、成环、枚举值、空时间点。
//   2) 纯函数、无副作用、不读文件；错误路径与 L1 schema 保持同形
//      （{ path, keyword, message }），便于上层统一合并。
//   3) 不改动 9 格与渲染：结构字段只在机器层，视觉层永远是派生视图。


/** patch 允许的标量字段（单一来源：schema 加载时据此覆盖） */
export const SCALAR_PATCH_FIELDS = Object.freeze(['s1', 's2', 's3a', 's3b', 's4', 's5', 's6', 's7', 'scope', 'tense', 'time', 'wid', 'grounding_id']);
export const TENSES = Object.freeze(['PAST', 'PRES', 'FUT']);
export const RELATION_TYPES = Object.freeze(['ARG', 'MOD', 'CAUSAL', 'COREF', 'SCOPE', 'EVIDENCE']);
export const BFO_REF_TYPES = Object.freeze([
  'Object', 'ObjectAggregate', 'FiatObjectPart', 'MaterialEntity', 'Site',
  'Continuant', 'Quality', 'SpatialRegion', 'Disposition', 'Role', 'Function',
  'GenericallyDependentContinuant', 'Process', 'ProcessBoundary',
  'TemporalRegion', 'SpatiotemporalRegion', 'Occurrent', 'Any',
]);

const WID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const SCHEME_RE = /^[a-z][a-z0-9._-]{0,31}$/;

/**
 * 校验 words 的结构字段。
 * @param {Array<object>} words
 * @returns {{valid: boolean, errors: Array<{path: string, keyword: string, message: string}>}}
 */
export function checkStructure(words, relations = [], patch = []) {
  const errors = [];
  const push = (path, keyword, message) => errors.push({ path, keyword, message });

  if (!Array.isArray(words)) {
    push('$.words', 'structure', 'words 必须是数组');
    return { valid: false, errors };
  }

  const n = words.length;
  const parent = new Map();
  const nodeIds = new Set();

  words.forEach((w, i) => {
    if (w === null || typeof w !== 'object' || Array.isArray(w)) {
      push(`$.words[${i}]`, 'structure', '词项必须是对象');
      return;
    }
    if (w.scope !== undefined) {
      if (!Number.isInteger(w.scope)) {
        push(`$.words[${i}].scope`, 'scope', 'scope 必须是整数下标');
      } else if (w.scope < 0 || w.scope >= n) {
        push(`$.words[${i}].scope`, 'scope', `scope 越界：${w.scope} 不在 0..${n - 1}`);
      } else if (w.scope === i) {
        push(`$.words[${i}].scope`, 'scope', 'scope 不能指向自身');
      } else {
        parent.set(i, w.scope);
      }
    }
    if (w.tense !== undefined && !TENSES.includes(w.tense)) {
      push(`$.words[${i}].tense`, 'tense', `tense 非法：${String(w.tense)}`);
    }
    if (w.time !== undefined && (typeof w.time !== 'string' || w.time.length === 0)) {
      push(`$.words[${i}].time`, 'time', 'time 必须是非空字符串');
    }
    if (w.wid !== undefined) {
      if (typeof w.wid !== 'string' || !WID_RE.test(w.wid)) {
        push(`$.words[${i}].wid`, 'wid', 'wid 必须是字母开头、仅含字母数字下划线连字符（≤32）');
      } else if (nodeIds.has(w.wid)) {
        push(`$.words[${i}].wid`, 'wid', `wid 重复：${w.wid}`);
      } else {
        nodeIds.add(w.wid);
      }
    }
    if (w.ref !== undefined) {
      const r = w.ref;
      if (r === null || typeof r !== 'object' || Array.isArray(r)) {
        push(`$.words[${i}].ref`, 'ref', 'ref 必须是对象');
      } else {
        if (typeof r.scheme !== 'string' || !SCHEME_RE.test(r.scheme)) {
          push(`$.words[${i}].ref.scheme`, 'ref', 'ref.scheme 非法（小写开头，≤32）');
        }
        if (typeof r.id !== 'string' || r.id.length === 0) {
          push(`$.words[${i}].ref.id`, 'ref', 'ref.id 必须是非空字符串');
        }
        if (!BFO_REF_TYPES.includes(r.type)) {
          push(`$.words[${i}].ref.type`, 'ref', `ref.type 必须是合法 BFO 类型，实为 ${String(r.type)}`);
        }
      }
    }
    if (w.confidence !== undefined) {
      const c = w.confidence;
      if (c === null || typeof c !== 'object' || Array.isArray(c)) {
        push(`$.words[${i}].confidence`, 'confidence', 'confidence 必须是对象');
      } else {
        const lo = c.lower;
        const hi = c.upper;
        if (lo !== undefined && (typeof lo !== 'number' || lo < 0 || lo > 1)) {
          push(`$.words[${i}].confidence.lower`, 'confidence', 'lower 必须是 0..1 的数字');
        }
        if (hi !== undefined && (typeof hi !== 'number' || hi < 0 || hi > 1)) {
          push(`$.words[${i}].confidence.upper`, 'confidence', 'upper 必须是 0..1 的数字');
        }
        if (typeof lo === 'number' && typeof hi === 'number' && lo > hi) {
          push(`$.words[${i}].confidence`, 'confidence', 'lower 不得大于 upper');
        }
      }
    }
  });

  // 成环检测：每个环只报一次（按环内最小下标记账）
  const reported = new Set();
  for (const start of parent.keys()) {
    const seen = new Set([start]);
    let cur = start;
    while (parent.has(cur)) {
      cur = parent.get(cur);
      if (seen.has(cur)) {
        const cycle = [...seen].sort((a, b) => a - b);
        const key = cycle.join(',');
        if (!reported.has(key)) {
          reported.add(key);
          push('$.words', 'scope', `scope 成环：${cycle.map((x) => `[${x}]`).join(' → ')}`);
        }
        break;
      }
      seen.add(cur);
    }
  }

  // 关系图：端点必须存在（wid 优先，否则 w<index>），不得自环，类型合法
  const ids = new Set(words.map((w, i) => (w && typeof w === 'object' && typeof w.wid === 'string' ? w.wid : `w${i}`)));
  if (relations !== undefined && relations !== null) {
    if (!Array.isArray(relations)) {
      push('$.relations', 'relations', 'relations 必须是数组');
    } else {
      relations.forEach((e, k) => {
        const at = `$.relations[${k}]`;
        if (e === null || typeof e !== 'object' || Array.isArray(e)) {
          push(at, 'relations', '关系必须是对象');
          return;
        }
        if (typeof e.from !== 'string' || e.from.length === 0) push(at + '.from', 'relations', 'from 必须是非空字符串');
        if (typeof e.to !== 'string' || e.to.length === 0) push(at + '.to', 'relations', 'to 必须是非空字符串');
        if (!RELATION_TYPES.includes(e.type)) push(at + '.type', 'relations', `关系类型非法：${String(e.type)}`);
        if (typeof e.from === 'string' && typeof e.to === 'string' && e.from === e.to) {
          push(at, 'relations', '关系不得自环');
        }
        if (typeof e.from === 'string' && e.from.length > 0 && !ids.has(e.from)) {
          push(at + '.from', 'relations', `未知端点：${e.from}`);
        }
        if (typeof e.to === 'string' && e.to.length > 0 && !ids.has(e.to)) {
          push(at + '.to', 'relations', `未知端点：${e.to}`);
        }
      });
    }
  }

  // patch：下标必须落在现有词上；字段与取值类型必须匹配
  if (patch !== undefined && patch !== null) {
    if (!Array.isArray(patch)) {
      push('$.patch', 'patch', 'patch 必须是数组');
    } else {
      const SCALAR_FIELDS = new Set(SCALAR_PATCH_FIELDS);
      patch.forEach((p, k) => {
        const at = `$.patch[${k}]`;
        if (p === null || typeof p !== 'object' || Array.isArray(p)) {
          push(at, 'patch', '补丁项必须是对象');
          return;
        }
        if (!Number.isInteger(p.word_index) || p.word_index < 0 || p.word_index >= n) {
          push(at + '.word_index', 'patch', `word_index 必须是 0..${n - 1} 的整数`);
        }
        if (!SCALAR_FIELDS.has(p.field)) {
          push(at + '.field', 'patch', `不支持的补丁字段：${String(p.field)}`);
        }
        const isIntField = p.field === 's3a' || p.field === 's3b' || p.field === 'scope';
        if (isIntField && !Number.isInteger(p.value)) {
          push(at + '.value', 'patch', `${p.field} 的补丁值必须是整数`);
        }
        if (!isIntField && typeof p.value !== 'string') {
          push(at + '.value', 'patch', `${String(p.field)} 的补丁值必须是字符串`);
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

/** 取每个词的父下标（无父返回 null），供上层构建树使用 */
export function parentsOf(words) {
  return (Array.isArray(words) ? words : []).map((w) => {
    if (w === null || typeof w !== 'object') return null;
    return Number.isInteger(w.scope) ? w.scope : null;
  });
}
