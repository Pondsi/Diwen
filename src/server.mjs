// server.mjs —— 迪文字义服务（零依赖 HTTP）
//
// 把 L0 字义层的四张档（释义 / 义类 / 构形 / 六书）暴露为 HTTP 接口，
// 供外部按字查询与按轴检索。默认只绑 127.0.0.1，不对外网暴露。
//
// 端点：
//   GET /health                     健康检查 + 数据版本
//   GET /stats                      覆盖率与统计口径
//   GET /char/<汉字>                 单字档案（含义阙照实标、页码引用、可靠性标注）
//   GET /find?class=&radical=&phonetic=&from=&liushu=&gap=1&meaning=1&scope=&limit=
//   GET /                      接口说明

import http from 'node:http';
import { describeChar, findChars, langInfo } from '../src/grounding.mjs';

const MAX_LIMIT = 500;
const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

function json(res, code, body) {
  const s = JSON.stringify(body, null, 2);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(s),
    'cache-control': 'no-store',
  });
  res.end(s);
}

const HELP = `迪文字义服务（L0 字义层）
GET /health
GET /stats
GET /char/<汉字>
GET /find?class=<义类>&radical=<部首>&phonetic=<声旁字>&from=<形旁>&liushu=<形声|会意|象形>&gap=1&meaning=1&scope=<main|ext|all>&limit=<1-500>&offset=<N>
`;

function slim(rec) {
  const gap = GAP_SOURCES.has(rec.source);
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

export function createServer() {
  return http.createServer((req, res) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); }
    catch { return json(res, 400, { error: 'bad url' }); }

    if (req.method !== 'GET') return json(res, 405, { error: 'method not allowed' });

    const p = decodeURIComponent(url.pathname);

    if (p === '/' || p === '') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end(HELP);
    }

    if (p === '/health') {
      const li = langInfo('zh');
      return json(res, 200, {
        ok: true,
        service: 'diwen-char-service',
        l0Chars: li.l0Chars,
        charMeanings: li.charMeanings,
        semanticApproval: false,
      });
    }

    if (p === '/stats') {
      const li = langInfo('zh');
      const m = li.meaningStats, e = li.extMeaningStats;
      return json(res, 200, {
        semanticApproval: false,
        main: m && { scope: m.scope, total: m.total, coverageByMeaning: m.coverageByMeaning, semanticAnchor: m.semanticClass, compositions: m.compositions, liushu: m.liushuResolution },
        extension: e && { scope: e.scope, total: e.total, coverageByMeaning: e.coverageByMeaning, semanticAnchor: e.semanticClass, compositions: e.compositions, liushu: e.liushuResolution },
        note: '释义覆盖率是古籍事实；语义锚点=释义∪部首义类，不等于释义。',
      });
    }

    if (p.startsWith('/char/')) {
      const q = p.slice('/char/'.length);
      const chars = [...q];
      if (chars.length !== 1) return json(res, 400, { error: '一次查一个字' });
      const d = describeChar(chars[0]);
      if (!d.ok) return json(res, 404, { error: d.error });
      return json(res, 200, {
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
      });
    }

    if (p === '/find') {
      const q = url.searchParams;
      const filters = {};
      for (const k of ['class', 'radical', 'phonetic', 'from', 'liushu']) {
        const v = q.get(k);
        if (v) filters[k === 'from' ? 'compositionFrom' : k] = v;
      }
      const scope = q.get('scope');
      if (scope) filters.scope = scope;
      if (q.get('gap')) filters.gap = true;
      if (q.get('meaning')) filters.meaning = true;
      const limit = Math.min(MAX_LIMIT, Math.max(0, Number(q.get('limit') || 50)));
      const offset = Math.max(0, Number(q.get('offset') || 0));
      if (!Object.keys(filters).length) {
        return json(res, 400, { error: '至少给一个筛选条件', available: ['class', 'radical', 'phonetic', 'from', 'liushu', 'gap', 'meaning', 'scope'] });
      }
      const r = findChars({ ...filters, limit, offset });
      return json(res, 200, {
        total: r.total,
        offset: r.offset,
        limit: r.limit,
        returned: r.returned,
        hasMore: r.hasMore,
        nextOffset: r.nextOffset,
        filters,
        chars: r.chars.map(slim),
      });
    }

    return json(res, 404, { error: 'not found', see: '/' });
  });
}

export function startServer({ port = 7788, host = '127.0.0.1' } = {}) {
  const srv = createServer();
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, host, () => {
      const actual = srv.address();
      const p = typeof actual === 'object' && actual ? actual.port : port;
      resolve({ server: srv, port: p, url: `http://${host}:${p}/` });
    });
  });
}
