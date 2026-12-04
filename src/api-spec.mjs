// api-spec.mjs —— 字义服务的接口契约唯一来源
//
// server.mjs 的 / 帮助文本与 docs/api/index.html 都从这里生成，
// 避免「代码改了文档没改」。新增端点只改这一处。

export const SERVICE = {
  name: 'diwen-char-service',
  title: '迪文字义服务（L0 字义层）',
  description:
    '把 L0 字义层的四张档（释义 / 义类 / 构形 / 六书）暴露为 HTTP 接口，供外部按字查询与按轴检索。' +
    '默认只绑 127.0.0.1，不对外网暴露。义阙字只返回字形档与古籍页码，不回退成猜测（semanticApproval=false）。',
  disclaimer:
    '释义覆盖率是古籍事实；语义锚点=释义∪部首义类，不等于释义。义类一致率 78.30% [75.89, 80.70]，' +
    '构形描述实测准确率与六书准确率各自单列在响应的 reliability 字段里——三者都不是释义，不能当结论用。',
};

// 响应契约版本。每个 JSON 响应体的第一个字段就是它，响应头另有 x-schema-version。
//
// 递增规则（只有破坏性变更才动）：
//   +1 主版本：删字段 / 改字段类型 / 改字段语义（同名不同义）
//   次版本：已有字段的取值范围或精度变化（客户端可能需要重新校验）
//   修订号：新增可选字段、修文档错误（客户端应忽略未知字段）
// 也就是说，只要客户端忽略未知字段并按主版本兜底，字段演进不会突然打断它们。
// 冻结的字段形状由 tests/api-snapshot.mjs 把关，改了形状必须同步 tests/snapshots/。
export const SCHEMA_VERSION = '1.0.0';

export const SCHEMA_POLICY =
  '响应体恒带 schemaVersion（含错误响应）。新增字段递增修订号，删字段或改类型递增主版本；' +
  '客户端应忽略未知字段，并在主版本不匹配时显式报错而不是猜。';

// type: 'string' | 'int' | 'bool' | 'enum'
export const ENDPOINTS = [
  {
    method: 'GET',
    path: '/',
    summary: '接口说明（纯文本）',
    description: '返回本服务的端点清单。',
    params: [],
    responseType: 'text/plain',
    example: '/',
  },
  {
    method: 'GET',
    path: '/health',
    summary: '健康检查 + 数据版本',
    description: '探活与口径确认。l0Chars 是字级基规模，charMeanings 是释义表规模（主表+扩展档）。',
    params: [],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      ok: true,
      service: 'diwen-char-service',
      l0Chars: 55000,
      charMeanings: 55000,
      semanticApproval: false,
      cache: { entries: 2, hits: 0, misses: 1, evictions: 0, hitRate: 0, bytes: 1444, maxEntries: 4096, maxBytes: 33554432 },
    },
    example: '/health',
    notes: [
      'cache 是进程内 LRU 的实时计数，只统计 /char 与 /find 两个可缓存端点。',
      'findIndex 是检索倒排索引的状态：首次 /find 之前是 { built: false }，建好后给出各轴分桶规模与建表耗时。',
    ],
  },
  {
    method: 'GET',
    path: '/stats',
    summary: '覆盖率与统计口径',
    description:
      '主表与扩展档分开报。主表收现代汉语实际用字（基本区+扩展A，26,720 字，释义覆盖 99.57%）；' +
      '扩展档收扩B及以后的生僻字（28,280 字，释义覆盖 60.45%）。合成一个总覆盖率会被生僻字稀释，误导性。',
    params: [],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      semanticApproval: false,
      main: { scope: 'main', total: 26720, coverageByMeaning: 0.9957, semanticAnchor: { anchorRate: 1 }, compositions: {}, liushu: {} },
      extension: { scope: 'extension', total: 28280, coverageByMeaning: 0.6045, semanticAnchor: { anchorRate: 1 }, compositions: {}, liushu: {} },
      note: '释义覆盖率是古籍事实；语义锚点=释义∪部首义类，不等于释义。',
    },
    example: '/stats',
  },
  {
    method: 'GET',
    path: '/char/{汉字}',
    summary: '单字档案',
    description:
      '一个字一条档案：字形档、释义、字义接地、语义锚点、IDS 构形、构形描述、六书、声旁候选、古籍页码。' +
      '义阙字（gap=true）的 meaning 恒为 null，同时给出 gapNote 与康熙/汉语大字典页码，供自己去查原书。',
    params: [{ name: '汉字', in: 'path', type: 'string', required: true, description: '单个汉字，多字返回 400。' }],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      char: '水',
      cp: 'U+6C34',
      scope: 'main',
      form: { radical: '水', strokes: 4, pinyin: 'shui3', liushu_v6: '象形' },
      meaning: '（释义原文）',
      meaningSource: 'shuowen',
      gap: false,
      gapNote: null,
      grounding: 'MEANING_GROUNDED',
      primitives: ['水'],
      semanticClass: { class: '自然·水火', radical: '水', radicalMeaning: '形旁义的原文' },
      ids: { primary: '⿻...', structure: null, components: [] },
      composition: { text: '从X，Y声', confidence: 'high', measuredAccuracy: 0.8 },
      liushuClass: { type: '形声', source: 'structural-rule-v3', measuredAccuracy: 0.6563 },
      phoneticCandidate: { char: 'X', method: 'ids-rightmost', measuredPrecision: 0.6961, confidence: 'medium' },
      refs: { kangxi: '卷十一·水部', kangxiPath: '...', hanyuDazidian: '...' },
      reliability: {
        semanticClassAccuracy: 0.783, compositionAccuracy: 0.8, liushuAccuracy: 0.6563,
        note: '义类/构形/六书都不是释义，各有实测准确率，不可当结论。',
      },
    },
    example: '/char/' + encodeURIComponent('水'),
    notes: [
      '义阙样例：/char/𠀓 → gap=true、meaning=null、refs.kangxi 非空。',
      '不在 L0 字级基内的字符返回 404。',
    ],
  },
  {
    method: 'GET',
    path: '/find',
    summary: '按轴检索（含按轴聚合）',
    description:
      '六轴筛选（义类 / 部首 / 声旁 / 构形形旁 / 六书类型 / 六书来源），另加义阙与有释义两个开关。' +
      '结果按笔画升序稳定排序，offset 是稳定排序后的游标位置，total 不随 limit 变化而改变。' +
      '传 groupBy 则改为返回该轴的分组计数，不返回行——省掉「拉 500 条自己数」这一步。',
    params: [
      { name: 'class', in: 'query', type: 'string', description: '义类（17 类之一，见下表）' },
      { name: 'radical', in: 'query', type: 'string', description: '康熙部首字' },
      { name: 'phonetic', in: 'query', type: 'string', description: '声旁候选字' },
      { name: 'from', in: 'query', type: 'string', description: '构形描述里的形旁字' },
      { name: 'liushu', in: 'query', type: 'enum', enum: ['形声', '会意', '象形', '指事', '转注', '假借'], description: '结构规则层六书类型' },
      { name: 'liushuSource', in: 'query', type: 'string', description: '六书判定的来源层（如 structural-rule-v3 / shuowen-marker），与 CLI 的 --liushu-source 同义' },
      { name: 'gap', in: 'query', type: 'bool', description: '只取义阙字（康熙与韵书均只注音）' },
      { name: 'meaning', in: 'query', type: 'bool', description: '只取有释义的字' },
      { name: 'scope', in: 'query', type: 'enum', enum: ['main', 'ext', 'all'], description: '限定主表 / 扩展档，默认 all' },
      { name: 'limit', in: 'query', type: 'int', description: '每页条数，默认 50，上限 500（超出被夹紧）' },
      { name: 'offset', in: 'query', type: 'int', description: '游标位置，配合 nextOffset 翻页' },
      { name: 'format', in: 'query', type: 'enum', enum: ['json', 'tsv', 'csv', 'jsonl'], description: '返回格式，非 json 时改为附件下载' },
      { name: 'pretty', in: 'query', type: 'bool', description: 'JSON 缩进输出。默认 0（紧凑）；传 1 得两空格缩进版，便于人读' },
    ],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      total: 1639, offset: 0, limit: 500, returned: 500, hasMore: true, nextOffset: 500,
      filters: { radical: '水' },
      chars: [{ char: '氹', cp: 'U+6C39', radical: '水', strokes: 5, pinyin: 'dang4', meaning: '（释义）', meaningSource: 'kangxi', gap: false, semanticClass: { class: '自然·水火' }, ids: { primary: '⿱' }, composition: null, liushu: null, liushuFinal: null, phoneticCandidate: null, kangxiRef: '...', hanyuDazidianRef: null }],
    },
    example: '/find?class=' + encodeURIComponent('自然·水火') + '&gap=1&scope=ext&limit=5',
    notes: [
      '至少给一个筛选条件，否则 400 并回 available 列表。',
      'limit 上限 500；越界 offset 返回空页且 hasMore=false、nextOffset=null。',
      'format=csv/tsv/jsonl 时返回附件（text/csv、text/tab-separated-values、application/x-ndjson），列定义与 CLI 的 diwen find --format 完全一致。',
      'liushuSource 的取值以数据为准：当前是 structural-rule-v3（53,545 字，结构规则推断）与 shuowen-marker（1,455 字，说文直接标注），后者不该混进前者的准确率里宣传。',
      'groupBy 与 format/limit/offset 互斥：给了 groupBy 就只回计数，忽略分页与导出格式。',
    ],
  },
];

export function helpText() {
  const lines = [`${SERVICE.title}`];
  for (const e of ENDPOINTS) lines.push(`${e.method} ${e.path}`);
  const find = ENDPOINTS.find(e => e.path === '/find');
  const q = find.params.filter(p => p.in === 'query').map(p => {
    if (p.type === 'bool') return `${p.name}=1`;
    return `${p.name}=<${p.type === 'enum' ? p.enum.join('|') : p.type}>`;
  }).join('&');
  lines.push(`  /find?${q}`);
  lines.push(`响应契约版本 schemaVersion=${SCHEMA_VERSION}（响应体首字段，另见响应头 x-schema-version）`);
  return lines.join('\n') + '\n';
}
