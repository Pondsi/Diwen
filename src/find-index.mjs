// find-index.mjs —— find 检索的预建倒排索引
//
// 未建索引时 findChars 每次都要扫全部 55,000 条记录再排序：
// 「六书=形声」单次要 13ms，其中几乎全花在遍历和 32,775 条的排序上。
//
// 这里把六条检索轴（义类 / 部首 / 声旁 / 构形形旁 / 六书类型 / 六书来源）
// 加上三个开关（义阙 / 有释义 / scope）预先分桶。关键点：先按最终排序键把全表
// 排一次，再单趟把记录推进各个桶——桶天然有序，查询时就完全不需要再排序。
//
// 建索引是懒的（首次 find 才建），耗时与内存占用都在 /health 的 index 字段里可见。

// 与未建索引时逐字节一致的全序：笔画升序，同笔画按字符升序。
// 不要改成 localeCompare：那会按不同机器/不同 Node 的 ICU 数据改变结果顺序。
export function compareRecord(a, b) {
  return (a.strokes || 0) - (b.strokes || 0) || (a.char < b.char ? -1 : 1);
}

// 不带字义的兜底来源（必须与 grounding.mjs 的 NO_MEANING_SOURCES 一致）
const NO_MEANING_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

const EMPTY = Object.freeze([]);

// 检索参数用短名 ext，数据里记的是 extension——两套词都出现过，别混。
const SCOPE_LABEL = { main: 'main', ext: 'extension' };

function push(map, key, rec) {
  if (key === null || key === undefined || key === '') return;
  const list = map.get(key);
  if (list) list.push(rec);
  else map.set(key, [rec]);
}

// meaningMap: 字 -> 记录；meaningScope: 字 -> 'main' | 'extension'
export function buildFindIndex(meaningMap, meaningScope) {
  const t0 = process.hrtime.bigint();
  const all = [];
  for (const rec of meaningMap.values()) all.push(rec);
  all.sort(compareRecord);

  const idx = {
    all,
    meaningScope,
    byClass: new Map(),
    byRadical: new Map(),
    byPhonetic: new Map(),
    byCompositionFrom: new Map(),
    byLiushu: new Map(),
    byLiushuSource: new Map(),
    gap: [],
    meaning: [],
    scopeMain: [],
    scopeExt: [],
    builtMs: 0,
  };

  for (const rec of all) {
    push(idx.byClass, rec.semanticClass?.class, rec);
    // 与检索谓词同一口径：radicalZh 优先，缺了才退回部首义类里的 radical
    push(idx.byRadical, rec.radicalZh || rec.semanticClass?.radical, rec);
    push(idx.byPhonetic, rec.phoneticCandidate?.char, rec);
    push(idx.byCompositionFrom, rec.composition?.radical, rec);
    push(idx.byLiushu, rec.liushuClass?.type, rec);
    push(idx.byLiushuSource, rec.liushuClass?.source, rec);
    if (NO_MEANING_SOURCES.has(rec.source)) idx.gap.push(rec);
    else idx.meaning.push(rec);
    const sc = meaningScope.get(rec.char);
    if (sc === 'main') idx.scopeMain.push(rec);
    else if (sc === 'extension') idx.scopeExt.push(rec);
  }

  idx.builtMs = Number(Number(process.hrtime.bigint() - t0) / 1e6);
  return idx;
}

// 检索：返回 { total, page }。
//
// total 必须精确（调用方靠它翻页），但整页数据不必都物化——所以多条件查询时
// 走着看着，只把落在 [offset, offset+limit) 窗口里的记录推入结果，其余只计数。
// 这样 /find?meaning=1&scope=main&limit=500 不用先铺开 26,604 条再切 500。
//
// picks <= 1 时被选中的桶就是最终序列，直接切片，连过滤循环都不走。
export function searchFindIndex(idx, filters, { offset = 0, limit = null } = {}) {
  let cand = null;
  let candKey = null;
  let picks = 0;
  const consider = (key, list) => {
    const l = list === undefined ? EMPTY : list;
    picks += 1;
    if (cand === null || l.length < cand.length) { cand = l; candKey = key; }
  };

  if (filters.class) consider('class', idx.byClass.get(filters.class));
  if (filters.radical) consider('radical', idx.byRadical.get(filters.radical));
  if (filters.phonetic) consider('phonetic', idx.byPhonetic.get(filters.phonetic));
  if (filters.compositionFrom) consider('compositionFrom', idx.byCompositionFrom.get(filters.compositionFrom));
  if (filters.liushu) consider('liushu', idx.byLiushu.get(filters.liushu));
  if (filters.liushuSource) consider('liushuSource', idx.byLiushuSource.get(filters.liushuSource));
  const scope = filters.scope || 'all';
  if (scope === 'main') consider('scope', idx.scopeMain);
  else if (scope === 'ext') consider('scope', idx.scopeExt);
  if (filters.gap) consider('gap', idx.gap);
  if (filters.meaning) consider('meaning', idx.meaning);

  if (cand === null) { cand = idx.all; candKey = null; }

  // 单约束（或无约束）：桶本身即结果。返回的数组是索引内部桶，调用方只读；
  // 这里一律切片，保证外部拿到的永远是独立数组。
  if (picks <= 1) {
    const page = limit === null
      ? (offset ? cand.slice(offset) : cand.slice())
      : cand.slice(offset, offset + limit);
    return { total: cand.length, page };
  }

  if (cand.length === 0) return { total: 0, page: [] };

  // 候选桶已经保证了产生它的那条轴，别在循环里再复核一遍：
  // 26,720 条 recording 上的重复字符串 Map 查表比一次比较贵得多。
  const needScope = scope !== 'all' && candKey !== 'scope';
  const needClass = Boolean(filters.class) && candKey !== 'class';
  const needRadical = Boolean(filters.radical) && candKey !== 'radical';
  const needPhonetic = Boolean(filters.phonetic) && candKey !== 'phonetic';
  const needFrom = Boolean(filters.compositionFrom) && candKey !== 'compositionFrom';
  const needLiushu = Boolean(filters.liushu) && candKey !== 'liushu';
  const needLiushuSrc = Boolean(filters.liushuSource) && candKey !== 'liushuSource';
  const needGap = Boolean(filters.gap) && candKey !== 'gap';
  const needMeaning = Boolean(filters.meaning) && candKey !== 'meaning';

  const scopeLabel = SCOPE_LABEL[scope];
  const end = limit === null ? Infinity : offset + limit;
  const page = [];
  let total = 0;
  let i = -1;
  for (const rec of cand) {
    if (needScope && idx.meaningScope.get(rec.char) !== scopeLabel) continue;
    if (needClass && rec.semanticClass?.class !== filters.class) continue;
    if (needRadical && (rec.radicalZh || rec.semanticClass?.radical) !== filters.radical) continue;
    if (needPhonetic && rec.phoneticCandidate?.char !== filters.phonetic) continue;
    if (needFrom && rec.composition?.radical !== filters.compositionFrom) continue;
    if (needLiushu && rec.liushuClass?.type !== filters.liushu) continue;
    if (needLiushuSrc && rec.liushuClass?.source !== filters.liushuSource) continue;
    if (needGap && !NO_MEANING_SOURCES.has(rec.source)) continue;
    if (needMeaning && NO_MEANING_SOURCES.has(rec.source)) continue;
    i += 1;
    total += 1;
    if (i >= offset && i < end) page.push(rec);
  }
  return { total, page };
}

// 索引规模自述，供 /health 与压测读取（别在文档里手写这些数字）
export function indexStats(idx) {
  const counts = (m) => m.size;
  return {
    built: true,
    buildMs: idx.builtMs,
    records: idx.all.length,
    classKeys: counts(idx.byClass),
    radicalKeys: counts(idx.byRadical),
    phoneticKeys: counts(idx.byPhonetic),
    compositionKeys: counts(idx.byCompositionFrom),
    liushuKeys: counts(idx.byLiushu),
    gapChars: idx.gap.length,
    meaningChars: idx.meaning.length,
    mainChars: idx.scopeMain.length,
    extChars: idx.scopeExt.length,
  };
}
