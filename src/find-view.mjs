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
export const FIND_COLUMNS = [
  { key: 'char', label: '字', get: (r) => r.char },
  { key: 'cp', label: '码位', get: (r) => r.cp ?? '' },
  { key: 'radical', label: '部首', get: (r) => r.radical ?? '' },
  { key: 'strokes', label: '笔画', get: (r) => r.strokes ?? '' },
  { key: 'pinyin', label: '读音', get: (r) => r.pinyin ?? '' },
  { key: 'class', label: '义类', get: (r) => r.semanticClass?.class ?? '' },
  { key: 'liushuClass', label: '六书', get: (r) => r.liushu?.type ?? '' },
  { key: 'liushuSource', label: '六书来源', get: (r) => r.liushu?.source ?? '' },
  { key: 'liushuFinal', label: '六书定论', get: (r) => r.liushuFinal?.type ?? '' },
  { key: 'composition', label: '构形', get: (r) => r.composition?.text ?? '' },
  { key: 'ids', label: 'IDS', get: (r) => r.ids?.primary ?? '' },
  { key: 'phonetic', label: '声旁', get: (r) => r.phoneticCandidate?.char ?? '' },
  { key: 'meaningSource', label: '释义来源', get: (r) => r.meaningSource ?? '' },
  { key: 'meaning', label: '释义', get: (r) => r.meaning ?? '' },
];

export const EXPORT_FORMATS = ['table', 'tsv', 'csv', 'jsonl', 'json'];

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function tsvCell(v) {
  return String(v ?? '').replace(/[\t\r\n]+/g, ' ');
}

// rows 是 slimFindChar 的数组；format=table/json 由调用方自己处理
export function serializeRows(rows, format, { bom = false } = {}) {
  if (format === 'csv') {
    const head = FIND_COLUMNS.map(c => csvCell(c.label)).join(',');
    const body = rows.map(r => FIND_COLUMNS.map(c => csvCell(c.get(r))).join(','));
    return (bom ? '\ufeff' : '') + [head, ...body].join('\r\n') + '\r\n';
  }
  if (format === 'tsv') {
    const head = FIND_COLUMNS.map(c => tsvCell(c.label)).join('\t');
    const body = rows.map(r => FIND_COLUMNS.map(c => tsvCell(c.get(r))).join('\t'));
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
