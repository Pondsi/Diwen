// 中文分词边界层 + DP 最大覆盖匹配
//
// 设计目标（2026-11-16 主人批准）：
//   1. 用 DP 求「最大覆盖切分」，替代贪心最长匹配（贪心不保证全局最优，有构造性反例）
//   2. 用 jieba 分词确定词边界，只保留与词边界对齐的 span，消除词内单字误绑
//   3. 仅对中文（zh / zh-TW）启用；日语/韩语/泰语保持现状不动
//
// 数学边界（写清楚，避免误解）：
//   - DP 在目标函数「最大化被覆盖字符数」下严格最优（可归纳证明）。
//   - 「哪种切分在语义上正确」不能由算法保证，需外部语言知识 —— 由分词器提供。
//   - 本模块 = DP（可证最优） + 分词器（外部语言知识），职责分离。

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let _jieba = null;
try {
  const { Jieba } = require('@node-rs/jieba');
  const { dict } = require('@node-rs/jieba/dict.js');
  _jieba = Jieba.withDict(dict);
} catch {
  _jieba = null;
}

export function segmenterAvailable() {
  return _jieba !== null;
}

/** 返回 jieba 分词结果（含字符区间）。缓存以文本为键。 */
const _cache = new Map();
const CACHE_LIMIT = 5000;

export function segmentWithBounds(text) {
  if (!_jieba) return null;
  const cached = _cache.get(text);
  if (cached) return cached;

  // cutForSearch 输出可重叠且非严格位置顺序（会先给子词再给长词）。
  // 因此不能用一个单调前进的游标去定位——那样在遇到回退的长词时会错位丢词。
  // 做法：对每个 token 从头部搜索；若同一 token 多次出现，用出现次数占位避免重复落到同一位置。
  const tokens = _jieba.cutForSearch(text);
  const used = new Map(); // token -> 已使用次数
  const bounds = [];
  for (const tk of tokens) {
    if (!tk) continue;
    const nth = used.get(tk) || 0;
    let idx = -1;
    let from = 0;
    for (let k = 0; k <= nth; k += 1) {
      idx = text.indexOf(tk, from);
      if (idx < 0) break;
      from = idx + 1;
    }
    if (idx < 0) {
      // 实词在文本中找不到（不应发生），跳过
      continue;
    }
    used.set(tk, nth + 1);
    bounds.push({ start: idx, end: idx + tk.length, text: tk });
  }

  if (_cache.size >= CACHE_LIMIT) _cache.clear();
  _cache.set(text, bounds);
  return bounds;
}

/**
 * DP 最大覆盖切分。
 *
 * 目标函数：在给定词表 matchers 下，选择一组互不重叠的匹配，
 *          使被覆盖的字符总数最大；覆盖数相同时取冲突更少者（span 数更少）。
 *
 * 状态定义：dp[i] = 前 i 个字符能获得的最佳结果
 *          dp[i] = { chars, spans }   —— chars 为覆盖字符数，spans 为所选匹配列表
 * 转移：dp[i] 可由 dp[i-1]（第 i 位置不匹配）或 dp[i-len]（在此处匹配一个长度 len 的词形）得到
 * 最优性：对位置 i 归纳。任一最优解在位置 i 要么不用第 i 字结尾的匹配（由 dp[i-1] 覆盖），
 *        要么用一个恰好在此结束的匹配 m（由 dp[i-len] + m 覆盖）。两种情形都被转移枚举，
 *        故 dp[n] 必为全局最优。∎
 *
 * 与贪心的差别：贪心每步取最长，可能因局部最优导致整体覆盖变差；
 *              DP 枚举所有可能，保证全局最大覆盖。
 */
export function dpMaxCoverage(text, matchers, opts = {}) {
  const n = text.length;
  const minLen = opts.minLen ?? 1;
  // 按起点索引候选匹配，减少重复扫描
  const byStart = new Map();
  for (const m of matchers) {
    const s = m.surface;
    let from = 0;
    while (true) {
      const idx = text.indexOf(s, from);
      if (idx < 0) break;
      if (!byStart.has(idx)) byStart.set(idx, []);
      byStart.get(idx).push(m);
      from = idx + 1;
    }
  }

  // 标准前向 DP：
  //   dp[k] = 前 k 个字符能获得的最大覆盖字符数
  //   dp[k] 的候选来源：
  //     (a) dp[k-1]（第 k 个字符不参与任何匹配）
  //     (b) 对每个以 k 结尾的匹配 m（长度 len）：dp[k-len] + len
  //   最优性归纳：任一最优解要么不含以 k 结尾的匹配（情形 a），
  //   要么含某个 m（情形 b）。两种都被枚举，故 dp[n] 为全局最优。∎
  const dpChars = new Int32Array(n + 1);
  const dpCount = new Int32Array(n + 1);
  const choice = new Array(n + 1).fill(null); // { start, matcher } 或 null

  // 按结束位置索引候选匹配
  const byEnd = new Map();
  for (const m of matchers) {
    const s = m.surface;
    if (s.length < minLen) continue;
    let from = 0;
    while (true) {
      const idx = text.indexOf(s, from);
      if (idx < 0) break;
      const e = idx + s.length;
      if (!byEnd.has(e)) byEnd.set(e, []);
      byEnd.get(e).push({ start: idx, matcher: m });
      from = idx + 1;
    }
  }

  for (let k = 1; k <= n; k += 1) {
    // 情形 a：第 k 字符不参与匹配
    dpChars[k] = dpChars[k - 1];
    dpCount[k] = dpCount[k - 1];
    choice[k] = null;

    // 情形 b：枚举所有在此结束的匹配
    const cands = byEnd.get(k) || [];
    for (const c of cands) {
      const len = k - c.start;
      const chars = dpChars[c.start] + len;
      const count = dpCount[c.start] + 1;
      // 覆盖字符更多优先；相同则 span 更少（更整块）优先
      if (chars > dpChars[k] || (chars === dpChars[k] && count < dpCount[k])) {
        dpChars[k] = chars;
        dpCount[k] = count;
        choice[k] = c;
      }
    }
  }

  // 回溯
  const picked = [];
  let i = n;
  while (i > 0) {
    const c = choice[i];
    if (c) {
      picked.push({ start: c.start, end: i, matcher: c.matcher });
      i = c.start;
    } else {
      i -= 1;
    }
  }
  picked.reverse();
  return { spans: picked, coveredChars: dpChars[n], spanCount: picked.length };
}

/**
 * 判断 span 是否与分词边界对齐。
 *
 * 判据：span 的区间必须恰好等于某条分词结果。
 *
 * 为什么是这个判据（实测依据）：
 *   - cutForSearch 对「分派任务」同时输出「分派」「任务」「分派任务」，
 *     因此 分派/任务 都算对齐 → 保住正例召回。
 *   - 对「方面」只输出「方面」，不输出「面」，因此 面 不算对齐 → 消除面条误绑。
 *
 * 注意：bounds 可能**不按 start 排序**（cutForSearch 先给子词再给长词），
 *      因此不能用 break 提前退出，必须全量扫描。早期版本用了 break，导致
 *      「执行」「校验」「结果」等词被漏判、正例召回下降。
 */
export function alignToTokens(span, bounds) {
  if (!bounds) return true; // 无分词器时不过滤，保持向后兼容
  for (const b of bounds) {
    if (b.start === span.start && b.end === span.end) return true;
  }
  return false;
}

/**
 * 判断 span 是否整体落在某个更长 token 内部（即真正的词内片段）。
 */
export function isInsideLongerToken(span, bounds) {
  if (!bounds) return false;
  const spanLen = span.end - span.start;
  for (const b of bounds) {
    if (b.start <= span.start && b.end >= span.end && b.end - b.start > spanLen) return true;
  }
  return false;
}
