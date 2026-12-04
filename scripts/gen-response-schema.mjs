// gen-response-schema.mjs —— 生成 /schema 端点用的字段自述表
//
//   node scripts/gen-response-schema.mjs [--check]
//
// 两步：
//   1. 从 tests/snapshots/api/*.json 收集「实际出现过的字段路径 → 观测到的类型集合」
//      （快照是实测抓的，不是手写的）；
//   2. 把这些路径与 src/api-spec.mjs 的 RESPONSE_FIELDS 对照：
//        缺描述 → 直接报错并列出缺哪些（不允许出现没有说明的字段）
//        类型不符 → 直接报错（声明 string 而实测 number，就是契约写错了）
// 通过后写成 src/response-schema.mjs（普通 .mjs，不用 JSON import，
// 这样打包成 dist/serve.mjs 时 esbuild 能直接内联，不需要额外的运行期文件）。
//
// --check 只校验不写文件，供回归使用（生成物与快照/契约必须同步）。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDPOINTS, SCHEMA_VERSION, RESPONSE_FIELDS, SERVICE } from '../src/api-spec.mjs';
import { FIND_COLUMNS, FIND_ROW_KEYS } from '../src/find-view.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAP_DIR = path.join(ROOT, 'tests', 'snapshots', 'api');
const OUT = path.join(ROOT, 'src', 'response-schema.mjs');
const CHECK = process.argv.includes('--check');

const snaps = fs.readdirSync(SNAP_DIR).filter(f => f.endsWith('.json'));

// ── 0. 快照 → 端点归并（字段的 usedIn 与端点清单共用同一套匹配规则）──
// 一个快照可能盖住多个端点前缀，也可能盖不住任何端点（如任意路径的 404 体）。
const epSnapshots = new Map();   // endpointPath -> [snapshotId]
const snapEndpoints = new Map(); // snapshot 文件名 -> [endpointPath]
for (const f of snaps) {
  const s = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
  const endpoints = [];
  for (const e of ENDPOINTS) {
    const base = e.path.split('{')[0];
    if (s.path === e.example || (base !== '/' && s.path.startsWith(base))) {
      endpoints.push(e.path);
      if (!epSnapshots.has(e.path)) epSnapshots.set(e.path, []);
      epSnapshots.get(e.path).push(s.id ?? f.replace(/\.json$/, ''));
    }
  }
  snapEndpoints.set(f, endpoints);
}

// ── 1. 从快照里收集字段路径与观测类型 ────────────────────────
// 深度 3 是刻意的：/schema 的 params[] 在第二层（endpoints[].params），
// 它的 in/type/required 在第三层。只到 2 就会把整张参数表漏掉。
const SCHEMA_DEPTH = 3;
const observed = new Map();   // path -> Set(type)
const usedIn = new Map();     // path -> Set(endpointPath)
function record(p, type, endpoints) {
  if (!observed.has(p)) observed.set(p, new Set());
  observed.get(p).add(type);
  if (!usedIn.has(p)) usedIn.set(p, new Set());
  for (const ep of endpoints) usedIn.get(p).add(ep);
}
function walk(node, prefix, depth, endpoints) {
  if (depth > SCHEMA_DEPTH) return;
  if (node && node.object) {
    for (const [k, v] of Object.entries(node.object)) {
      const p = prefix ? `${prefix}.${k}` : k;
      const t = typeof v === 'string'
        ? v                                    // 叶子：'string' / 'number' / 'null' / 'null|string'
        : (v.array !== undefined ? 'array' : 'object');
      for (const part of String(t).split('|')) record(p, part.trim(), endpoints);
      // alt：「有的元素是对象、有的是 null」合并出来的可空标记（见 api-snapshot 的 merge）
      if (typeof v === 'object' && v.alt) for (const a of v.alt) record(p, a, endpoints);
      walk(v, p, depth + 1, endpoints);
    }
  } else if (node && node.array !== undefined) {
    walk(node.array, `${prefix}[]`, depth + 1, endpoints);
  }
}

for (const f of snaps) {
  const s = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
  if (!s.shape) continue;
  walk(s.shape, '', 0, snapEndpoints.get(f) ?? []);
}

// ── 2. 与契约里的字段说明对照 ────────────────────────────────
// 查找顺序：精确路径 → 去掉 main./extension. 前缀 → 末两段（命名空间.字段）→ 只按字段名。
// 命名空间取自真实数据层级（cache / compositions / liushu / semanticAnchor / chars[] …），
// 不是随手造的别名：所以 /stats 的 main.compositions.coverage 与 extension 的那一份
// 共用同一条说明，而顶层的 total 与 main.total 仍能各自单独覆盖。
const SCOPE_PREFIX = /^(main|extension)\./;
function lookup(p) {
  if (RESPONSE_FIELDS[p]) return { key: p, entry: RESPONSE_FIELDS[p] };
  const stripped = p.replace(SCOPE_PREFIX, '');
  if (stripped !== p && RESPONSE_FIELDS[stripped]) return { key: stripped, entry: RESPONSE_FIELDS[stripped] };
  const parts = stripped.split('.');
  if (parts.length > 1) {
    const qualified = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    if (RESPONSE_FIELDS[qualified]) return { key: qualified, entry: RESPONSE_FIELDS[qualified] };
  }
  const leaf = parts[parts.length - 1].replace(/\[\]$/, '');
  if (RESPONSE_FIELDS[leaf]) return { key: leaf, entry: RESPONSE_FIELDS[leaf] };
  return null;
}

const missing = [];
const typed = [];
const nullUndeclared = [];
const absentUndeclared = [];
// 'empty' / 'mixed' 不是类型，是「数组为空」与「数组元素形状不一致」的合并结果。
// 拿它们去比对声明类型没有意义（/schema 的 endpoints[].params 就是空数组与非空数组混在一起）。
// 'absent' 也不是类型：它表示同一数组里有的元素有这个键、有的没有——那正是 mayBeAbsent 要声明的。
const NOT_TYPES = new Set(['empty', 'mixed']);
for (const [p, types] of [...observed.entries()].sort()) {
  const hit = lookup(p);
  if (!hit) { missing.push(p); continue; }
  const entry = hit.entry;
  const declared = new Set(String(entry.type).split('|').map(s => s.trim()));
  for (const t of types) {
    if (NOT_TYPES.has(t)) continue;
    // null 不再是类型的一部分，而是一个独立的声明位：出现在响应里就必须 nullable: true
    if (t === 'null') {
      if (!entry.nullable) nullUndeclared.push(`${p}（声明 type=${entry.type} 但没有 nullable: true）`);
      continue;
    }
    // 「这个键可能整个不出现」同理，必须 mayBeAbsent: true
    if (t === 'absent') {
      if (!entry.mayBeAbsent) absentUndeclared.push(`${p}（数组元素里有的带这个键、有的不带，但没有 mayBeAbsent: true）`);
      continue;
    }
    // 「单值是字符串、多值是数组」这类两种形态，用 mayBeArray 声明，而不是把 array 写进 type
    if (t === 'array' && entry.mayBeArray && declared.has('string')) continue;
    if (!declared.has(t)) typed.push(`${p}: 实测 ${t}，声明 ${entry.type}（来自 ${hit.key}）`);
  }
  // 注意这里只做单向检查：观测到 null ⇒ 必须声明 nullable。
  // 不做反过来的「声明了 nullable 却没观测到 null」——那在原理上是错的：
  // chars[].radical 对很多字确实是 null，只是当前快照里的字恰好都有部首。
  // 缺失观测不能证伪「可能为 null」，而多声明可空只会让客户端更保守，不会误导。
  observed.set(p, { types: [...types].sort(), entry, key: hit.key });
}

if (missing.length) {
  console.error(`有 ${missing.length} 个字段缺说明（在 src/api-spec.mjs 的 RESPONSE_FIELDS 里补上）：`);
  for (const p of missing) console.error('  ' + p);
  process.exit(1);
}
if (typed.length) {
  console.error(`有 ${typed.length} 处类型声明与实际响应不符：`);
  for (const t of typed) console.error('  ' + t);
  process.exit(1);
}
if (nullUndeclared.length) {
  console.error(`有 ${nullUndeclared.length} 个字段实际可能为 null，但没声明 nullable: true：`);
  for (const t of nullUndeclared) console.error('  ' + t);
  process.exit(1);
}
if (absentUndeclared.length) {
  console.error(`有 ${absentUndeclared.length} 个字段实际可能整个缺失，但没声明 mayBeAbsent: true：`);
  for (const t of absentUndeclared) console.error('  ' + t);
  process.exit(1);
}

// ── 3. 组装：端点 → 参数 + 字段 ──────────────────────────────
const endpoints = ENDPOINTS.map((e) => ({
  method: e.method,
  path: e.path,
  summary: e.summary,
  params: e.params.map(p => ({
    name: p.name,
    in: p.in,
    type: p.type,
    required: Boolean(p.required),
    description: p.description ?? '',
    ...(p.enum ? { enum: p.enum } : {}),
  })),
  snapshots: epSnapshots.get(e.path) ?? [],
}));

// 字段表按端点归并：同一路径在不同端点出现就都列上（/find 的行与 /char 的顶层同名但含义不同，
// 所以字段表带着「来自哪些快照」的来源，读的人知道该按哪个上下文理解）
const fields = [...observed.entries()]
  .filter(([, v]) => v && typeof v === 'object')
  .map(([p, v]) => ({
    path: p,
    type: v.entry.type,
    // 该字段首次出现在哪个 schemaVersion。默认 1.0.0 = 初版契约即有（含未单列的历史字段）；
    // 后加的字段在 src/api-spec.mjs 里标 since。客户端可据此判断最低兼容版本。
    since: v.entry.since || '1.0.0',
    // null 不再混在 type 里，客户端不用去 split('|') 才知道能不能为 null
    ...(v.entry.nullable ? { nullable: true } : {}),
    // 该键在某些响应里可能整个不出现（与「出现但为 null」是两件事）
    ...(v.entry.mayBeAbsent ? { mayBeAbsent: true } : {}),
    // 单值是字符串、多值（同轴「或」）时是数组
    ...(v.entry.mayBeArray ? { mayBeArray: true } : {}),
    ...(v.entry.enum ? { enum: v.entry.enum } : {}),
    // 实测快照观测到该字段的端点（下界：没被快照盖住的端点也可能有）。
    // 空数组 = 只出现在无法归属端点的响应里（如任意未知路径的 404 体）。
    usedIn: [...(usedIn.get(p) ?? [])].sort(),
    description: v.entry.desc,
  }))
  .sort((a, b) => (a.path < b.path ? -1 : 1));

// 「行键 → 导出列」换算表。from 是 src/find-view.mjs 的 FIND_COLUMNS 里写的取值路径
// （单一事实来源）；这里只做反向归并，不重新定义映射。行键没有导出列时给空数组（如 gap）。
const exportColumns = {
  note: 'fields= 参数用 JSON 行键，columns= 参数用导出列名；导出列可能取嵌套值（如 class ← semanticClass.class）。按 columns 与 rowToColumns 两张表换算。',
  columns: FIND_COLUMNS.map(c => ({ key: c.key, label: c.label, from: c.from })),
  rowToColumns: FIND_ROW_KEYS.map(rowKey => ({
    rowKey,
    columns: FIND_COLUMNS.filter(c => c.from.split('.')[0] === rowKey).map(c => c.key),
  })),
};

const doc = {
  service: SERVICE.name,
  note: '字段类型是手写声明，由 tests/api-snapshot.mjs 的形状快照反向核对；缺说明或类型不符会让生成脚本直接失败。',
  endpoints,
  fields,
  exportColumns,
};

const src = `// response-schema.mjs —— 由 scripts/gen-response-schema.mjs 生成，请勿手改。
// 重新生成：node scripts/gen-response-schema.mjs
// 字段说明的唯一来源是 src/api-spec.mjs 的 RESPONSE_FIELDS；类型由 ${snaps.length} 份形状快照反向核对。
export const RESPONSE_SCHEMA = ${JSON.stringify(doc, null, 2)};
`;

if (CHECK) {
  const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (old !== src) {
    console.error('src/response-schema.mjs 与快照/契约不同步，请运行 node scripts/gen-response-schema.mjs');
    process.exit(1);
  }
  console.log(`response-schema 同步 OK（${snaps.length} 份快照，${fields.length} 个字段，${endpoints.length} 个端点）`);
} else {
  fs.writeFileSync(OUT, src, 'utf8');
  console.log(`已生成 src/response-schema.mjs（${fields.length} 个字段，${endpoints.length} 个端点，schemaVersion=${SCHEMA_VERSION}）`);
}
