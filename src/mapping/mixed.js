// 混排脚本 run 切分（default-migration-spec §2.4 档位 M1，中文-only 落地）。
//
// 政策边界（AGENTS.md 2026-11-16）：当前只做中文，其他语言暂停，且无枢轴/锚点。
// 因此本模块**不**把非 Han run 桥接到英文/其他语言 surface 包（那会引入枢轴并触碰暂停语言）。
// 非 Han run 一律标 lang:'unsupported'，由调用方走 uncovered/verbatim（决策⑬）。
// V1（非中文→词根的桥）：中文-only 下不桥接，宁可可见缺失，不静默伪造。
// V2（surface 包清单）：不分派任何暂停语言包，非 Han run 记 unsupported。
//
// 本模块只做纯切分与片段标注，不引用匹配器，避免与 index.js 循环依赖。

const CJK = /[㐀-鿿豈-﫿]/;

/** 单字符脚本归类；数字/空白/标点/符号 → neutral（并入相邻 run，不单独判定语言） */
export function charScript(ch) {
  const c = ch.codePointAt(0);
  if (CJK.test(ch)) return 'han';
  if (c >= 0x3040 && c <= 0x30ff) return 'kana';
  if ((c >= 0xac00 && c <= 0xd7af) || (c >= 0x1100 && c <= 0x11ff) || (c >= 0x3130 && c <= 0x318f) ||
      (c >= 0xa960 && c <= 0xa97f) || (c >= 0xd7b0 && c <= 0xd7ff)) return 'hangul';
  // ×(U+00D7)/÷(U+00F7) 是数学符号，不是拉丁字母 → neutral（否则纯中文+符号被误判混排）
  if (c === 0x00d7 || c === 0x00f7) return 'neutral';
  if (/[A-Za-z]/.test(ch) || (c >= 0x00c0 && c <= 0x024f)) return 'latin';
  if (c >= 0x0400 && c <= 0x04ff) return 'cyrillic';
  if ((c >= 0x0600 && c <= 0x06ff) || (c >= 0x0750 && c <= 0x077f)) return 'arabic';
  if (c >= 0x0900 && c <= 0x097f) return 'devanagari';
  if (c >= 0x0e00 && c <= 0x0e7f) return 'thai';
  return 'neutral';
}

/**
 * 按脚本切 run：连续同类 script 字符成一个 run；neutral 并入前一个 run。
 * 返回 [{start,end,text,script}]，偏移为全文坐标。纯 neutral 的前导/ trailing 段 script='neutral'。
 */
export function splitRuns(text) {
  const runs = [];
  let cur = null;
  for (let i = 0; i < text.length; i += 1) {
    const s = charScript(text[i]);
    if (s === 'neutral') {
      if (!cur) cur = { start: i, end: i + 1, script: 'neutral' };
      else cur.end = i + 1;
      continue;
    }
    if (cur && cur.script === s) cur.end = i + 1;
    else { if (cur) runs.push(cur); cur = { start: i, end: i + 1, script: s }; }
  }
  if (cur) runs.push(cur);
  return runs.map((r) => ({ ...r, text: text.slice(r.start, r.end) }));
}

/** run 集合中出现的非 neutral 脚本种类（去重）。≤1 种 = 单语，调用方应短路原路径。 */
export function contentScripts(runs) {
  return [...new Set(runs.map((r) => r.script).filter((s) => s !== 'neutral'))];
}

/**
 * 是否存在"暂停语言指示脚本"：kana（日文必然夹汉字）/ hangul（韩文夹汉ja）。
 * 脚本≠语言：含 kana/hangul 时，其中的 han 是日文汉字/韩式汉字，**不是中文**，
 * 不得按 zh 映射（其他语言暂停 + 无枢轴）。此时整段 han 也走 unsupported/uncovered。
 * 注：纯汉字无假名/谚文时无法区分中日（ fundamental 限制），不在本判定范围。
 */
export function hasPausedLanguageIndicator(scripts) {
  return scripts.includes('kana') || scripts.includes('hangul');
}

/**
 * run → 片段标注。
 * 含暂停语言指示脚本（kana/hangul）→ 所有 run lang:'unsupported'（整段是暂停语言，han 非中文）。
 * 否则 han→lang:'zh'；其他脚本→lang:'unsupported'（语言暂停，不桥接）；neutral→'neutral'。
 * confidence:1、source:'script' 表示确定性**脚本**切分（非概率语言识别，M1 不做识别）；
 * lang:'unsupported' 明确不声称语言，避免脚本≠语言的过度声称。
 */
export function buildSegments(runs) {
  const paused = hasPausedLanguageIndicator(contentScripts(runs));
  return runs.map((r) => ({
    start: r.start,
    end: r.end,
    text: r.text,
    script: r.script,
    lang: paused ? 'unsupported' : (r.script === 'han' ? 'zh' : (r.script === 'neutral' ? 'neutral' : 'unsupported')),
    confidence: 1,
    source: 'script',
  }));
}