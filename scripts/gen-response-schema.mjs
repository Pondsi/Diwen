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

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SNAP_DIR = path.join(ROOT, 'tests', 'snapshots', 'api');
const OUT = path.join(ROOT, 'src', 'response-schema.mjs');
const CHECK = process.argv.includes('--check');

// ── 1. 从快照里收集字段路径与观测类型 ────────────────────────
const observed = new Map();   // path -> Set(type)
function record(p, type) {
  if (!observed.has(p)) observed.set(p, new Set());
  observed.get(p).add(type);
}
function walk(node, prefix, depth) {
  if (depth > 2) return;
  if (node && node.object) {
    for (const [k, v] of Object.entries(node.object)) {
      const p = prefix ? `${prefix}.${k}` : k;
      const t = typeof v === 'string'
        ? v                                    // 叶子：'string' / 'number' / 'null' / 'null|string'
        : (v.array !== undefined ? 'array' : 'object');
      for (const part of String(t).split('|')) record(p, part.trim());
      walk(v, p, depth + 1);
    }
  } else if (node && node.array !== undefined) {
    walk(node.array, `${prefix}[]`, depth + 1);
  }
}

const snaps = fs.readdirSync(SNAP_DIR).filter(f => f.endsWith('.json'));
for (const f of snaps) {
  const s = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
  if (!s.shape) continue;
  walk(s.shape, '', 0);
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
// 'empty' / 'mixed' 不是类型，是「数组为空」与「数组元素形状不一致」的合并结果。
// 拿它们去比对声明类型没有意义（/schema 的 endpoints[].params 就是空数组与非空数组混在一起）。
const NOT_TYPES = new Set(['empty', 'mixed']);
for (const [p, types] of [...observed.entries()].sort()) {
  const hit = lookup(p);
  if (!hit) { missing.push(p); continue; }
  const declared = new Set(String(hit.entry.type).split('|').map(s => s.trim()));
  for (const t of types) {
    // 快照里出现过的类型必须被声明覆盖（null 也要显式声明，别偷偷允许）
    if (NOT_TYPES.has(t)) continue;
    if (!declared.has(t)) typed.push(`${p}: 实测 ${t}，声明 ${hit.entry.type}（来自 ${hit.key}）`);
  }
  observed.set(p, { types: [...types].sort(), entry: hit.entry, key: hit.key });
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

// ── 3. 组装：端点 → 参数 + 字段 ──────────────────────────────
const epSnapshots = new Map();   // endpointPath -> [snapshotId]
for (const f of snaps) {
  const s = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
  for (const e of ENDPOINTS) {
    const base = e.path.split('{')[0];
    if (s.path === e.example || (base !== '/' && s.path.startsWith(base))) {
      if (!epSnapshots.has(e.path)) epSnapshots.set(e.path, []);
      epSnapshots.get(e.path).push(s.id ?? f.replace(/\.json$/, ''));
    }
  }
}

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
  .map(([p, v]) => ({ path: p, type: v.entry.type, description: v.entry.desc }))
  .sort((a, b) => (a.path < b.path ? -1 : 1));

const doc = {
  service: SERVICE.name,
  note: '字段类型是手写声明，由 tests/api-snapshot.mjs 的形状快照反向核对；缺说明或类型不符会让生成脚本直接失败。',
  endpoints,
  fields,
};

const src = `// response-schema.mjs —— 由 scripts/gen-response-schema.mjs 生成，请勿手改。
// 重新生成：node scripts/gen-response-schema.mjs
// 字段说明的唯一来源是 src/api-spec.mjs 的 RESPONSE_FIELDS；类型由 15 份形状快照反向核对。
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
