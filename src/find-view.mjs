// find-view.mjs —— find 检索结果的唯一行视图与导出序列化
//
// CLI 与 HTTP 共用这里的一份列定义，避免两处各写一套导致字段漂移。
// 行形状（slimFindChar）就是 /find 的 JSON 契约，改动会影响 tests/char-server.mjs。

const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

export function isGapSource(source) {
  return GAP_SOURCES.has(source);
}

// 冻结行形状：义阙字的 meaning 恒为 null，绝不回退成猜测。
export function slimFindChar(rec) {
  const gap = isGapSource(rec.source);
  return {
    char: rec.char, cp: rec.cp, radical: rec.radicalZh ?? null, strokes: rec.strokes ?? null,
    pinyin: rec.pinyin ?? null,
    meaning: gap ? null : rec.meaningZh,
    meaningSource: rec.source,
    gap,
    semanticClass: rec.semanticClass ?? null,
    ids: rec.ids ?? null,
    composition: rec.composition ?? null,
    liushu: rec.liushuClass ?? null,
    liushuFinal: rec.liushuFinal ?? null,
    phoneticCandidate: rec.phoneticCandidate ?? null,
    kangxiRef: rec.kangxiRef ?? null,
    hanyuDazidianRef: rec.hanyuDazidianRef ?? null,
  };
}

// 导出列（顺序即列序）。get 只读 slimFindChar 的形状。
// from 是取值来源在 JSON 行里的点路径（如 class ← semanticClass.class），
// 是「行键 → 导出列」映射的单一事实来源（/schema 的 exportColumns 由它生成）；
// 它与 get 必须指同一处取值，tests/find-export.mjs 用真行数据逐列核对。
export const FIND_COLUMNS = [
  { key: 'char', label: '字', from: 'char', get: (r) => r.char },
  { key: 'cp', label: '码位', from: 'cp', get: (r) => r.cp ?? '' },
  { key: 'radical', label: '部首', from: 'radical', get: (r) => r.radical ?? '' },
  { key: 'strokes', label: '笔画', from: 'strokes', get: (r) => r.strokes ?? '' },
  { key: 'pinyin', label: '读音', from: 'pinyin', get: (r) => r.pinyin ?? '' },
  { key: 'class', label: '义类', from: 'semanticClass.class', get: (r) => r.semanticClass?.class ?? '' },
  { key: 'liushuClass', label: '六书', from: 'liushu.type', get: (r) => r.liushu?.type ?? '' },
  { key: 'liushuSource', label: '六书来源', from: 'liushu.source', get: (r) => r.liushu?.source ?? '' },
  { key: 'liushuFinal', label: '六书定论', from: 'liushuFinal.type', get: (r) => r.liushuFinal?.type ?? '' },
  { key: 'composition', label: '构形', from: 'composition.text', get: (r) => r.composition?.text ?? '' },
  { key: 'ids', label: 'IDS', from: 'ids.primary', get: (r) => r.ids?.primary ?? '' },
  { key: 'phonetic', label: '声旁', from: 'phoneticCandidate.char', get: (r) => r.phoneticCandidate?.char ?? '' },
  { key: 'meaningSource', label: '释义来源', from: 'meaningSource', get: (r) => r.meaningSource ?? '' },
  { key: 'meaning', label: '释义', from: 'meaning', get: (r) => r.meaning ?? '' },
];

// /find JSON 行的键（slimFindChar 的形状）。与 FIND_COLUMNS 不是一回事：
// 列（FIND_COLUMNS）是给人看/导出的表头，可能取嵌套值（如 class ← semanticClass.class）；
// 行键是 JSON 里真实的顶层字段名。投影只能按行键做，否则「我要 class」会拼错路径。
export const FIND_ROW_KEYS = Object.freeze([
  'char', 'cp', 'radical', 'strokes', 'pinyin', 'meaning', 'meaningSource', 'gap',
  'semanticClass', 'ids', 'composition', 'liushu', 'liushuFinal',
  'phoneticCandidate', 'kangxiRef', 'hanyuDazidianRef',
]);

// 行投影：按请求给的键挑字段，**保留请求里的顺序**。
// 顺序是调用方显式要的，替他重排反而更难预测（「我要 meaning,char」就是想要那个顺序）。
// 未知键由调用方先校验，这里只负责挑——投影出错要早失败，不能悄悄少一个键。
export function projectRows(rows, keys) {
  return rows.map((row) => {
    const out = {};
    for (const k of keys) out[k] = row[k];
    return out;
  });
}

export const EXPORT_FORMATS = ['table', 'tsv', 'csv', 'jsonl', 'json'];

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function tsvCell(v) {
  return String(v ?? '').replace(/[\t\r\n]+/g, ' ');
}

// rows 是 slimFindChar 的数组；format=table/json 由调用方自己处理。
// columns：只导出这些列（FIND_COLUMNS 的 key），默认全列。导出列契约是「全列」，
// 裁剪是显式 opt-in——默认形态不变，Excel 用户要少几列时不用先拉全表再删列。
export function serializeRows(rows, format, { bom = false, columns = null } = {}) {
  const cols = columns
    ? columns.map(k => FIND_COLUMNS.find(c => c.key === k)).filter(Boolean)
    : FIND_COLUMNS;
  if (format === 'csv') {
    const head = cols.map(c => csvCell(c.label)).join(',');
    const body = rows.map(r => cols.map(c => csvCell(c.get(r))).join(','));
    return (bom ? '\ufeff' : '') + [head, ...body].join('\r\n') + '\r\n';
  }
  if (format === 'tsv') {
    const head = cols.map(c => tsvCell(c.label)).join('\t');
    const body = rows.map(r => cols.map(c => tsvCell(c.get(r))).join('\t'));
    return [head, ...body].join('\n') + '\n';
  }
  if (format === 'jsonl') {
    return rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
  }
  throw new Error(`未支持的导出格式: ${format}`);
}

export const FORMAT_MIME = {
  csv: 'text/csv; charset=utf-8',
  tsv: 'text/tab-separated-values; charset=utf-8',
  jsonl: 'application/x-ndjson; charset=utf-8',
};
