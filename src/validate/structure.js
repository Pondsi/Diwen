// 结构层校验（P0）：词级 scope 树 + tense/time 的确定性检查。
//
// 设计取向：
//   1) 只做"能判定"的检查：下标合法性、自指、成环、枚举值、空时间点。
//   2) 纯函数、无副作用、不读文件；错误路径与 L1 schema 保持同形
//      （{ path, keyword, message }），便于上层统一合并。
//   3) 不改动 9 格与渲染：结构字段只在机器层，视觉层永远是派生视图。

export const TENSES = Object.freeze(['PAST', 'PRES', 'FUT']);

/**
 * 校验 words 的结构字段。
 * @param {Array<object>} words
 * @returns {{valid: boolean, errors: Array<{path: string, keyword: string, message: string}>}}
 */
export function checkStructure(words) {
  const errors = [];
  const push = (path, keyword, message) => errors.push({ path, keyword, message });

  if (!Array.isArray(words)) {
    push('$.words', 'structure', 'words 必须是数组');
    return { valid: false, errors };
  }

  const n = words.length;
  const parent = new Map();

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

  return { valid: errors.length === 0, errors };
}

/** 取每个词的父下标（无父返回 null），供上层构建树使用 */
export function parentsOf(words) {
  return (Array.isArray(words) ? words : []).map((w) => {
    if (w === null || typeof w !== 'object') return null;
    return Number.isInteger(w.scope) ? w.scope : null;
  });
}
