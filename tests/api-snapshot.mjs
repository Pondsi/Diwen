// api-snapshot.mjs —— 响应形状快照（防字段静默漂移）
//
// 为什么需要它：/char 的字段这几个月加了好几轮，每次都是「在 jsonString 里多写一个键」。
// 只要有一条外部代码依赖过某个字段名，改名/改类型就是破坏性变更——但仓库里没有任何
// 东西会因此变红。这里把「形状」冻结下来：字段名、嵌套结构、每个叶子节点的类型。
//
// 只冻结形状，不冻结取值：释义原文、覆盖率、缓存计数每天都在变，把它们写进快照
// 只会得到一堆无意义的 diff。取值正确性由 char-server / serve-perf / find-index 那些
// 语义断言把关。
//
// 用法：
//   node tests/api-snapshot.mjs          比对（回归）
//   node tests/api-snapshot.mjs --write  重新生成快照（改字段后跑，然后 review git diff）
//
// 改了响应形状却没更新快照 → 本测试变红；这时要先问「这是破坏性变更吗」：
// 是 → 递增 src/api-spec.mjs 的 SCHEMA_VERSION 主版本号；否 → 递增修订号。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/server.mjs';
import { SCHEMA_VERSION, ENDPOINTS } from '../src/api-spec.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SNAP_DIR = path.join(HERE, 'snapshots', 'api');
const WRITE = process.argv.includes('--write');

let passed = 0;
const ok = () => { passed += 1; };

// ── 形状归一化：把响应体压成「只有结构、没有取值」的骨架 ─────
const PRIMITIVES = new Set(['string', 'number', 'boolean', 'null']);

function shapeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return { array: merge(v.map(shapeOf)) };
  if (typeof v === 'object') {
    const fields = {};
    for (const k of Object.keys(v).sort()) fields[k] = shapeOf(v[k]);
    return { object: fields };
  }
  return typeof v;
}

// 同一数组内元素形状不一致时合并。三种情况：
//   全是字符串 → 类型联合（'null|string'）
//   全是对象   → 键的并集，缺的键标成 absent
//   字符串+对象/数组混着 → 合并对象/数组，并把字符串类型记在 alt 里
//     （这种情况以前直接塌成 'mixed'，walker 就不再下钻，对象的子字段全丢——
//       字段表少了 composition.confidence 这类子字段就是这么来的）
//   其余（对象+数组等）→ mixed，那才是真的形状不固定
function merge(shapes) {
  if (!shapes.length) return 'empty';
  const uniq = [];
  for (const s of shapes) if (!uniq.some(u => JSON.stringify(u) === JSON.stringify(s))) uniq.push(s);
  if (uniq.length === 1) return uniq[0];
  const strs = uniq.filter(s => typeof s === 'string');
  const objs = uniq.filter(s => typeof s === 'object' && s.object);
  const arrs = uniq.filter(s => typeof s === 'object' && s.array !== undefined);

  if (strs.length === uniq.length) return [...new Set(strs)].sort().join('|');

  // 字符串 + 对象/数组：保住对象结构（子字段要能被看到），字符串类型另记
  const alt = strs.length ? [...new Set(strs)].sort() : null;
  if (objs.length + strs.length === uniq.length && objs.length) {
    const keys = new Set();
    for (const o of objs) for (const k of Object.keys(o.object)) keys.add(k);
    const fields = {};
    for (const k of [...keys].sort()) {
      const sub = objs.map(o => o.object[k]).filter(s => s !== undefined);
      fields[k] = sub.length === objs.length ? merge(sub) : merge([...sub, 'absent']);
    }
    return alt ? { object: fields, alt } : { object: fields };
  }
  if (arrs.length + strs.length === uniq.length && arrs.length) {
    const merged = merge(arrs.map(a => a.array));
    return alt ? { array: merged, alt } : { array: merged };
  }
  if (objs.length === uniq.length) {
    const keys = new Set();
    for (const o of objs) for (const k of Object.keys(o.object)) keys.add(k);
    const fields = {};
    for (const k of [...keys].sort()) {
      const sub = objs.map(o => o.object[k]).filter(s => s !== undefined);
      fields[k] = sub.length === objs.length ? merge(sub) : merge([...sub, 'absent']);
    }
    return { object: fields };
  }
  return 'mixed';
}

// 快照里不许出现有实质内容的取值（只能有键名和类型词）。
// 联合类型（"null|string"）、数组元素形状不一（"mixed"）、可选字段（"absent"）都是合法形状词。
const SHAPE_WORDS = new Set([...PRIMITIVES, 'absent', 'empty', 'mixed']);

function assertShapeOnly(node, where = '$') {
  if (typeof node === 'string') {
    for (const part of node.split('|')) {
      assert.ok(SHAPE_WORDS.has(part), `快照 ${where} 出现了非形状词 "${part}"（快照只该冻结形状，不该存取值）`);
    }
    return;
  }
  if (Array.isArray(node)) { node.forEach((n, i) => assertShapeOnly(n, `${where}[${i}]`)); return; }
  if (node && typeof node === 'object') {
    if (node.array !== undefined) return assertShapeOnly(node.array, `${where}.array`);
    if (node.object !== undefined) {
      for (const [k, v] of Object.entries(node.object)) assertShapeOnly(v, `${where}.${k}`);
      return;
    }
    assert.fail(`快照 ${where} 出现未知节点 ${JSON.stringify(node).slice(0, 80)}`);
  }
}

// ── 被冻结的端点清单 ─────────────────────────────────────────
// 覆盖四类：正常档 / 义阙档 / 检索 / 错误；错误响应也必须带 schemaVersion。
const CASES = [
  { id: 'health', path: '/health' },
  // 索引是懒建的：先打一次 /find 再取 /health，才能冻结 findIndex 建好之后的样子
  // （buildMs / records 只在建好后出现，只拍「未建」那一面等于漏了半个字段表）
  { id: 'health-index-built', path: '/health', before: '/find?radical=' + encodeURIComponent('水') + '&limit=1' },
  { id: 'schema', path: '/schema' },
  // round273 P2：Merkle 收据（根 + 单概念包含证明）。收据形状必须冻结——它是离线自证的接口。
  { id: 'merkle', path: '/merkle' },
  { id: 'receipt', path: '/receipt/1662' },
  { id: 'stats', path: '/stats' },
  { id: 'char-normal', path: '/char/' + encodeURIComponent('水') },
  // 「个」字段最全：composition / phoneticCandidate / liushuFinal / semanticClass 都非空。
  // 只采「水」这类字会让 composition.confidence、phoneticCandidate.method 这些子字段
  // 永远不进快照——字段表就少一大块，枚举也没法标。
  { id: 'char-full', path: '/char/' + encodeURIComponent('个') },
  { id: 'char-gap', path: '/char/' + encodeURIComponent('𠀓') },
  { id: 'find-json', path: '/find?radical=' + encodeURIComponent('水') + '&limit=2' },
  // 同上：含 composition / phoneticCandidate 非空行的 find 响应，好冻结行级子字段
  { id: 'find-row-full', path: '/find?radical=' + encodeURIComponent('丨') + '&limit=6' },
  { id: 'find-gap-ext', path: '/find?class=' + encodeURIComponent('自然·水火') + '&gap=1&scope=ext&limit=2' },
  { id: 'find-liushu-source', path: '/find?liushuSource=shuowen-marker&limit=2' },
  { id: 'find-multi-value', path: '/find?class=' + encodeURIComponent('自然·水火,植物') + '&limit=2' },
  { id: 'find-sorted', path: '/find?radical=' + encodeURIComponent('水') + '&limit=2&sort=cp' },
  { id: 'find-projected', path: '/find?radical=' + encodeURIComponent('水') + '&limit=2&fields=char,pinyin,meaning' },
  { id: 'find-cursor', path: '/find?radical=' + encodeURIComponent('水') + '&limit=2' },
  { id: 'err-bad-fields', path: '/find?radical=' + encodeURIComponent('水') + '&fields=nope' },
  { id: 'err-bad-sort', path: '/find?sort=nope' },
  { id: 'find-group-by', path: '/find?radical=' + encodeURIComponent('水') + '&groupBy=liushu' },
  { id: 'find-group-sample', path: '/find?radical=' + encodeURIComponent('水') + '&groupBy=liushu&sample=2' },
  { id: 'err-bad-group-by', path: '/find?groupBy=nope' },
  { id: 'find-csv', path: '/find?radical=' + encodeURIComponent('水') + '&format=csv&limit=2' },
  { id: 'err-multi-char', path: '/char/' + encodeURIComponent('两个') },
  { id: 'err-not-in-base', path: '/char/' + encodeURIComponent('A') },
  { id: 'err-no-filter', path: '/find' },
  { id: 'err-bad-format', path: '/find?radical=' + encodeURIComponent('水') + '&format=xlsx' },
  { id: 'err-404', path: '/nope' },
];

const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
const base = url.replace(/\/$/, '');

try {
  const observed = new Map();
  for (const c of CASES) {
    // before：先打一发前置请求，用于冻结「懒建索引之后」这类状态（见 CASES 里 health-index-built）
    if (c.before) await fetch(base + c.before);
    const r = await fetch(base + c.path);
    const raw = await r.text();
    const contentType = String(r.headers.get('content-type') || '');
    const isJson = contentType.includes('application/json');
    const entry = {
      id: c.id,
      path: c.path,
      status: r.status,
      contentType: contentType.split(';')[0],
      headerSchemaVersion: r.headers.get('x-schema-version'),
    };
    if (isJson) {
      const body = JSON.parse(raw);
      entry.bodySchemaVersion = body.schemaVersion;
      entry.shape = shapeOf(body);
    } else {
      // CSV 之类没有 JSON 体：只冻结「顶层键不得出现」这类结构事实无从谈起，
      // 于是改为冻结表头行（列契约是导出格式的真正接口）。
      entry.firstLine = raw.split(/\r?\n/)[0];
    }
    observed.set(c.id, entry);
  }

  fs.mkdirSync(SNAP_DIR, { recursive: true });

  if (WRITE) {
    for (const [id, entry] of observed) {
      fs.writeFileSync(path.join(SNAP_DIR, `${id}.json`), JSON.stringify(entry, null, 1) + '\n', 'utf8');
    }
    console.log(`已写入 ${observed.size} 份快照到 ${path.relative(HERE, SNAP_DIR)}`);
  } else {
    // 1) 快照文件齐全：接口契约里的每个端点路径都要有覆盖
    const files = fs.readdirSync(SNAP_DIR).filter(f => f.endsWith('.json'));
    assert.ok(files.length >= CASES.length, `快照文件缺失：只有 ${files.length} 份，应为 ${CASES.length} 份`);
    ok();

    // 2) 每个端点路径都被至少一份快照覆盖（防「新增端点忘了冻结」）
    const snapshotPaths = files.map(f => JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8')).path);
    for (const e of ENDPOINTS) {
      const covered = snapshotPaths.some(p => p === e.example || p.startsWith(e.path.split('{')[0]));
      assert.ok(covered, `端点 ${e.path} 没有任何形状快照，请在 tests/api-snapshot.mjs 的 CASES 里补一条`);
    }
    ok();

    // 3) 逐份比对：状态码、schemaVersion、形状
    for (const [id, now] of observed) {
      const file = path.join(SNAP_DIR, `${id}.json`);
      assert.ok(fs.existsSync(file), `缺少快照 ${id}.json，运行 node tests/api-snapshot.mjs --write 生成`);
      const want = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(now.status, want.status, `${id} 状态码变了：${want.status} → ${now.status}`);
      assert.equal(now.bodySchemaVersion ?? null, want.bodySchemaVersion ?? null, `${id} 响应体的 schemaVersion 变了`);
      if (want.shape) {
        assert.deepEqual(now.shape, want.shape,
          `${id} 响应形状变了。确认是无害新增后再运行 node tests/api-snapshot.mjs --write 更新快照`);
      }
      if (want.firstLine) {
        assert.equal(now.firstLine, want.firstLine, `${id} 导出表头变了（列契约变更）`);
      }
    }
    ok();

    // 4) 每个响应都必须带 schemaVersion：JSON 走响应体 + 响应头，非 JSON 走响应头
    for (const [, now] of observed) {
      assert.equal(now.headerSchemaVersion, SCHEMA_VERSION, `${now.id} 缺 x-schema-version 响应头`);
      if (now.contentType === 'application/json') {
        assert.equal(now.bodySchemaVersion, SCHEMA_VERSION, `${now.id} 响应体缺 schemaVersion`);
      }
    }
    ok();

    // 5) 错误响应同样带版本号（客户端拿 400 时也要能判断契约版本）
    for (const [, now] of observed) {
      if (now.status < 400) continue;
      assert.equal(now.bodySchemaVersion ?? null, SCHEMA_VERSION, `错误响应 ${now.id} 必须带 schemaVersion`);
    }
    ok();

    // 6) 快照文件本身只含形状，不含取值（否则会天天 diff）
    for (const f of files) {
      const snap = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
      if (snap.shape) assertShapeOnly(snap.shape, f);
    }
    ok();

    // 7) 比较器自身有效：删字段 / 改类型 / 加字段都必须被检出
    //    （如果它在任何输入下都返回「一致」，上面 3) 就是空转）
    const sample = observed.get('char-normal').shape;
    const dropField = JSON.parse(JSON.stringify(sample));
    delete dropField.object.meaning;
    assert.notDeepEqual(dropField, sample, '比较器没检出字段被删');

    const retype = JSON.parse(JSON.stringify(sample));
    retype.object.strokes = 'string';
    assert.notDeepEqual(retype, sample, '比较器没检出类型改变');

    const addField = JSON.parse(JSON.stringify(sample));
    addField.object.brandNew = 'string';
    assert.notDeepEqual(addField, sample, '比较器没检出字段新增');
    ok();

    console.log(`API 形状快照通过 ${passed} 项（${files.length} 份快照，schemaVersion=${SCHEMA_VERSION}）`);
  }
} finally {
  await new Promise(res => server.close(res));
}

if (!WRITE && passed !== 7) { console.error(`期望 7 项，实为 ${passed} 项`); process.exit(1); }
