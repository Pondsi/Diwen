// grounding.mjs — 语言原生接地核心模块
// 设计原则：每种语言用自身字级基接地；跨语言对齐是独立层，不参与语义接地
import fs from 'node:fs';
import path from 'node:path';
// 不带字义的兜底来源。定义在 find-index.mjs（全仓库唯一一份），这里只导入使用：
// 两处各抄一份的话，gap 分组与 /char 的 gap 标志迟早会分叉。
import { buildFindIndex, searchFindIndex, indexStats, groupFindIndex, GROUP_AXES, SAMPLE_MAX, SORT_KEYS, isGapSource, encodeCursor, parseCursor } from './find-index.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
// 与 src/core/data-dir.js 同一约定：open-core 打包后由 env.cjs 把解密目录写进
// DIWEN_DATA_DIR，此处必须优先认它，否则发布包里会去包目录下找 data/ 而报 ENOENT。
const DATA = process.env.DIWEN_DATA_DIR || path.join(ROOT, 'data');

// ── 语言注册表 ────────────────────────────────────────────────
// 每种语言声明自己的 L0 基、原语集、构词算子
const LANG_REGISTRY = {
  zh: {
    l0File: 'l0-zh-chars.json',
    primitivesFile: 'zh-primitives.json',
    meaningsFile: 'l0-zh-meanings.json',
    meaningsExtFile: 'l0-zh-meanings-ext.json',
    // 构词算子（中文词法，可扩充）
    operators: ['化', '性', '感', '非', '超', '微', '半', '反', '总', '分', '的', '子', '头', '儿', '者', '员', '家', '师', '法', '学'],
    charPredicate: (ch) => {
      const cp = ch.codePointAt(0);
      return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af);
    }
  }
  // 其他语言按同一契约注册：l0File + primitivesFile + meaningsFile + operators + charPredicate
};

// ── 接地状态 ──────────────────────────────────────────────────
export const GroundingStatus = Object.freeze({
  GROUNDED: 'GROUNDED',       // 字全部在 L0，且触及原语 → 完全原生接地
  DECOMPOSED: 'DECOMPOSED',   // 字可拆但在 L0 中缺字段 → 部分接地
  UNKNOWN: 'UNKNOWN'          // 含 L0 之外的字 / 无法拆解 → 诚实回退
});

// ── 基加载（带缓存）────────────────────────────────────────────
const cache = new Map();

export function loadLangBase(lang = 'zh') {
  if (cache.has(lang)) return cache.get(lang);
  const reg = LANG_REGISTRY[lang];
  if (!reg) throw new Error(`未注册的语言: ${lang}`);
  const l0Path = path.join(DATA, reg.l0File);
  const primPath = path.join(DATA, reg.primitivesFile);
  const l0 = JSON.parse(fs.readFileSync(l0Path, 'utf8'));
  const prim = JSON.parse(fs.readFileSync(primPath, 'utf8'));
  const charMap = new Map(l0.chars.map(c => [c.char, c]));
  const primSet = new Set([
    ...prim.primitives.map(p => p.ch),
    ...prim.particles.map(p => p.ch)
  ]);
  // L0 字义层（可选：存在则加载）
  // 主表收现代汉语实际用字（基本区+扩展A），扩展区参考档收扩B及以后的生僻字。
  // 两表合并成同一 meaningMap，消费方无感；stats 分开暴露，避免单一覆盖率被扩展区稀释。
  let meaningMap = new Map();
  let meaningStats = null;
  let extMeaningStats = null;
  const meaningScope = new Map();   // 字 -> 'main' | 'extension'
  if (reg.meaningsFile) {
    const mp = path.join(DATA, reg.meaningsFile);
    if (fs.existsSync(mp)) {
      const mdoc = JSON.parse(fs.readFileSync(mp, 'utf8'));
      for (const c of mdoc.chars || []) { meaningMap.set(c.char, c); meaningScope.set(c.char, 'main'); }
      meaningStats = mdoc.stats || null;
    }
  }
  if (reg.meaningsExtFile) {
    const ep = path.join(DATA, reg.meaningsExtFile);
    if (fs.existsSync(ep)) {
      const edoc = JSON.parse(fs.readFileSync(ep, 'utf8'));
      for (const c of edoc.chars || []) { meaningMap.set(c.char, c); meaningScope.set(c.char, 'extension'); }
      extMeaningStats = edoc.stats || null;
    }
  }
  const base = {
    lang,
    registry: reg,
    charMap,
    primSet,
    meaningMap,
    meaningScope,
    charCount: l0.chars.length,
    primCount: primSet.size,
    meaningCount: meaningMap.size,
    meta: {
      l0Source: l0.source,
      l0Format: l0.format,
      primFormat: prim.format,
      primMethod: prim.method,
      meaningStats,
      extMeaningStats
    }
  };
  cache.set(lang, base);
  return base;
}

// ── 字级拆解 ──────────────────────────────────────────────────
export function decomposeChars(text, lang = 'zh') {
  const base = loadLangBase(lang);
  const chars = [];
  for (const ch of String(text || '')) {
    if (base.registry.charPredicate(ch)) chars.push(ch);
  }
  return chars;
}

// ── 接地判定（核心）──────────────────────────────────────────
// 返回 { status, purity, chars, inBase, primitives, missing }
export function classifyGrounding(word, lang = 'zh') {
  const base = loadLangBase(lang);
  const chars = decomposeChars(word, lang);
  if (!chars.length) {
    return { status: GroundingStatus.UNKNOWN, purity: 0, chars: [], inBase: 0, primitives: [], missing: [], reason: 'no-han-chars' };
  }
  const missing = [];
  const primitives = [];
  let inBase = 0;
  for (const ch of chars) {
    const meta = base.charMap.get(ch);
    if (meta) inBase++;
    else missing.push(ch);
    if (base.primSet.has(ch)) primitives.push(ch);
  }
  const purity = inBase / chars.length;
  let status;
  if (missing.length === 0) {
    status = primitives.length > 0 ? GroundingStatus.GROUNDED : GroundingStatus.DECOMPOSED;
  } else {
    status = GroundingStatus.UNKNOWN;
  }
  return {
    status,
    purity: Number(purity.toFixed(4)),
    chars,
    inBase,
    primitives: [...new Set(primitives)],
    missing,
    reason: missing.length ? `chars-not-in-L0:${missing.slice(0, 5).join('')}` : null
  };
}

// ── 定义链接地判定 ────────────────────────────────────────────
// 检查一个词的释义链能否终止于 L0
// defLookup: (word) => definition | undefined
export function classifyChain(word, defLookup, lang = 'zh', maxDepth = 8) {
  const self = classifyGrounding(word, lang);
  if (self.status !== GroundingStatus.UNKNOWN) return { ...self, depth: 0, chain: [word] };
  // 词本身含 L0 外字 → 尝试通过释义展开
  const def = defLookup(word);
  if (!def) return { ...self, depth: 0, chain: [word] };
  const sub = classifyGrounding(def, lang);
  if (sub.status !== GroundingStatus.UNKNOWN) {
    return { ...sub, depth: 1, chain: [word, def.slice(0, 40)] };
  }
  return { ...self, depth: 1, chain: [word, def.slice(0, 40)], reason: 'chain-unresolved' };
}

// ── 构词算子检测 ──────────────────────────────────────────────
export function detectOperator(word, lang = 'zh') {
  const base = loadLangBase(lang);
  for (const op of base.registry.operators) {
    if (word.endsWith(op) && word.length > op.length) {
      return { operator: op, stem: word.slice(0, -op.length) };
    }
    if (word.startsWith(op) && word.length > op.length) {
      return { operator: op, stem: word.slice(op.length) };
    }
  }
  return null;
}

// ── 字义查询 ──────────────────────────────────────────────────
export function lookupCharMeaning(ch, lang = 'zh') {
  const base = loadLangBase(lang);
  return base.meaningMap.get(ch) || null;
}

// 剥离释义里的来源标注与词性前缀。
// 不剥会漏成假接地：我们的释义普遍带「（说文解字）」「康熙字典：」等出处，
// 而「说」「文」「字」「典」等本身是内容原语，于是每条说文来源的释义都白拿两个原语命中。
export function stripMeaningAnnotations(t) {
  return String(t || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/【[^】]*】/g, '')
    .replace(/〔[^〕]*〕/g, '')
    .replace(/^(康熙字典|说文解字|集韻|龍龕手鑑|汉语大字典)(（[^）]*）)?[:：]/g, '')
    .replace(/^[动名形副介连助数量代拟声词]+\s+/g, '')
    .replace(/\s+/g, '');
}

// ── 字义级接地：字的释义是否触及原语 ────────────────────────
// 这是比字级接地更深的层级：字本身有中文本义，本义含原语则视为字义已接地
export function classifyCharMeaningGrounding(ch, lang = 'zh') {
  const base = loadLangBase(lang);
  const rec = base.meaningMap.get(ch);
  if (!rec) return { status: 'NO_MEANING', meaning: null, primitives: [] };
  const body = stripMeaningAnnotations(rec.meaningZh);
  const prims = [];
  for (const c of body) if (base.primSet.has(c)) prims.push(c);
  const uniq = [...new Set(prims)];
  const hasReal = !isGapSource(rec.source);
  let status;
  if (!hasReal) status = 'STRUCTURAL_ONLY';
  else if (uniq.length) status = 'MEANING_GROUNDED';
  else status = 'MEANING_UNGROUNDED';
  return { status, meaning: rec.meaningZh, source: rec.source, primitives: uniq, body };
}

// ── 逐字档案：字义 / 字形档 / 归属表 ────────────────────────
// 扩展区参考档里有 11,184 个字只有字形与读音、没有可考释义（见 docs/DECISION-CHAR-MEANING-CEILING.md）。
// 本函数把这些字连同康熙/汉语大字典页码一起暴露出来，供「查生僻字字形档」使用；
// 义阙就是义阙，不回退成猜测。
export function describeChar(ch, lang = 'zh') {
  const base = loadLangBase(lang);
  const rec = base.meaningMap.get(ch);
  const l0 = base.charMap.get(ch);
  if (!rec && !l0) return { ok: false, char: ch, error: `「${ch}」不在 L0 字级基内` };

  const src = rec || {};
  const g = classifyCharMeaningGrounding(ch, lang);
  const hasMeaning = rec && !isGapSource(src.source);
  return {
    ok: true,
    char: ch,
    cp: src.cp || (l0 ? l0.cp : undefined),
    scope: base.meaningScope.get(ch) || (l0 ? 'l0-only' : 'unknown'),
    radicalZh: src.radicalZh ?? l0?.radicalZh ?? null,
    strokes: src.strokes ?? l0?.strokes ?? null,
    pinyin: src.pinyin ?? l0?.pinyin ?? null,
    liushu: src.liushu ?? null,
    liushuClass: src.liushuClass || null,
    composition: src.composition || null,
    // 释义
    hasMeaning,
    meaningZh: hasMeaning ? src.meaningZh : null,
    meaningSource: src.source || null,
    grounding: g.status,
    primitives: g.primitives,
    // 语义锚点：部首义类（无释义的字也有）
    semanticClass: src.semanticClass || null,
    radicalSource: src.radicalSource || null,
    // 构形：IDS 构件分解（客观字形事实）
    ids: src.ids || null,
    classEvidence: src.classEvidence || null,
    phoneticCandidate: src.phoneticCandidate || null,
    // 义阙时要给的可查证线索
    notAvailable: hasMeaning ? null : '义阙：康熙字典与古韵书原文均只记读音，未给训释',
    kangxiRef: src.kangxiRef ?? null,
    kangxiPath: src.kangxiPath ?? null,
    hanyuDazidianRef: src.hanyuDazidianRef ?? null,
    classicBook: src.classicBook ?? null,
    classicalEvidence: src.classicVia === 'reverse' || src.classicalVia === 'reverse-variant' ? src.meaningZh : null,
    variantOf: src.variantOf ?? null,
    stats: { main: base.meta.meaningStats, extension: base.meta.extMeaningStats },
  };
}

// ── 检索轴：按义类/部首/声旁/构形/六书检索 ──────────────────
// 这是把字级四张档（释义、义类、构形、六书）变成可检索索引的入口。
// 查询走预建倒排索引（find-index.mjs）：桶已按最终排序键排好，查询时既不扫全表也不排序。
// 索引是按语言基懒建的——第一次 find 付一次 5 万条排序的钱，之后每次只碰候选桶。
const findIndexCache = new WeakMap();

export function findIndexFor(lang = 'zh') {
  const base = loadLangBase(lang);
  let idx = findIndexCache.get(base);
  if (!idx) {
    idx = buildFindIndex(base.meaningMap, base.meaningScope);
    findIndexCache.set(base, idx);
  }
  return idx;
}

export function findIndexInfo(lang = 'zh') {
  const base = loadLangBase(lang);
  const idx = findIndexCache.get(base);
  return idx ? indexStats(idx) : { built: false };
}

export function findChars(filters = {}, lang = 'zh') {
  const idx = findIndexFor(lang);
  const scope = filters.scope || 'all';
  // 排序：默认 strokes（笔画升序、同笔画按字）。其它键要额外的全局有序数组，懒建并缓存。
  const sort = filters.sort || 'strokes';
  if (!SORT_KEYS.includes(sort)) throw new Error(`未支持的排序: ${sort}（可选 ${SORT_KEYS.join(' / ')}）`);
  // 分页：offset 是「第几行」，after 是「上一页最后一条的排序键」。两者互斥。
  // 游标对数据变动更稳：新字入库不会让行号指错位置。
  const offsetRaw = Math.max(0, Number(filters.offset) || 0);
  const offset = filters.after ? 0 : offsetRaw;
  const limit = filters.limit ? Math.max(0, Number(filters.limit)) : null;
  let afterRec = null;
  if (filters.after) {
    afterRec = parseCursor(sort, filters.after);
    if (!afterRec) throw new Error(`无法解析游标（sort=${sort}）: ${String(filters.after).slice(0, 40)}`);
  }
  const { total, page, more } = searchFindIndex(idx, filters, { offset, limit, sort, afterRec });
  // 游标模式下 nextOffset 没有意义（行号游标与排序键游标不能混用），
  // 但 nextCursor 是确定的：它就是本页最后一条的排序键。
  const lastRow = page[page.length - 1];
  return {
    total,
    offset,
    limit,
    sort,
    returned: page.length,
    hasMore: afterRec ? more : offset + page.length < total,
    nextOffset: (afterRec || offset + page.length >= total) ? null : offset + page.length,
    nextCursor: lastRow ? encodeCursor(sort, lastRow) : null,
    scope,
    filters,
    chars: page,
  };
}

// ── 检索结果的按轴聚合 ───────────────────────────────────────
// 与 findChars 共用同一套筛选语义与同一个索引，只是不取行、只出计数。
// 支持的轴见 GROUP_AXES；轴名与 find 的筛选参数名一致，省得再记一套。
// sample 给每组带最多 N 个例字（0 = 不带）。
export function groupChars(filters = {}, axis, lang = 'zh') {
  const idx = findIndexFor(lang);
  const sort = filters.sort || 'strokes';
  if (!SORT_KEYS.includes(sort)) throw new Error(`未支持的排序: ${sort}（可选 ${SORT_KEYS.join(' / ')}）`);
  const opts = { sample: filters.sample ?? 0, sort };
  const filtersNoPaging = { ...filters };
  delete filtersNoPaging.limit;
  delete filtersNoPaging.offset;
  delete filtersNoPaging.sample;
  delete filtersNoPaging.after;
  const { total, groups } = groupFindIndex(idx, filtersNoPaging, axis, opts);
  return { total, groupBy: axis, sort, groups, filters: filtersNoPaging };
}

export { GROUP_AXES, SAMPLE_MAX, SORT_KEYS };

// ── 语言基信息 ────────────────────────────────────────────────
// round268：数据质量披露（/stats dataQuality）。义阙判据复用 isGapSource（单源）；
// kDefinition 覆盖是「缺证据」状态的对外披露——英文注不是中文辞书释义，不计入 meaningZh。
const dqCache = new Map();
export function dataQualityInfo(lang = 'zh') {
  if (dqCache.has(lang)) return dqCache.get(lang);
  const base = loadLangBase(lang);
  let total = 0, covered = 0;
  for (const [ch, m] of base.meaningMap) {
    if (!isGapSource(m.source)) continue;
    total += 1;
    const c = base.charMap.get(ch);
    if (c && c.definitionEn && String(c.definitionEn).trim()) covered += 1;
  }
  const out = {
    unihanKdefOnGaps: {
      covered,
      total,
      note: 'Unihan kDefinition 英文注对义阙字的覆盖披露（义阙判据=isGapSource）；英文注不是中文辞书释义，不计入释义覆盖率',
    },
  };
  dqCache.set(lang, out);
  return out;
}

export function langInfo(lang = 'zh') {
  const base = loadLangBase(lang);
  return {
    lang,
    l0Chars: base.charCount,
    primitives: base.primCount,
    operators: base.registry.operators.length,
    charMeanings: base.meaningCount,
    ...base.meta
  };
}

export function registeredLanguages() {
  return Object.keys(LANG_REGISTRY);
}
