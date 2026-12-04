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
//
// 必须返回 0 表示相等——旧写法 `a.char < b.char ? -1 : 1` 在相等时返回 1，
// 排序时看不出来（同一字表里没有两条同笔画同字的记录），但游标比较会把
// 「游标行自己」判成「严格在后」，导致翻页重复一页。游标依赖这个 0。
export function compareRecord(a, b) {
  const d = (a.strokes || 0) - (b.strokes || 0);
  if (d !== 0) return d;
  if (a.char === b.char) return 0;
  return a.char < b.char ? -1 : 1;
}

// 不带字义的兜底来源：结构描述（部首/笔画/读音）与康熙仅注音（原文只有反切，义阙）。
// 二者都只记录字形与读音，不能算「有字义」。
//
// 全仓库只有这一份定义（grounding 也从这里导入）——曾经 find-index 与 grounding 各抄一份，
// `gap`、`meaning-first` 用的是另一份拷贝，一旦有人只改一处，检索结果与 /char 的 gap
// 标志就会悄悄分叉。
export const NO_MEANING_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

// 判据只暴露这一个函数：`meaning-first` 的分组、gap 分组、谓词三处都用它。
// 将来 `gap` 的定义要变，改这一个地方。
export function isGapSource(source) {
  return NO_MEANING_SOURCES.has(source);
}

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
    const am = isGapSource(a.source) ? 1 : 0;
    const bm = isGapSource(b.source) ? 1 : 0;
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

// ── 游标（after / nextCursor）────────────────────────────────
// offset 是「第几行」：数据一变（新字入库、排序键改变）就会指错位置。
// 游标记的是「上一页最后一条的排序键」，翻页时按键找位置，不受行数变动影响。
//
// 编码形如 `strokes|4|U+6C34`：sort 前缀让客户端换排序后能立刻发现游标不匹配，
// 而不是静默翻到奇怪的位置。字形段用 U+XXXX 而不是原字——游标要塞进 HTTP 响应头
// （x-next-cursor），而响应头只允许 ASCII，含中文 Node 会直接抛 ERR_INVALID_CHAR
// 把整个响应打死。解析端同时接受旧的原字形形式，8.18.0 发出的游标仍可继续用。
function encodeChar(ch) {
  return 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
}
function decodeChar(s) {
  if (s.startsWith('U+')) {
    const cp = parseInt(s.slice(2), 16);
    if (!Number.isFinite(cp) || cp < 0 || cp > 0x10FFFF) return null;
    try { return String.fromCodePoint(cp); } catch { return null; }
  }
  return s;   // 旧形式：原字形
}

export function encodeCursor(sort, rec) {
  const gap = isGapSource(rec.source) ? 1 : 0;
  const strokes = rec.strokes || 0;
  const ch = encodeChar(rec.char);
  switch (sort) {
    case 'char': return `char|${ch}`;
    case 'cp': return `cp|${ch}`;
    case 'meaning-first': return `meaning-first|${gap}|${strokes}|${ch}`;
    case 'strokes':
    default: return `strokes|${strokes}|${ch}`;
  }
}

// 解析失败或 sort 不匹配返回 null，调用方据此回 400——宁可报错也别静默给空页。
export function parseCursor(sort, cursor) {
  if (typeof cursor !== 'string' || !cursor) return null;
  const parts = cursor.split('|');
  if (parts[0] !== sort) return null;
  switch (sort) {
    case 'char':
    case 'cp': {
      if (parts.length !== 2) return null;
      const ch = decodeChar(parts[1]);
      return ch ? { char: ch } : null;
    }
    case 'meaning-first': {
      if (parts.length !== 4) return null;
      const gap = Number(parts[1]);
      const strokes = Number(parts[2]);
      const ch = decodeChar(parts[3]);
      if ((gap !== 0 && gap !== 1) || !Number.isFinite(strokes) || !ch) return null;
      return { char: ch, strokes, source: gap ? 'tier2b-structural' : 'kangxi-real' };
    }
    case 'strokes':
    default: {
      if (parts.length !== 3) return null;
      const strokes = Number(parts[1]);
      const ch = decodeChar(parts[2]);
      if (!Number.isFinite(strokes) || !ch) return null;
      return { char: ch, strokes };
    }
  }
}

// 在有序序列里找到「严格在游标之后」的起始位置。
// 比较走的就是该排序自己的比较器，所以游标在四种排序下语义一致。
function startAfter(cand, sort, cursorRec) {
  const cmp = sort === 'strokes' ? compareRecord : ORDER_COMPARATORS[sort];
  for (let i = 0; i < cand.length; i += 1) {
    if (cmp(cand[i], cursorRec) > 0) return i;
  }
  return cand.length;   // 游标在最后一页之后 → 空页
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
// 给了 after 就改成「从游标之后开始」：total 仍数全部命中（它不随游标变化），
// 只有窗口起点被推后——所以客户端拿到的 total 永远是这个筛选条件的总数。
function windowed(cand, keep, { offset, limit, afterRec, sort }) {
  const end = limit === null ? Infinity : offset + limit;
  const cmp = afterRec ? (sort === 'strokes' ? compareRecord : ORDER_COMPARATORS[sort]) : null;
  const page = [];
  let total = 0;
  let i = -1;
  let more = false;
  for (const rec of cand) {
    if (keep && !keep(rec)) continue;
    total += 1;
    if (cmp && cmp(rec, afterRec) <= 0) continue;   // 游标之前的行只计数，不进窗口
    i += 1;
    if (i >= offset && i < end) page.push(rec);
    // 过了窗口只标 more、不退出：total 必须数完全部命中（契约：total 不随 limit 变化）。
    // 早退省的那点时间，是拿「limit=1 时 total 变成 2」换来的，测试立刻就抓到了。
    else if (i >= end) more = true;
  }
  return { total, page, more };
}

// 检索：返回 { total, page, more }。
//
// total 必须精确（调用方靠它翻页），但整页数据不必都物化——所以多条件查询时
// 走着看着，只把落在 [offset, offset+limit) 窗口里的记录推入结果，其余只计数。
//
// 没有剩余谓词时（单约束或无约束、且是默认排序）被选中的桶就是最终序列，直接切片，
// 连过滤循环都不走；无约束时是全表桶，所以这里一律 slice，保证外部拿到的永远是独立数组。
export function searchFindIndex(idx, filters, { offset = 0, limit = null, sort = 'strokes', afterRec = null } = {}) {
  const picked = candidates(idx, filters, sort);
  const { candKey, picks, scope } = picked;
  // 多值 OR 的并集桶丢掉「全局有序」这个性质：先把它排一次，再走后面的过滤与开窗。
  const cand = picked.needSort ? picked.cand.slice().sort(compareRecord) : picked.cand;
  // 游标与排序键强相关：sort 是备用顺序时，游标也要在那条有序序列上找位置
  const start = afterRec ? startAfter(cand, sort, afterRec) : null;

  if (picks <= 1 && candKey !== null) {
    const base = start !== null ? start : offset;
    const page = limit === null
      ? (base ? cand.slice(base) : cand.slice())
      : cand.slice(base, base + limit);
    return {
      total: cand.length,
      page,
      more: base + page.length < cand.length,
    };
  }
  if (cand.length === 0) return { total: 0, page: [], more: false };

  const keep = makeResidualFilter(idx, filters, candKey, scope);
  return windowed(cand, keep, { offset: start !== null ? 0 : offset, limit, afterRec, sort });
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
