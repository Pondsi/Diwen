// 真实映射评测：自然语 → 迪文词根 的基线映射器 + 评测器。
//
// 定位：这不是"迪文自动翻译器"，而是**可复现的基线**。
//   它只做确定性词典最长匹配，用来量化"词表覆盖率"与"模型映射上限"，
//   让"映射准确率是真正瓶颈"这句话有数字支撑，而不是感觉。
//
// 输出三态与知识库同口径：STRUCTURED / FALLBACK_TEXT / REJECT。

import { loadLexicon } from '../lexicon/index.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { segmentWithBounds, alignToTokens, segmenterAvailable } from '../lexicon/segment-zh.mjs';
import { splitRuns, contentScripts, buildSegments, hasPausedLanguageIndicator } from './mixed.js';
import { dataDir } from '../data-dir.js';
import { isLanguageActive } from './lang/enable-switch.js';
import { DEG_INTERVALS, DEG_MIDPOINT, degreeToLabel, degreeToS7 } from '../core/constants.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const LEXICON_ALIASES_PATH = join(dataDir(), 'lexicon-aliases.json');

// 别名加载保留独立快照语义（第81轮修复）。
// 每次直接读文件并解析，避免返回对象被外部修改后污染下一次调用，
// 也避免相同mtime/size的文件改写漏失效。匹配器构建缓存另行保留。
export function loadLexiconAliases(path = LEXICON_ALIASES_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function validateLexiconAliases(data, lex = loadLexicon()) {
  const errors = [];
  const entries = (data && data.entries) || {};
  const lemmas = new Set(lex.roots.map((r) => r.lemma_zh));
  for (const [surface, target] of Object.entries(entries)) {
    if (typeof surface !== 'string' || surface.length === 0) errors.push('别名键必须是非空字符串');
    if (!lemmas.has(target)) errors.push('别名目标不在词表：' + target);
  }
  return { valid: errors.length === 0, errors };
}

const CJK = /[\u3400-\u9FFF\uF900-\uFAFF]/;
const ASCII_WORD = /[A-Za-z]/;
// 决策3（第113轮自行裁定）：内容字符口径扩到 Unicode 字母（\p{L}），保真公理④。
// 旧 ASCII_WORD 仅 A-Za-z，会把 café 的 é 静默丢出 uncovered 与覆盖率分母。
// 此口径只用于 uncovered/覆盖率分母，不改 ASCII_WORD 的匹配边界职责（A1 零差异）。
const isContentChar = (ch) => /\p{L}/u.test(ch);

// 决策2（第113轮自行裁定）：uncovered 双因诊断（非破坏性附加字段）。
// reason 维持 'no-concept'（决策⑬冻结契约不变）；detail 细分缺口归因：
//   no-lexicon-entry = 字形不在词表任何 lemma（可补词）；no-concept-gap = 字形已知但无概念（需立项）。
const GLYPH_CACHE = new WeakMap();
function knownGlyphs(lex) {
  const roots = lex.roots;
  const cached = GLYPH_CACHE.get(lex);
  // 与匹配器缓存同口径校验快照（root 引用 + lemma_zh），支持词表原地变更，杜绝陈旧字形集。
  if (cached && matchesLexSnapshot(cached.snapshot, roots, 'zh')) return cached.glyphs;
  const set = new Set();
  const snapshot = [];
  for (const r of roots) {
    snapshot.push({ root: r, zh: r.lemma_zh });
    for (const ch of r.lemma_zh || '') if (CJK.test(ch)) set.add(ch);
  }
  GLYPH_CACHE.set(lex, { glyphs: set, snapshot });
  return set;
}

// 决策5（第113轮自行裁定）：分词器不可用导致的意外降级，进程级 warn 一次。
// 显式 segmentZh:false（有意降级）不 warn；分词器可用时不 warn（本环境可用→测试零污染）。
let warnedTokenizerUnavailable = false;

// 单字词根的保护名单：这些双字组合里的单字不应被当作独立词根命中。
// 例：「使用」里的「使」不是 make，「即使」里的「使」也不是。
// 只作用于长度为 1 的中文 lemma，且仅在"紧跟其后的两字恰好是这些组合"时跳过。
const SINGLE_CHAR_GUARD = new Set([
  '使用', '使得', '即使', '假设', '似乎', '关于', '对于', '由于', '成为',
  '认为', '以为', '作为', '因为', '所以', '并且', '而且', '虽然', '但是',
  '如果', '只要', '只有', '已经', '正在', '可以', '应该', '必须', '需要',
  '进行', '通过', '根据', '按照', '为了', '以及', '或者', '东西', '时候', '好听',
]);

// 数据驱动复合词守卫表（2026-11-16 决策⑧ / 方案 C，第103轮补丁包，第104轮落地）
//
// 用途：中文多字 span 若**严格落在**某个已确认整词复合内部，则丢弃。
// 动机：「一方面」被 jieba cutForSearch 同时切出整词 `一方面@0-3` 与子词 `方面@1-3`，
//       而 alignToTokens 只判起止完全相等 → 子词 token 相等 → 放行 → 误绑。
// 与 SINGLE_CHAR_GUARD 的关系：并列，不合并。此表只作用于长度 >= 2 的中文 span，
//       上表只作用于长度 == 1 的中文单字。
//
// 收词原则：只收**已确认的整词复合**，不做泛化；不用「span 在更长 token 内」这种通用门
//       —— 实测该通用门会把「他很爱面子」里的 `面子` 一起杀掉（jieba 把「爱面子」作单 token）。
// 已知局限（必须记录）：本表对**词首即目标词**的复合无效（例：`面子工程` 中 `面子` 起于 0，
//       不满足 k < sp.start）。故 `面子工程` 未收入，且 `面子` 入库需单独接受该偏差。
const COMPOUND_GUARD = [
  '一方面', '另一方面', '两方面', '三方面', '多方面', '各方面',
];

/** span 是否严格落在某个守卫复合词内部（起点不等于守卫词起点；终点可等于守卫词终点） */
function insideCompoundGuard(text, start, end) {
  for (let g = 0; g < COMPOUND_GUARD.length; g += 1) {
    const word = COMPOUND_GUARD[g];
    const from = Math.max(0, end - word.length);
    for (let k = from; k < start; k += 1) {
      if (!text.startsWith(word, k)) continue;
      if (k < start && end <= k + word.length) return true;
    }
  }
  return false;
}

// buildMatchers 结果缓存（2026-11-16 第67轮）
//
// 性能实测：buildMatchers 占 mapText 总耗时 49.3%（456.6 微秒/次），
// 因为它每次都要遍历全部概念拼匹配器并做全排序，而这些数据运行期不变
// （现 3041 概念：legacy 模式 6157 条 / zh 模式 3116 条匹配器；第67轮测得 6149 条时为 3039 概念）。
//
// 模式隔离：显式 zh 仅注册中文词形；未传 lang 保留历史混合行为。
// 别名每次加载为独立对象；匹配器仍按内容签名缓存，避免重新构建/排序。
// 第82轮：命中前校验有序root引用与参与构建的词形快照，支持普通词表原地变更。
// matcher.root仍引用调用方root，不承诺输出对象独立；getter/proxy重入不属快照合同。
const _matcherCache = new WeakMap();
// 第83轮：每个lex身份下两种模式合计最多8个签名项，按LRU淘汰。
// 仅约束项数；不承诺单项大小、全局内存字节或垃圾回收时间。
const MATCHER_SIGNATURE_CACHE_LIMIT = 8;

// 唯一默认值定义点（决策⑥，2026-11-16）。禁止在其他文件重复写 'zh' 字面量。
// 只认 undefined 为"未指定"：不能用空值合并算符给默认（null 会被静默转 zh，破坏 null→RangeError 契约），
// 也不能用参数默认值对象兜底（调用方显式传入 lang 键为 undefined 时会绕过默认值 → 半迁移）。
const DEFAULT_LANG = 'zh';

export function resolveMode(opts = {}) {
  const lang = opts.lang;
  if (lang === undefined) return DEFAULT_LANG;
  if (lang === 'zh') return 'zh';
  if (lang === 'legacy') return 'legacy';
  if (isLanguageActive(lang)) return lang;
  throw new RangeError('lang 仅支持 zh / legacy / 已启用独立语言；其他语言实施暂停');
}

function mappingMode(opts) { return resolveMode(opts); } // 兼容旧内部调用

function aliasesSignature(aliases, mode) {
  const entries = Object.entries((aliases && aliases.entries) || {});
  // 非字符串目标保持旧的 Map 查找语义，不将类型强转后用于缓存键。
  if (entries.some(([, target]) => typeof target !== 'string')) return null;
  return JSON.stringify([mode, entries]);
}

function matchesLexSnapshot(snapshot, roots, mode) {
  if (snapshot.length !== roots.length) return false;
  for (let i = 0; i < roots.length; i += 1) {
    const saved = snapshot[i], root = roots[i];
    if (saved.root !== root || saved.zh !== root.lemma_zh ||
        (mode === 'legacy' && saved.en !== root.lemma_en)) return false;
  }
  return true;
}

function buildMatchers(lex, aliases, mode) {
  const sig = aliasesSignature(aliases, mode);
  let bySig = _matcherCache.get(lex);
  if (sig !== null && bySig && bySig.has(sig)) {
    const cached = bySig.get(sig);
    if (matchesLexSnapshot(cached.snapshot, lex.roots, mode)) {
      bySig.delete(sig);
      bySig.set(sig, cached);
      return cached.list;
    }
  }
  const list = [];
  for (const r of lex.roots) {
    if (r.lemma_zh) list.push({ lemma: r.lemma_zh, ascii: false, root: r });
    if (mode === 'legacy' && r.lemma_en) list.push({ lemma: r.lemma_en, ascii: true, root: r });
  }
  const byLemma = new Map(lex.roots.map((r) => [r.lemma_zh, r]));
  for (const [surface, target] of Object.entries((aliases && aliases.entries) || {})) {
    // 旧别名表没有逐项语言来源元数据；zh 模式先保守拒绝含拉丁字母或无汉字的别名。
    // 这只是入口隔离，不声称已完成中文借词/混写词形的语言学判定。
    if (mode === 'zh' && (!CJK.test(surface) || ASCII_WORD.test(surface))) continue;
    const root = byLemma.get(target);
    if (root && surface) list.push({ lemma: surface, ascii: false, root });
  }
  list.sort((a, b) => b.lemma.length - a.lemma.length);
  if (sig !== null) {
    if (!bySig) { bySig = new Map(); _matcherCache.set(lex, bySig); }
    const snapshot = lex.roots.map((root) => ({ root, zh: root.lemma_zh,
      en: mode === 'legacy' ? root.lemma_en : undefined }));
    bySig.delete(sig);
    bySig.set(sig, { list, snapshot });
    while (bySig.size > MATCHER_SIGNATURE_CACHE_LIMIT) {
      bySig.delete(bySig.keys().next().value);
    }
  }
  return list;
}

function isAsciiBoundary(text, start, end) {
  const before = start > 0 ? text[start - 1] : '';
  const after = end < text.length ? text[end] : '';
  return !(ASCII_WORD.test(before) || ASCII_WORD.test(after));
}

/**
 * 中文降级态判定（2026-11-16 主人批准的决策③）。
 * 含中文文本但分词过滤未生效（显式 segmentZh:false 或分词器不可用）即为降级。
 * segmentWithBounds 仅在分词器不可用时返回 null，而外层条件已含 segmenterAvailable()，
 * 因此此判定与 matchSpans 的过滤分支严格等价，无需二次分词。
 */
function zhDegraded(text, opts) {
  return CJK.test(text) && !(opts.segmentZh !== false && segmenterAvailable());
}

/** 最长匹配的命中区间（供覆盖率/缺口分析使用） */
export function matchSpans(text, lex = loadLexicon(), aliases, opts = {}) {
  const mode = mappingMode(opts);
  const matchers = buildMatchers(lex, aliases === undefined ? loadLexiconAliases() : aliases, mode);
  const degraded = zhDegraded(text, opts);
  // 事后过滤（复合词守卫 + 分词边界）原本发生在贪心选中之后：被选中但随后删掉的词形已经把文本消费掉，
  // 于是盖在它下面的正确词再也没有机会（扩张新增大量「不成词」词形后暴露：不退/我身/小女 吞掉 退票/身上/女生）。
  // 修法=把这两道判据前移进候选循环：不合格就换同一位置上的更短候选，而不是让位置白白作废。
  const boundsEarly = (!degraded && opts.segmentZh !== false && CJK.test(text) && segmenterAvailable()) ? segmentWithBounds(text) : null;
  const survives = (start, end, lemma) => {
    if (lemma.length >= 2 && CJK.test(lemma) && insideCompoundGuard(text, start, end)) return false;
    if (boundsEarly && !alignToTokens({ start, end }, boundsEarly)) return false;
    return true;
  };
  const spans = [];
  let i = 0;
  while (i < text.length) {
    let hit = null;
    for (const m of matchers) {
      if (!text.startsWith(m.lemma, i)) continue;
      if (m.ascii && !isAsciiBoundary(text, i, i + m.lemma.length)) continue;
      if (!survives(i, i + m.lemma.length, m.lemma)) continue;
      hit = m;
      break;
    }
    if (hit) {
      // 决策③C：降级态禁用中文单字匹配（压掉降级态单字误绑；合法单字丢失为已批准副作用）
      if (degraded && hit.lemma.length === 1 && CJK.test(hit.lemma)) { i += 1; continue; }
      const next2 = text.slice(i, i + 2);
      const prev2 = text.slice(Math.max(0, i - 1), i + 1);
      const guarded = SINGLE_CHAR_GUARD.has(next2) || SINGLE_CHAR_GUARD.has(prev2);
      if (hit.lemma.length === 1 && CJK.test(hit.lemma) && guarded) { i += 1; continue; }
      spans.push({ start: i, end: i + hit.lemma.length, lemma: hit.lemma, surface: text.slice(i, i + hit.lemma.length), root: hit.root });
      i += hit.lemma.length;
    } else i += 1;
  }

  // ── 中文分词边界过滤（2026-11-16 主人批准）────────────────────
  // 这是**生产路径**（mapText -> matchRoots -> matchSpans）。
  // 前几轮把分词能力只接到了 src/lexicon/surfaces.js，而 mapText 走的是本文件，
  // 导致「方面→面」「大楼→大」等误绑在生产路径上依然存在。此处在根上修复。
  // ── 方案 C：复合词守卫（2026-11-16 决策⑧）──────────────────────
  // 必须放在分词过滤之前、且对降级态同样生效：
  // 守卫是**词形事实**（「方面」是「一方面」的构件），与分词器是否可用无关。
  const guarded = spans.filter((sp) => !(sp.lemma.length >= 2 && CJK.test(sp.lemma) &&
    insideCompoundGuard(text, sp.start, sp.end)));

  // 仅对含中文的文本启用；其他语言行为不变。
  if (opts.segmentZh !== false && CJK.test(text) && segmenterAvailable()) {
    const bounds = segmentWithBounds(text);
    if (bounds) {
      return guarded.filter((sp) => alignToTokens(sp, bounds));
    }
  }
  return guarded;
}

/** 未覆盖内容片段（决策⑬，主人2026-01-17指令）：迪文无对应概念的自然语（如无法量化的模糊内容）
 *  如实指向原文（verbatim），不得强行映射到任何迪文概念。
 *  契约：uncovered[].surface === text.slice(start,end)；与 spans 不重叠；
 *        内容字符（CJK|拉丁字母）恰好被 spans ∪ uncovered 分割覆盖。 */
function uncoveredSpans(text, spans, glyphs) {
  const covered = new Set();
  for (const s of spans) for (let i = s.start; i < s.end; i += 1) covered.add(i);
  const out = [];
  let start = -1;
  for (let i = 0; i <= text.length; i += 1) {
    const isContent = i < text.length && isContentChar(text[i]);
    const uncov = isContent && !covered.has(i);
    if (uncov && start === -1) start = i;
    if (!uncov && start !== -1) {
      const surface = text.slice(start, i);
      const item = { start, end: i, surface, reason: 'no-concept' };
      // 双因诊断（附加，不改 reason）：字形是否被词表收录过。
      if (glyphs) item.detail = [...surface].every((ch) => glyphs.has(ch)) ? 'no-concept-gap' : 'no-lexicon-entry';
      out.push(item);
      start = -1;
    }
  }
  return out;
}

/** 词典最长匹配；返回命中的词根（按首次出现去重）与覆盖率 */
export function matchRoots(text, lex = loadLexicon(), aliases, opts = {}) {
  const spans = matchSpans(text, lex, aliases, opts);
  const hits = [];
  const seen = new Set();
  let matchedChars = 0;
  for (const sp of spans) {
    const key = sp.root.id; // 身份去重用 id（无字形概念共默认坐标，坐标键会误吞）
    if (!seen.has(key)) { seen.add(key); hits.push(sp.root); }
    matchedChars += sp.lemma.length;
  }
  const contentChars = [...text].filter((ch) => isContentChar(ch)).length;
  const coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
  return { roots: hits, coverage, contentChars, matchedChars, spans };
}

function slotsOfRoot(root) {
  return (root.place || [{ role: 'C', type: root.bfo_type }]).map((p) => ({
    s1: p.role + '_U',
    s2: 'A',
    s3a: root.s3a,
    s3b: root.s3b,
    s4: 'INF',
    s5: 'LG',
    s6: p.role === 'C' ? 'PRED' : 'ARG',
    s7: degreeToS7(typeof root.degree === 'number' ? root.degree : null),
    degree: typeof root.degree === 'number' ? root.degree : null,
  }));
}

/**
 * D1：从匹配 spans 消费程度副词（DEG）→ 连续 degree float64。
 * 程度副词（很/非常/极…）紧邻其后的内容词时，取该副词区间中值作为内容词的 degree。
 * 返回 { annotations:[{adverb,degree,label,target,targetStart}], byRoot:{rootId:degree} }。
 * additive：不改动 S7 序数槽，degree 为独立连续字段（公理④延伸：主体确定地标注程度）。
 */
export function degreeFromSpans(spans, text = '') {
  const annotations = [];
  const byRoot = {};
  const sorted = [...(spans || [])].sort((a, b) => a.start - b.start);
  const advByLen = Object.keys(DEG_INTERVALS).sort((a, b) => b.length - a.length);
  const seen = new Set();
  const record = (adv, nxt) => {
    const degree = DEG_MIDPOINT[adv];
    annotations.push({ adverb: adv, degree, label: degreeToLabel(degree), target: nxt.lemma, targetStart: nxt.start });
    if (nxt.root && nxt.root.id != null) byRoot[nxt.root.id] = degree;
  };
  for (let i = 0; i < sorted.length; i++) {
    const sp = sorted[i];
    const adv = sp.lemma;
    if (!(adv in DEG_INTERVALS)) continue;
    const nxt = sorted[i + 1];
    if (!nxt || nxt.start < sp.end) continue;
    if (nxt.lemma in DEG_INTERVALS) continue;
    record(adv, nxt); seen.add(nxt.start);
  }
  // 文本前缀检测：程度副词未被匹配为独立 span 时（非常/极其…），检查内容词 span 紧前文本是否以 DEG 副词结尾。
  if (text) {
    for (const sp of sorted) {
      if (sp.lemma in DEG_INTERVALS || seen.has(sp.start)) continue;
      const before = text.slice(0, sp.start);
      for (const adv of advByLen) {
        if (before.endsWith(adv)) { record(adv, sp); seen.add(sp.start); break; }
      }
    }
  }
  return { annotations, byRoot };
}

/**
 * 基线映射：文本 → { status, roots, words, coverage }
 */
export function mapText(text, lex = loadLexicon(), opts = {}) {
  // 决策⑥：解析一次，向下转发解析值（半迁移在结构上不可能出现）
  const mode = resolveMode(opts);
  const inner = { ...opts, lang: mode };
  let roots, coverage, spans, mixedRuns = null;
  // ⑥b 混排 M1（中文-only）：仅 zh 模式、且文本含 ≥2 种内容脚本时进混排分支。
  // 单语文本短路原路径（matchRoots），保证 A1 零差异；legacy 模式整段混合匹配行为不变。
  // Han run 独立匹配（jieba 只喂 han run，杜绝跨语言 token 误对齐）；非 Han run 不桥接词根
  // （其他语言暂停 + 无枢轴），其内容字符由 uncoveredSpans 如实归入 uncovered/verbatim。
  if (mode === 'zh') {
    const runs = splitRuns(text);
    const scripts = contentScripts(runs);
    if (scripts.length >= 2) {
      const merged = [];
      // 含 kana/hangul → 整段是日文/韩文（暂停语言），其中 han 非中文，不得按 zh 映射。
      if (!hasPausedLanguageIndicator(scripts)) {
        for (const r of runs) {
          if (r.script !== 'han') continue;
          for (const sp of matchSpans(r.text, lex, undefined, inner)) {
            merged.push({ ...sp, start: sp.start + r.start, end: sp.end + r.start });
          }
        }
      }
      merged.sort((a, b) => a.start - b.start);
      const hits = [];
      const seen = new Set();
      let matchedChars = 0;
      for (const sp of merged) {
        const key = sp.root.id; // 身份去重用 id（无字形概念共默认坐标）
        if (!seen.has(key)) { seen.add(key); hits.push(sp.root); }
        matchedChars += sp.lemma.length;
      }
      // coverage 单一分母：全文 CJK|ASCII 字符数（与 matchRoots 同口径）
      const contentChars = [...text].filter((ch) => isContentChar(ch)).length;
      coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
      roots = hits;
      spans = merged;
      mixedRuns = runs;
    }
  }
  if (mixedRuns === null) {
    ({ roots, coverage, spans } = matchRoots(text, lex, undefined, inner));
  }
  const { byRoot: degreeByRoot } = degreeFromSpans(spans, text);
  const words = roots.flatMap((r) => slotsOfRoot(r).map((s) => (degreeByRoot[r.id] != null ? { ...s, degree: degreeByRoot[r.id], s7: degreeToS7(degreeByRoot[r.id]) } : s)));
  let status;
  // 三态口径（可校准）：锚点数量与覆盖率同时达标才算结构化
  // 历史校准曾试验0.2；现行默认仍为0.4，本轮未调整阈值。
  // 混排：status 合并后只判一次（禁止逐段判再 OR）。
  const minRoots = opts.minRoots ?? 1;
  const minCoverage = opts.minCoverage ?? 0.4;
  if (roots.length === 0) status = 'REJECT';
  else if (roots.length >= minRoots && coverage >= minCoverage) status = 'STRUCTURED';
  else status = 'FALLBACK_TEXT';
  const result = { status, roots: roots.map((r) => r.id), words, coverage, spans, lang: mode, uncovered: uncoveredSpans(text, spans, knownGlyphs(lex)) };
  if (mixedRuns !== null) {
    result.lang = 'mixed';
    result.mixed = true;
    result.segments = buildSegments(mixedRuns);
  }
  // 决策③B：降级可观测性标记。仅在降级时携带，保证非降级输出逐字节不变。
  if (zhDegraded(text, opts)) { result.degraded = true; if (mode === 'zh') result.segmenterAvailable = false; }
  // 决策5：意外降级（分词器不可用且非显式 opt-out）进程级 warn 一次；可用 opts.warnDegraded:false 抑制。
  if (mode === 'zh' && CJK.test(text) && opts.segmentZh !== false && !segmenterAvailable()
    && opts.warnDegraded !== false && !warnedTokenizerUnavailable) {
    warnedTokenizerUnavailable = true;
    console.warn('[diwen] 中文分词器不可用，已降级为单字禁用匹配（决策③）；本次进程仅提示一次。');
  }
  return result;
}

/** 建 lemma → root 索引，供评测把期望 lemma 解析为词根 ID */
export function lemmaIndex(lex = loadLexicon()) {
  const map = new Map();
  for (const r of lex.roots) {
    if (r.lemma_zh) map.set(r.lemma_zh, r);
    if (r.lemma_en) map.set(r.lemma_en, r);
  }
  return map;
}

/**
 * 评测：micro P/R/F1 + 精确集合命中 + 三态准确率 + 分领域明细。
 */
export function evaluateMapping(cases, options = {}) {
  const mode = resolveMode(options); // 空用例也必须拒绝未知显式模式
  const lex = options.lexicon || loadLexicon();
  const idx = lemmaIndex(lex);
  const rows = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let exact = 0;
  let statusOk = 0;
  let missingGold = 0;

  for (const c of cases) {
    const gold = [];
    for (const lemma of c.gold || []) {
      const r = idx.get(lemma);
      if (!r) { missingGold += 1; continue; }
      gold.push(r.id); // 身份用 id（与 pred.roots 同口径；无字形概念共默认坐标）
    }
    const pred = mapText(c.text, lex, { lang: mode, segmentZh: options.segmentZh, minRoots: options.minRoots, minCoverage: options.minCoverage });
    const goldSet = new Set(gold);
    const predSet = new Set(pred.roots);
    const hit = [...predSet].filter((x) => goldSet.has(x));
    tp += hit.length;
    fp += predSet.size - hit.length;
    fn += goldSet.size - hit.length;
    const isExact = goldSet.size === predSet.size && hit.length === goldSet.size;
    if (isExact) exact += 1;
    const okStatus = pred.status === (c.expectStatus || 'STRUCTURED');
    if (okStatus) statusOk += 1;
    rows.push({
      id: c.id,
      domain: c.domain,
      status: pred.status,
      expectStatus: c.expectStatus || 'STRUCTURED',
      statusOk: okStatus,
      gold: [...goldSet],
      pred: [...predSet],
      exact: isExact,
      coverage: Number(pred.coverage.toFixed(3)),
    });
  }

  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  const domains = [...new Set(rows.map((r) => r.domain))];
  const byDomain = {};
  for (const d of domains) {
    const rs = rows.filter((r) => r.domain === d);
    byDomain[d] = {
      cases: rs.length,
      exact: rs.filter((r) => r.exact).length,
      statusOk: rs.filter((r) => r.statusOk).length,
      avgCoverage: Number((rs.reduce((s, r) => s + r.coverage, 0) / rs.length).toFixed(3)),
    };
  }

  return {
    cases: rows.length,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
    exact: exact,
    exactRate: Number((exact / rows.length).toFixed(4)),
    statusOk,
    statusRate: Number((statusOk / rows.length).toFixed(4)),
    missingGold,
    ...(mode === 'zh' ? { mappingMode: 'zh', goldProvenance: 'legacy-lemma-lookup', independentChineseEvaluation: false, predictionOptions: { lang: 'zh', segmentZh: options.segmentZh !== false, segmenterAvailable: segmenterAvailable(), minRoots: options.minRoots ?? 1, minCoverage: options.minCoverage ?? 0.4 } } : {}),
    byDomain,
    rows,
  };
}

export function formatMappingReport(result) {
  const lines = [];
  lines.push('# 迪文真实映射评测报告（基线）', '');
  lines.push('> 映射器：词典最长匹配基线（确定性、零模型调用）。');
  lines.push('> 用途：量化词表覆盖率与映射上限，不代表迪文最终映射质量。', '');
  if (result.mappingMode === 'zh') {
    lines.push('> 预测入口：显式中文；gold仍为历史lemma查表，不构成独立中文语义验收。', '');
    if (result.predictionOptions) lines.push('> 预测参数：' + JSON.stringify(result.predictionOptions), '');
  }
  lines.push('| 指标 | 值 |', '|---|---|');
  lines.push('| 用例数 | ' + result.cases + ' |');
  lines.push('| 词根 micro precision | ' + (result.precision * 100).toFixed(1) + '% |');
  lines.push('| 词根 micro recall | ' + (result.recall * 100).toFixed(1) + '% |');
  lines.push('| 词根 micro F1 | ' + (result.f1 * 100).toFixed(1) + '% |');
  lines.push('| 词根集合完全命中 | ' + result.exact + '/' + result.cases + '（' + (result.exactRate * 100).toFixed(1) + '%） |');
  lines.push('| 三态判定正确 | ' + result.statusOk + '/' + result.cases + '（' + (result.statusRate * 100).toFixed(1) + '%） |');
  lines.push('| 期望词根未登记 | ' + result.missingGold + ' |', '');
  lines.push('## 分领域', '', '| 领域 | 用例 | 完全命中 | 三态正确 | 平均覆盖率 |', '|---|---|---|---|---|');
  for (const [d, s] of Object.entries(result.byDomain)) {
    lines.push('| ' + d + ' | ' + s.cases + ' | ' + s.exact + ' | ' + s.statusOk + ' | ' + (s.avgCoverage * 100).toFixed(1) + '% |');
  }
  lines.push('', '## 逐条', '', '| id | 领域 | 状态 | 期望 | 覆盖率 | 完全命中 |', '|---|---|---|---|---|---|');
  for (const r of result.rows) {
    lines.push('| ' + r.id + ' | ' + r.domain + ' | ' + r.status + ' | ' + r.expectStatus + ' | ' + (r.coverage * 100).toFixed(1) + '% | ' + (r.exact ? '✓' : '✗') + ' |');
  }
  return lines.join('\n') + '\n';
}
