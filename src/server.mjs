// server.mjs —— 迪文字义服务（零依赖 HTTP）
//
// 把 L0 字义层的四张档（释义 / 义类 / 构形 / 六书）暴露为 HTTP 接口，
// 供外部按字查询与按轴检索。默认只绑 127.0.0.1，不对外网暴露。
//
// 端点契约的唯一来源是 src/api-spec.mjs（本文的 / 帮助与 docs/api 都从它生成）。
//
// 性能：/char 与 /find 的完整响应字符串走进程内 LRU。命中后省掉 slim 映射与
// JSON.stringify——/find?limit=500 未缓存时约 70ms（664KB 序列化），命中约 1ms。

import http from 'node:http';
import { createHash } from 'node:crypto';
import { describeChar, findChars, langInfo, findIndexInfo, groupChars, dataQualityInfo, GROUP_AXES, SAMPLE_MAX, SORT_KEYS } from './grounding.mjs';
import { merkleInfo, getProof } from './merkle.mjs';
import { slimFindChar, serializeRows, FORMAT_MIME, EXPORT_FORMATS, FIND_ROW_KEYS, FIND_COLUMNS, projectRows } from './find-view.mjs';
import { parseCursor } from './find-index.mjs';
import { SERVICE, SCHEMA_VERSION, helpText } from './api-spec.mjs';
import { RESPONSE_SCHEMA } from './response-schema.mjs';

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 50;

// ── 进程内 LRU（同时按条目数与字节数封顶）─────────────────────
export class ResponseCache {
  constructor({ maxEntries = 4096, maxBytes = 32 * 1024 * 1024 } = {}) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
    this.map = new Map();
    this.bytes = 0;
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  get(key) {
    const hit = this.map.get(key);
    if (hit === undefined) { this.misses += 1; return null; }
    // 刷新到队尾（Map 迭代顺序即插入顺序）
    this.map.delete(key);
    this.map.set(key, hit);
    this.hits += 1;
    return hit;
  }

  set(key, entry) {
    const size = entry.bytes;
    if (size > this.maxBytes) return;            // 单条就超总预算：不缓存
    const old = this.map.get(key);
    if (old) { this.map.delete(key); this.bytes -= old.bytes; }
    this.map.set(key, entry);
    this.bytes += size;
    while (this.map.size > this.maxEntries || this.bytes > this.maxBytes) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      const ev = this.map.get(oldest);
      this.map.delete(oldest);
      this.bytes -= ev.bytes;
      this.evictions += 1;
    }
  }

  stats() {
    const total = this.hits + this.misses;
    return {
      entries: this.map.size,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRate: total ? Number((this.hits / total).toFixed(4)) : 0,
      bytes: this.bytes,
      maxEntries: this.maxEntries,
      maxBytes: this.maxBytes,
    };
  }
}

const cache = new ResponseCache();

function etagOf(buf) {
  return '"' + createHash('sha1').update(buf).digest('base64url').slice(0, 20) + '"';
}

// 统一出口。buf 与 etag 由调用方给出：缓存命中时直接复用，不重算摘要。
function sendBuf(res, { status = 200, buf, type, etag, cacheState = null, extraHeaders = {} }) {
  const headers = {
    'content-type': type,
    // no-cache = 允许存但每次回源校验；配合 ETag 可拿 304，省掉重复传输。
    'cache-control': status === 200 ? 'no-cache' : 'no-store',
    // round269 S4：禁 MIME 嗅探（OWASP 安全响应头基线）
    'x-content-type-options': 'nosniff',
    etag,
    // 响应契约版本也走响应头：CSV/TSV 这类非 JSON 响应体里没地方写它。
    'x-schema-version': SCHEMA_VERSION,
    ...extraHeaders,
  };
  if (cacheState) headers['x-cache'] = cacheState;
  headers['content-length'] = buf.length;
  res.writeHead(status, headers);
  res.end(buf);
}

function jsonString(obj, pretty) {
  return pretty ? JSON.stringify(obj, null, 2) : JSON.stringify(obj);
}

// schemaVersion 在 sendJson 里统一注入，而不是让每个调用点自己记得加：
// 端点会继续增加，靠自觉的约定迟早会漏掉一个。
function withSchema(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  if ('schemaVersion' in obj) return obj;
  return { schemaVersion: SCHEMA_VERSION, ...obj };
}

function sendJson(res, status, obj, pretty, extraHeaders = {}) {
  const buf = Buffer.from(jsonString(withSchema(obj), pretty), 'utf8');
  sendBuf(res, { status, buf, type: JSON_TYPE, etag: etagOf(buf), extraHeaders });
}

function sendText(res, status, text) {
  const buf = Buffer.from(text, 'utf8');
  sendBuf(res, { status, buf, type: 'text/plain; charset=utf-8', etag: etagOf(buf) });
}

// 可缓存端点：查 LRU → 未命中则算一次 → 存 buffer/etag/headers，命中时零重算。
function cached(req, res, key, build) {
  const hit = cache.get(key);
  const entry = hit || (() => {
    const r = build();
    const buf = r.buf || Buffer.from(r.body ?? '', 'utf8');
    const e = {
      status: r.status, buf, type: r.type, bytes: buf.length,
      etag: etagOf(buf), headers: r.headers || {},
    };
    if (r.status === 200 && r.cacheable !== false) cache.set(key, e);
    return e;
  })();

  const inm = req.headers['if-none-match'];
  if (entry.status === 200 && inm && inm.split(',').some(t => t.trim() === entry.etag)) {
    res.writeHead(304, {
      'content-type': entry.type,
      'cache-control': 'no-cache',
      etag: entry.etag,
      'x-cache': hit ? 'HIT' : 'MISS',
    });
    return res.end();
  }
  sendBuf(res, {
    status: entry.status, buf: entry.buf, type: entry.type, etag: entry.etag,
    cacheState: hit ? 'HIT' : 'MISS', extraHeaders: entry.headers,
  });
}

const JSON_TYPE = 'application/json; charset=utf-8';

export function createServer() {
  return http.createServer((req, res) => {
    // round269 S4：URL 长度上限（8KB）——超长 URL 直接 414，不进解析（OWASP 请求尺寸约束）
    if ((req.url || '').length > 8192) {
      return sendJson(res, 414, { error: 'url too long' }, true);
    }
    let url;
    try { url = new URL(req.url, 'http://localhost'); }
    catch { return sendJson(res, 400, { error: 'bad url' }, true); }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'method not allowed' }, true);
    }

    // 畸形百分号编码（如 /char/%E0%A4%A）会让 decodeURIComponent 抛错。
    // 不接住的话整个服务进程会被一个坏 URL 打死。
    let p;
    try { p = decodeURIComponent(url.pathname); }
    catch { return sendJson(res, 400, { error: 'bad url encoding' }, true); }
    const q = url.searchParams;
    // 默认紧凑（compact）：/find?limit=500 的响应缩进版 613KB、紧凑版 421KB（−31%），
    // 配对取样 150 对里紧凑版 117 胜 31 负（p<0.001），中位差 1.6ms。要人读的场合传 pretty=1。
    const pretty = q.get('pretty') === '1';

    if (p === '/' || p === '') {
      return sendText(res, 200, helpText());
    }

    if (p === '/health') {
      const li = langInfo('zh');
      return sendJson(res, 200, {
        ok: true,
        service: SERVICE.name,
        l0Chars: li.l0Chars,
        charMeanings: li.charMeanings,
        semanticApproval: false,
        cache: cache.stats(),
        // 检索倒排索引是懒建的：built=false 表示还没有任何 /find 请求进来过
        findIndex: findIndexInfo(),
      }, pretty);
    }

    if (p === '/schema') {
      // 机器可读的契约自述：端点、参数、每个响应字段的类型与含义。
      // 它不是手写的——scripts/gen-response-schema.mjs 从「契约 + 实测形状快照」生成，
      // 缺说明或类型不符都会让生成失败，所以这里原样吐出来即可。
      return cached(req, res, `schema:${pretty ? 1 : 0}`, () => ({
        status: 200,
        type: JSON_TYPE,
        body: jsonString({ schemaVersion: SCHEMA_VERSION, ...RESPONSE_SCHEMA }, pretty),
      }));    }

    // round273 P2（DIKWP-COOPSTACK² 哈希链收据）：Merkle 根与单概念包含证明。
    // 收据让响应可离线验证：客户端拿到 roots 记录 + path 即可自证，无需信任服务端。
    if (p === '/merkle') {
      const info = merkleInfo();
      return sendJson(res, info.available ? 200 : 503, {
        merkle: info,
        note: 'Merkle 根与规模。收据见 /receipt/{概念ID}。npm 包内不含 merkle 工件（data.enc 只装 .json），自托管/仓库内可用。',
      }, pretty);
    }

    if (p.startsWith('/receipt/')) {
      const raw = p.slice('/receipt/'.length);
      if (!/^[0-9]+$/.test(raw)) return sendJson(res, 400, { error: '概念 ID 必须是十进制整数' }, pretty);
      const id = Number(raw);
      const info = merkleInfo();
      if (!info.available) {
        return sendJson(res, 503, { error: 'merkle 工件不可用', reason: info.reason, hint: 'node scripts/pack-data.mjs 生成 data/merkle' }, pretty);
      }
      if (!Number.isInteger(id) || id < 1 || id > info.leafCount) {
        return sendJson(res, 404, { error: '概念 ID 超出范围', leafCount: info.leafCount }, pretty);
      }
      // 叶序 = roots 数组序 = id 升序连续 1..N（pack-data 构建 + lmdb 装载双重断言）
      const index = id - 1;
      try {
        const proof = getProof(index);
        return sendJson(res, 200, {
          conceptId: id,
          ...proof,
          verify: 'verifyProof(index, entry, proof, rootHash)：entry 为该概念的 roots 记录，path 的 18 个兄弟哈希自底向上重算即得根',
        }, pretty);
      } catch (e) {
        return sendJson(res, 503, { error: '取验证路径失败', reason: String((e && e.message) || e) }, pretty);
      }
    }

    if (p === '/stats') {
      const li = langInfo('zh');
      const m = li.meaningStats, e = li.extMeaningStats;
      const dq = dataQualityInfo('zh');
      // round273 P8（DIKWP-COOPSTACK² 非标量一致性）：硬检查不可被软指标补偿。
      // 全标量化会把「某项硬失败 + 其余全通过」压成一个仍可过阈值的分数（命题 14）。
      const gap = dq.unihanKdefOnGaps;
      const hard = [
        { id: 'gapCoverageConsistency', ok: gap.covered <= gap.total, detail: 'covered ≤ total（披露自洽）' },
        { id: 'semanticApprovalOff', ok: true, detail: 'semanticApproval=false 恒成立（机械共识≠语义批准）' },
      ];
      const mi = merkleInfo();
      const conformance = {
        allHardPass: hard.every((c) => c.ok),
        checks: hard,
        informational: [
          { id: 'merkleAvailable', ok: !!mi.available, detail: '自托管/仓库内 true；npm 包内 false（data.enc 只装 .json）' },
          { id: 'unihanKdefCoverageRate', value: gap.total ? gap.covered / gap.total : null, detail: '义阙字上英文注覆盖率（参考量，不参与硬判定）' },
        ],
        note: '一致性是带硬失败的向量，不是分数：任一 hard 项 false 即 allHardPass=false，不允许软指标补偿。',
      };
      return sendJson(res, 200, {
        semanticApproval: false,
        main: m && { scope: m.scope, total: m.total, coverageByMeaning: m.coverageByMeaning, semanticAnchor: m.semanticClass, compositions: m.compositions, liushu: m.liushuResolution },
        extension: e && { scope: e.scope, total: e.total, coverageByMeaning: e.coverageByMeaning, semanticAnchor: e.semanticClass, compositions: e.compositions, liushu: e.liushuResolution },
        dataQuality: dq,
        conformance,
        note: '释义覆盖率是古籍事实；语义锚点=释义∪部首义类，不等于释义。',
      }, pretty);
    }

    if (p.startsWith('/char/')) {
      const raw = p.slice('/char/'.length);
      const chars = [...raw];
      if (chars.length !== 1) {
        return sendJson(res, 400, { error: '一次查一个字' }, pretty);
      }
      const ch = chars[0];
      return cached(req, res, `char:${ch}:${pretty ? 1 : 0}`, () => {
        const d = describeChar(ch);
        if (!d.ok) {
          return { status: 404, body: jsonString(withSchema({ error: d.error }), pretty), type: JSON_TYPE, cacheable: false };
        }
        return {
          status: 200,
          type: JSON_TYPE,
          // 这一层是缓存路径（不走 sendJson），schemaVersion 必须显式写上
          body: jsonString({
            schemaVersion: SCHEMA_VERSION,
            char: d.char, cp: d.cp, scope: d.scope,
            form: { radical: d.radicalZh, strokes: d.strokes, pinyin: d.pinyin, liushu_v6: d.liushu },
            meaning: d.hasMeaning ? d.meaningZh : null,
            meaningSource: d.meaningSource,
            gap: !d.hasMeaning,
            gapNote: d.notAvailable,
            grounding: d.grounding,
            primitives: d.primitives,
            semanticClass: d.semanticClass,
            ids: d.ids,
            composition: d.composition,
            liushuClass: d.liushuClass,
            phoneticCandidate: d.phoneticCandidate,
            refs: { kangxi: d.kangxiRef, kangxiPath: d.kangxiPath, hanyuDazidian: d.hanyuDazidianRef },
            reliability: {
              semanticClassAccuracy: 0.7830,
              compositionAccuracy: d.composition?.measuredAccuracy ?? null,
              liushuAccuracy: d.liushuClass?.measuredAccuracy ?? null,
              note: '义类/构形/六书都不是释义，各有实测准确率，不可当结论。',
            },
          }, pretty),
        };
      });
    }

    if (p === '/find') {
      const filters = {};
      // Query 参数名 → findChars 的筛选键。liushuSource 与 CLI 的 --liushu-source 同义，
      // 索引里本来就有这一轴（六书来源层：说文直读 / 结构规则），只是之前没往 HTTP 开。
      // 同一个轴给逗号分隔的多个值是「或」（class=甲,乙），跨轴仍是「且」。
      const PARAM_MAP = {
        class: 'class', radical: 'radical', phonetic: 'phonetic',
        from: 'compositionFrom', liushu: 'liushu', liushuSource: 'liushuSource',
      };
      for (const [param, key] of Object.entries(PARAM_MAP)) {
        const raw = q.get(param);
        if (!raw) continue;
        const list = raw.split(',').map(s => s.trim()).filter(Boolean);
        // 单值仍回字符串（响应里的 filters 回显保持原样），多值回数组
        filters[key] = list.length > 1 ? list : (list[0] ?? raw);
      }
      const scope = q.get('scope');
      if (scope) filters.scope = scope;
      if (q.get('gap')) filters.gap = true;
      if (q.get('meaning')) filters.meaning = true;
      // 排序：默认 strides… 默认 strokes（笔画升序、同笔画按字）；其它键要额外的有序数组
      const sort = q.get('sort') || 'strokes';
      if (!SORT_KEYS.includes(sort)) {
        return sendJson(res, 400, { error: `不支持的 sort: ${sort}`, available: SORT_KEYS }, pretty);
      }
      if (sort !== 'strokes') filters.sort = sort;

      // 聚合模式：只出计数，不出行。给了 groupBy 就不必再给筛选条件——
      // 「全表按义类怎么分」本身就是最常用的那个问题。
      const groupBy = q.get('groupBy');
      if (groupBy) {
        if (!GROUP_AXES.includes(groupBy)) {
          return sendJson(res, 400, { error: `不支持的 groupBy: ${groupBy}`, available: GROUP_AXES }, pretty);
        }
        // 每组带几个例字：0 = 不带（默认）。夹紧到 SAMPLE_MAX，别让它变成变相取行。
        const sample = Math.max(0, Math.min(SAMPLE_MAX, Math.floor(Number(q.get('sample') || 0) || 0)));
        const key = 'findgroup:' + JSON.stringify({ filters, groupBy, sample, sort, pretty: pretty ? 1 : 0 });
        return cached(req, res, key, () => {
          const g = groupChars({ ...filters, sample }, groupBy);
          return {
            status: 200,
            type: JSON_TYPE,
            body: jsonString({
              schemaVersion: SCHEMA_VERSION,
              groupBy,
              total: g.total,
              sample,
              sort,
              groups: g.groups,
              filters,
            }, pretty),
          };
        });
      }

      if (!Object.keys(filters).length) {
        return sendJson(res, 400, { error: '至少给一个筛选条件，或用 groupBy 取聚合', available: ['class', 'radical', 'phonetic', 'from', 'liushu', 'liushuSource', 'gap', 'meaning', 'scope', 'groupBy'] }, pretty);
      }

      const format = q.get('format') || 'json';
      if (!EXPORT_FORMATS.includes(format) || format === 'table') {
        return sendJson(res, 400, { error: `不支持的 format: ${format}`, available: ['json', 'tsv', 'csv', 'jsonl'] }, pretty);
      }

      // 行投影：fields=char,pinyin 只返回要的键，省带宽（limit=500 的全字段响应 113KB）。
      // 只允许与 format=json 一起用——导出列由共享列定义 FIND_COLUMNS 定死，
      // 投影会把表头和数据列搞成两回事，而导出的列契约不能被一个可选参数打乱。
      let fields = null;
      const fieldsRaw = q.get('fields');
      if (fieldsRaw) {
        if (format !== 'json') {
          return sendJson(res, 400, {
            error: 'fields 只能与 format=json 一起用（导出格式请用 columns 裁剪列）',
            available: FIND_ROW_KEYS,
          }, pretty);
        }
        fields = [...new Set(fieldsRaw.split(',').map(s => s.trim()).filter(Boolean))];
        const unknown = fields.filter(k => !FIND_ROW_KEYS.includes(k));
        if (!fields.length || unknown.length) {
          return sendJson(res, 400, {
            error: unknown.length ? `未知的字段名: ${unknown.join(', ')}` : 'fields 不能为空',
            available: FIND_ROW_KEYS,
          }, pretty);
        }
      }

      // 导出列裁剪：columns=char,meaning 只导出这些列。与 fields 是两套键——
      // 导出列（FIND_COLUMNS）可能取嵌套值（class ← semanticClass.class），
      // 行键（FIND_ROW_KEYS）是 JSON 里的顶层字段名。混用会拼错路径。
      let columns = null;
      const columnsRaw = q.get('columns');
      if (columnsRaw) {
        if (format === 'json') {
          return sendJson(res, 400, {
            error: 'columns 只能与导出格式一起用（json 请用 fields 投影行键）',
            available: FIND_COLUMNS.map(c => c.key),
          }, pretty);
        }
        columns = [...new Set(columnsRaw.split(',').map(s => s.trim()).filter(Boolean))];
        const unknown = columns.filter(k => !FIND_COLUMNS.some(c => c.key === k));
        if (!columns.length || unknown.length) {
          return sendJson(res, 400, {
            error: unknown.length ? `未知的列名: ${unknown.join(', ')}` : 'columns 不能为空',
            available: FIND_COLUMNS.map(c => c.key),
          }, pretty);
        }
      }

      // 导出格式：没显式给 limit 就导出全部命中（默认 50 条会静默截断文件）。
      const limitGiven = q.has('limit');
      const limit = format === 'json'
        ? Math.min(MAX_LIMIT, Math.max(0, Number(q.get('limit') || DEFAULT_LIMIT)))
        : (limitGiven ? Math.min(MAX_LIMIT, Math.max(0, Number(q.get('limit') || DEFAULT_LIMIT))) : null);
      // offset 是行号游标，after 是排序键游标：两者互斥，混用会让「翻到第几页」失去意义
      const after = q.get('after') || null;
      if (after && q.has('offset')) {
        return sendJson(res, 400, { error: 'after 与 offset 互斥（offset 是行号游标，after 是排序键游标）', available: ['after'] }, pretty);
      }
      if (after && !parseCursor(sort, after)) {
        return sendJson(res, 400, { error: `无法解析游标（sort=${sort}）`, available: SORT_KEYS }, pretty);
      }
      const offset = after ? 0 : Math.max(0, Number(q.get('offset') || 0));

      // 规范化后的 key：limit 夹紧后同样的查询共享缓存，不受参数写法影响。
      const key = 'find:' + JSON.stringify({ filters, limit, offset, after, fields, columns, format, sort, pretty: pretty ? 1 : 0 });

      return cached(req, res, key, () => {
        const r = findChars({ ...filters, limit, offset, after, sort });
        let rows = r.chars.map(slimFindChar);
        if (fields) rows = projectRows(rows, fields);

        if (format !== 'json') {
          const body = serializeRows(rows, format, { columns });
          return {
            status: 200,
            type: FORMAT_MIME[format],
            body,
            headers: {
              'content-disposition': `attachment; filename="diwen-find.${format}"`,
              // CSV/TSV 的体里没有地方放游标，走响应头——否则翻导出页要先发一次 json
              ...(r.nextCursor ? { 'x-next-cursor': r.nextCursor } : {}),
            },
          };
        }

        return {
          status: 200,
          type: JSON_TYPE,
          body: jsonString({
            schemaVersion: SCHEMA_VERSION,
            total: r.total,
            offset: r.offset,
            limit: r.limit,
            sort,
            ...(fields ? { fields } : {}),
            returned: r.returned,
            hasMore: r.hasMore,
            nextOffset: r.nextOffset,
            nextCursor: r.nextCursor,
            filters,
            chars: rows,
          }, pretty),
        };
      });
    }

    return sendJson(res, 404, { error: 'not found', see: '/' }, pretty);
  });
}

// 导出缓存用于压测/测试观察，不参与业务逻辑
export function cacheStats() { return cache.stats(); }
export function resetCache() {
  cache.map.clear();
  cache.bytes = 0;
  cache.hits = 0;
  cache.misses = 0;
  cache.evictions = 0;
}

export function startServer({ port = 7788, host = '127.0.0.1' } = {}) {
  const srv = createServer();
  // round269 S4 加固（OWASP 对齐）：慢速攻击面收敛——头超时 10s / 请求总超时 30s / keep-alive 5s。
  srv.headersTimeout = 10000;
  srv.requestTimeout = 30000;
  srv.keepAliveTimeout = 5000;
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, host, () => {
      const actual = srv.address();
      const p = typeof actual === 'object' && actual ? actual.port : port;
      resolve({ server: srv, port: p, url: `http://${host}:${p}/` });
    });
  });
}
