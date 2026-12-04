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

// 检索参数一律归一成数组：单值 → 长度 1 的数组。
// 同一个轴给多个值就是「或」（class=甲,乙），跨轴仍是「且」——这条边界刻意不做成
// 通用布尔表达式，否则分页与排序语义会立刻变得说不清。
function toList(v) {
  if (v === undefined || v === null || v === '') return null;
  const raw = Array.isArray(v) ? v : [v];
  const out = [];
  for (const x of raw) {
    const s = String(x);
    if (s !== '' && !out.includes(s)) out.push(s);
  }
  return out.length ? out : null;
}

// 选候选桶：取所有已给条件里最小的那条索引桶，并记下是哪条轴产生的它。
// 任何一条被请求的索引值为空（该值不存在），候选就是空集——别再扫全表。
// 同轴多值时取这些桶的并集；并集不是全局有序的，needSort 记下来让调用方补一次排序。
function pickCandidate(idx, filters) {
  let cand = null;
  let candKey = null;
  let picks = 0;
  let needSort = false;

  const consider = (key, list, sorted) => {
    const l = list === undefined ? EMPTY : list;
    picks += 1;
    if (cand === null || l.length < cand.length) { cand = l; candKey = key; needSort = !sorted; }
  };
  // 单值走桶；多值走并集（每条轴上的记录只属于一个桶，所以并集不会有重复）
  const considerAxis = (key, values, map) => {
    if (!values) return;
    if (values.length === 1) { consider(key, map.get(values[0]), true); return; }
    const union = [];
    for (const v of values) {
      const bucket = map.get(v);
      if (bucket) for (const rec of bucket) union.push(rec);
    }
    consider(key, union, false);
  };

  considerAxis('class', toList(filters.class), idx.byClass);
  considerAxis('radical', toList(filters.radical), idx.byRadical);
  considerAxis('phonetic', toList(filters.phonetic), idx.byPhonetic);
  considerAxis('compositionFrom', toList(filters.compositionFrom), idx.byCompositionFrom);
  considerAxis('liushu', toList(filters.liushu), idx.byLiushu);
  considerAxis('liushuSource', toList(filters.liushuSource), idx.byLiushuSource);
  const scope = filters.scope || 'all';
  if (scope === 'main') consider('scope', idx.scopeMain, true);
  else if (scope === 'ext') consider('scope', idx.scopeExt, true);
  if (filters.gap) consider('gap', idx.gap, true);
  if (filters.meaning) consider('meaning', idx.meaning, true);

  if (cand === null) { cand = idx.all; candKey = null; needSort = false; }
  return { cand, candKey, picks, scope, needSort };
}

// 剩余谓词：候选桶已经保证了产生它的那条轴，别在循环里再复核一遍——
// 2 万多条记录上的重复字符串 Map 查表比一次比较贵得多。
// 没有任何剩余谓词时返回 null（调用方可以直通，不必遍历）。
function makeResidualFilter(idx, filters, candKey, scope) {
  const vals = {
    class: toList(filters.class),
    radical: toList(filters.radical),
    phonetic: toList(filters.phonetic),
    compositionFrom: toList(filters.compositionFrom),
    liushu: toList(filters.liushu),
    liushuSource: toList(filters.liushuSource),
  };
  const need = {
    scope: scope !== 'all' && candKey !== 'scope',
    class: Boolean(vals.class) && candKey !== 'class',
    radical: Boolean(vals.radical) && candKey !== 'radical',
    phonetic: Boolean(vals.phonetic) && candKey !== 'phonetic',
    compositionFrom: Boolean(vals.compositionFrom) && candKey !== 'compositionFrom',
    liushu: Boolean(vals.liushu) && candKey !== 'liushu',
    liushuSource: Boolean(vals.liushuSource) && candKey !== 'liushuSource',
    gap: Boolean(filters.gap) && candKey !== 'gap',
    meaning: Boolean(filters.meaning) && candKey !== 'meaning',
  };
  if (!Object.values(need).some(Boolean)) return null;

  const scopeLabel = SCOPE_LABEL[scope];
  return (rec) => {
    if (need.scope && idx.meaningScope.get(rec.char) !== scopeLabel) return false;
    if (need.class && !vals.class.includes(rec.semanticClass?.class)) return false;
    if (need.radical && !vals.radical.includes(rec.radicalZh || rec.semanticClass?.radical)) return false;
    if (need.phonetic && !vals.phonetic.includes(rec.phoneticCandidate?.char)) return false;
    if (need.compositionFrom && !vals.compositionFrom.includes(rec.composition?.radical)) return false;
    if (need.liushu && !vals.liushu.includes(rec.liushuClass?.type)) return false;
    if (need.liushuSource && !vals.liushuSource.includes(rec.liushuClass?.source)) return false;
    if (need.gap && !NO_MEANING_SOURCES.has(rec.source)) return false;
    if (need.meaning && NO_MEANING_SOURCES.has(rec.source)) return false;
    return true;
  };
}

// ── 备用排序 ────────────────────────────────────────────────
// 默认（strokes）不需要额外数组：索引的 all 就是这个顺序，桶也按它排。
// 其它排序要一条独立的全局有序数组，懒建（第一次用到才排，约 40ms），之后 O(1) 取用。
// 有筛选时不能走桶（桶是笔画序的），必须在有序数组上过一遍谓词：O(55,000) ≈ 2–4ms，
// 换来的是「排序、游标、翻页」三者语义一致——先切开再排序会让游标指到错误的位置。
export const SORT_KEYS = ['strokes', 'char', 'cp', 'meaning-first'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const ORDER_COMPARATORS = {
  char: (a, b) => cmpStr(a.char, b.char),
  cp: (a, b) => (a.char.codePointAt(0) ?? 0) - (b.char.codePointAt(0) ?? 0),
  // 有释义的排前面，其余保持笔画序（「先看有义的字」是最常见的浏览诉求）
  'meaning-first': (a, b) => {
    const am = NO_MEANING_SOURCES.has(a.source) ? 1 : 0;
    const bm = NO_MEANING_SOURCES.has(b.source) ? 1 : 0;
    return am - bm || compareRecord(a, b);
  },
};

function orderArray(idx, sort) {
  if (!idx.orders) idx.orders = new Map([['strokes', idx.all]]);
  const cached = idx.orders.get(sort);
  if (cached) return cached;
  const arr = idx.all.slice().sort(ORDER_COMPARATORS[sort]);
  idx.orders.set(sort, arr);
  return arr;
}

// 统一入口：给定筛选与排序，返回「按该排序排好的基础序列 + 还需不需要过滤」。
function candidates(idx, filters, sort) {
  const key = sort && sort !== 'strokes' ? sort : 'strokes';
  if (key !== 'strokes') {
    if (!ORDER_COMPARATORS[key]) throw new Error(`未支持的排序: ${key}`);
    const base = orderArray(idx, key);
    const constraints = ['class', 'radical', 'phonetic', 'compositionFrom', 'liushu', 'liushuSource']
      .filter((k) => toList(filters[k])).length
      + ((filters.scope && filters.scope !== 'all') ? 1 : 0)
      + (filters.gap ? 1 : 0) + (filters.meaning ? 1 : 0);
    // candKey 传 null：桶不是这个顺序的，所有谓词都得在扫描时过一遍
    return { cand: base, candKey: null, picks: constraints, scope: filters.scope || 'all', needSort: false };
  }
  return pickCandidate(idx, filters);
}

// 翻到第 offset 页：在有序序列上边走边筛，只把落在窗口里的记录推入结果，其余只计数。
function windowed(cand, keep, { offset, limit }) {
  const end = limit === null ? Infinity : offset + limit;
  const page = [];
  let total = 0;
  let i = -1;
  for (const rec of cand) {
    if (keep && !keep(rec)) continue;
    i += 1;
    total += 1;
    if (i >= offset && i < end) page.push(rec);
  }
  return { total, page };
}

// 检索：返回 { total, page }。
//
// total 必须精确（调用方靠它翻页），但整页数据不必都物化——所以多条件查询时
// 走着看着，只把落在 [offset, offset+limit) 窗口里的记录推入结果，其余只计数。
//
// 没有剩余谓词时（单约束或无约束、且是默认排序）被选中的桶就是最终序列，直接切片，
// 连过滤循环都不走；无约束时是全表桶，所以这里一律 slice，保证外部拿到的永远是独立数组。
export function searchFindIndex(idx, filters, { offset = 0, limit = null, sort = 'strokes' } = {}) {
  const picked = candidates(idx, filters, sort);
  const { candKey, picks, scope } = picked;
  // 多值 OR 的并集桶丢掉「全局有序」这个性质：先把它排一次，再走后面的过滤与开窗。
  const cand = picked.needSort ? picked.cand.slice().sort(compareRecord) : picked.cand;

  if (picks <= 1 && candKey !== null) {
    return { total: cand.length, page: limit === null
      ? (offset ? cand.slice(offset) : cand.slice())
      : cand.slice(offset, offset + limit) };
  }
  if (cand.length === 0) return { total: 0, page: [] };

  const keep = makeResidualFilter(idx, filters, candKey, scope);
  return windowed(cand, keep, { offset, limit });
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

// ── 按轴聚合 ────────────────────────────────────────────────
// 支持的聚合轴。scope / gap 不是「六轴」之一，但对使用者是同一类问题
// （这批命中按主表/扩展区怎么分？按有义/义阙怎么分？），所以一并算进来。
export const GROUP_AXES = ['class', 'radical', 'phonetic', 'compositionFrom', 'liushu', 'liushuSource', 'scope', 'gap'];

// 每组样例的上限：够看清「这一组是什么」就行，再多就变成变相取行了
export const SAMPLE_MAX = 10;

const GROUP_KEY = {
  class: (idx, rec) => rec.semanticClass?.class,
  radical: (idx, rec) => rec.radicalZh || rec.semanticClass?.radical,
  phonetic: (idx, rec) => rec.phoneticCandidate?.char,
  compositionFrom: (idx, rec) => rec.composition?.radical,
  liushu: (idx, rec) => rec.liushuClass?.type,
  liushuSource: (idx, rec) => rec.liushuClass?.source,
  // 数据里记的是 extension，检索参数用 ext——对外统一成 ext
  scope: (idx, rec) => { const s = idx.meaningScope.get(rec.char); return s === 'extension' ? 'ext' : s; },
  gap: (idx, rec) => (NO_MEANING_SOURCES.has(rec.source) ? 'gap' : 'meaning'),
};

// 按轴聚合：返回 { total, axis, groups: [{ value, count, sample? }] }。
// 排序：count 降序，同数按 value 升序；缺值（null）永远排在最后。
//
// sample 给每组带上最多 N 个例字（默认不带）。为什么要它：只有 18 个数字没法
// 判断「这一组是不是我要的」，而为了看例子去拉 500 条行又太笨。例字按全局顺序取
// 最先遇到的 N 个——与 /find 的行顺序一致，不会两处给出不同的「前三个」。
export function groupFindIndex(idx, filters, axis, { sample = 0, sort = 'strokes' } = {}) {
  if (!GROUP_AXES.includes(axis)) throw new Error(`未支持的聚合轴: ${axis}`);
  const want = Math.max(0, Math.min(SAMPLE_MAX, Math.floor(Number(sample) || 0)));
  const picked = candidates(idx, filters, sort);
  const { candKey, picks, scope } = picked;
  // 例字要按「与 /find 行相同」的顺序取，所以多值 OR 时必须先把并集排好序
  const cand = picked.needSort ? picked.cand.slice().sort(compareRecord) : picked.cand;
  const keep = picks <= 1 && candKey !== null ? null : makeResidualFilter(idx, filters, candKey, scope);

  const counts = new Map();
  const samples = want ? new Map() : null;
  let total = 0;
  for (const rec of cand) {
    if (keep && !keep(rec)) continue;
    total += 1;
    const key = GROUP_KEY[axis](idx, rec);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (samples) {
      const list = samples.get(key);
      if (list) { if (list.length < want) list.push(rec.char); }
      else samples.set(key, [rec.char]);
    }
  }

  const groups = [...counts.entries()].map(([value, count]) => {
    const g = { value: value ?? null, count };
    if (samples) g.sample = samples.get(value) ?? [];
    return g;
  });
  groups.sort((a, b) => {
    if (a.value === null && b.value !== null) return 1;
    if (b.value === null && a.value !== null) return -1;
    if (b.count !== a.count) return b.count - a.count;
    return String(a.value) < String(b.value) ? -1 : 1;
  });
  return { total, axis, groups };
}
