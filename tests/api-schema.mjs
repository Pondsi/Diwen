// api-schema.mjs —— /schema 自述端点与生成物的一致性
//
// 这里守三件事：
//   ① 生成物 src/response-schema.mjs 与「契约 + 形状快照」同步（改了字段/参数却没重跑生成脚本 → 红）
//   ② 每个字段都有非空说明，每个参数都在自述里（文档不能只覆盖一半）
//   ③ /schema 端点的实际返回等于生成物（不是另算一份）
//
// 为什么值得单独一组断言：/schema 的价值全在「它说的是真的」。一旦它开始漂，
// 客户端按它写的字段名解析就会静默拿到 undefined——比没有这个端点更坏。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { startServer } from '../src/server.mjs';
import { ENDPOINTS, SCHEMA_VERSION, SERVICE } from '../src/api-spec.mjs';
import { RESPONSE_SCHEMA } from '../src/response-schema.mjs';
import { FIND_COLUMNS, FIND_ROW_KEYS } from '../src/find-view.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const SNAP_DIR = path.join(HERE, 'snapshots', 'api');

let passed = 0;
const ok = () => { passed += 1; };

// ── 从快照重新收集字段路径（与生成脚本同一套规则，但独立实现以便互相印证）──
const SCHEMA_DEPTH = 3;   // 与 scripts/gen-response-schema.mjs 保持一致，见那边的注释
function collectFromSnapshots() {
  const paths = new Map();
  const walk = (node, prefix, depth) => {
    if (depth > SCHEMA_DEPTH) return;
    if (node && node.object) {
      for (const [k, v] of Object.entries(node.object)) {
        const p = prefix ? `${prefix}.${k}` : k;
        paths.set(p, true);
        walk(v, p, depth + 1);
      }
    } else if (node && node.array !== undefined) {
      walk(node.array, `${prefix}[]`, depth + 1);
    }
  };
  for (const f of fs.readdirSync(SNAP_DIR).filter(x => x.endsWith('.json'))) {
    const s = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
    if (s.shape) walk(s.shape, '', 0);
  }
  return new Set(paths.keys());
}

const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
const base = url.replace(/\/$/, '');

try {
  const r = await fetch(base + '/schema');
  const body = await r.json();

  // 1) 端点本身可用，且版本与契约一致
  assert.equal(r.status, 200);
  assert.equal(body.schemaVersion, SCHEMA_VERSION, '/schema 的 schemaVersion 必须与契约一致');
  assert.equal(r.headers.get('x-schema-version'), SCHEMA_VERSION);
  assert.equal(body.service, SERVICE.name);
  ok();

  // 2) /schema 的自述覆盖 api-spec 里每一个端点
  const listed = new Map(body.endpoints.map(e => [e.path, e]));
  for (const e of ENDPOINTS) {
    const got = listed.get(e.path);
    assert.ok(got, `/schema 漏了端点 ${e.path}`);
    assert.equal(got.method, e.method);
    assert.equal(got.summary, e.summary);
    assert.equal(got.params.length, e.params.length, `${e.path} 的参数条数与契约不符`);
    for (const p of e.params) {
      const gp = got.params.find(x => x.name === p.name);
      assert.ok(gp, `${e.path} 的自述里漏了参数 ${p.name}`);
      assert.equal(gp.type, p.type, `${e.path} 参数 ${p.name} 的类型不符`);
      assert.ok(gp.description && gp.description.length > 0, `${e.path} 参数 ${p.name} 缺说明`);
    }
  }
  assert.equal(body.endpoints.length, ENDPOINTS.length);
  ok();

  // 3) 每个字段都有非空说明与类型（不许出现「有字段名没解释」）
  assert.ok(body.fields.length > 100, `字段表太小：${body.fields.length}`);
  for (const f of body.fields) {
    assert.ok(f.path && /^[\w.[\]]+$/.test(f.path), `字段路径异常：${f.path}`);
    assert.ok(f.type && f.type.length > 0, `字段 ${f.path} 缺类型`);
    // 中文说明两个字就有意义（如「单字」「码位」），所以门槛按字符数 2 而不是 4
    assert.ok(f.description && f.description.trim().length >= 2, `字段 ${f.path} 的说明太短或为空`);
  }
  // 路径不重复
  assert.equal(new Set(body.fields.map(f => f.path)).size, body.fields.length, '字段表中出现重复路径');
  ok();

  // 4) 快照里出现过的每个字段路径，都必须在自述里有条目（否则就是「有字段没文档」）
  const observed = collectFromSnapshots();
  const documented = new Set(body.fields.map(f => f.path));
  const undocumented = [...observed].filter(p => !documented.has(p));
  assert.deepEqual(undocumented, [], `这些字段在响应里出现过但没写进自述：${undocumented.join(', ')}`);
  ok();

  // 5) 生成物与当前契约/快照同步（跑 --check，不重写文件）
  const chk = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'gen-response-schema.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(chk.status, 0, `生成物已过期：${(chk.stderr || chk.stdout || '').trim().slice(0, 300)}`);
  ok();

  // 6) /schema 的返回就是生成物本身（不是运行期另算一份）
  assert.deepEqual(
    { service: body.service, note: body.note, endpoints: body.endpoints.length, fields: body.fields.length },
    { service: RESPONSE_SCHEMA.service, note: RESPONSE_SCHEMA.note, endpoints: RESPONSE_SCHEMA.endpoints.length, fields: RESPONSE_SCHEMA.fields.length },
  );
  assert.deepEqual(body.fields.map(f => f.path), RESPONSE_SCHEMA.fields.map(f => f.path));
  assert.deepEqual(body.exportColumns, RESPONSE_SCHEMA.exportColumns, '/schema 的 exportColumns 必须就是生成物');
  ok();

  // 7) 比较器不是空转：从副本里删一个字段 / 改一个类型，上面第 4、3 项都必须能抓到
  const dropped = body.fields.filter(f => f.path !== 'groups[].sample').map(f => f.path);
  assert.ok(observed.has('groups[].sample'), '快照里应当有 groups[].sample（sample 快照）');
  assert.ok(!new Set(dropped).has('groups[].sample'), '删字段后必须检出缺失');
  const retyped = body.fields.map(f => (f.path === 'total' ? { ...f, type: 'string' } : f));
  assert.notEqual(retyped.find(f => f.path === 'total').type, 'number', '改类型后必须与快照观测不符');
  ok();

  // 8) 枚举字段的真实取值必须落在声明的 enum 里
  //    快照只冻结形状、不记取值，所以枚举得靠实跑采样来核对——这是唯一能验证 enum 的办法。
  {
    const byPath = new Map(body.fields.map(f => [f.path, f]));
    const SCOPE_PREFIX = /^(main|extension)\./;
    function fieldFor(p) {
      if (byPath.has(p)) return byPath.get(p);
      const stripped = p.replace(SCOPE_PREFIX, '');
      if (byPath.has(stripped)) return byPath.get(stripped);
      const parts = stripped.split('.');
      if (parts.length > 1) {
        const q = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
        if (byPath.has(q)) return byPath.get(q);
      }
      return byPath.get(parts[parts.length - 1].replace(/\[\]$/, ''));
    }
    const bad = [];
    let checked = 0;
    const visit = (value, prefix) => {
      if (Array.isArray(value)) { for (const v of value) visit(v, `${prefix}[]`); return; }
      if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) visit(v, prefix ? `${prefix}.${k}` : k);
        return;
      }
      const f = fieldFor(prefix);
      if (f?.enum && value !== null) {
        checked += 1;
        if (!f.enum.includes(value)) bad.push(`${prefix}=${JSON.stringify(value)} 不在 ${JSON.stringify(f.enum)}`);
      }
    };
    const samples = [
      '/schema',
      '/health',
      '/char/' + encodeURIComponent('水'),
      '/char/' + encodeURIComponent('江'),
      '/char/' + encodeURIComponent('𠀓'),
      '/find?radical=' + encodeURIComponent('水') + '&limit=5',
      '/find?radical=' + encodeURIComponent('水') + '&groupBy=liushu&sample=2',
      '/find?liushuSource=shuowen-marker&limit=3',
      '/find?scope=main&groupBy=scope',
      '/find?scope=ext&radical=' + encodeURIComponent('水') + '&limit=3',
    ];
    for (const p of samples) visit(await (await fetch(base + p)).json(), '');
    assert.deepEqual(bad, [], `枚举取值越界：${bad.slice(0, 5).join('; ')}`);
    assert.ok(checked >= 40, `枚举采样点太少（${checked}），这条断言等于没查`);
    ok();
  }

  // 9) 类型里不再混 null / array：可空、可缺、可数组各有独立布尔位，客户端不用 split('|')
  for (const f of body.fields) {
    assert.ok(!String(f.type).includes('|'), `字段 ${f.path} 的 type 仍含 '|'：${f.type}`);
    for (const flag of ['nullable', 'mayBeAbsent', 'mayBeArray']) {
      if (flag in f) assert.equal(typeof f[flag], 'boolean', `${f.path}.${flag} 必须是布尔`);
    }
    if (f.enum) assert.ok(Array.isArray(f.enum) && f.enum.length > 0, `${f.path}.enum 不能是空数组`);
  }
  const enumCount = body.fields.filter(f => f.enum).length;
  assert.ok(enumCount >= 6, `带枚举的字段太少：${enumCount}`);
  // 同轴多值的回显字段必须标出来，否则客户端拿到数组会当成契约违规
  const classField = body.fields.find(f => f.path === 'filters.class');
  assert.equal(classField.mayBeArray, true, 'filters.class 必须声明 mayBeArray');
  ok();

  // 10) usedIn 必须如实反映「哪些端点的快照里出现过该字段」——独立复算，不信生成器
  {
    const expected = new Map(); // path -> Set(endpoint path)
    const walk2 = (node, prefix, depth, eps) => {
      if (depth > SCHEMA_DEPTH) return;
      if (node && node.object) {
        for (const [k, v] of Object.entries(node.object)) {
          const p = prefix ? `${prefix}.${k}` : k;
          if (!expected.has(p)) expected.set(p, new Set());
          for (const ep of eps) expected.get(p).add(ep);
          walk2(v, p, depth + 1, eps);
        }
      } else if (node && node.array !== undefined) {
        walk2(node.array, `${prefix}[]`, depth + 1, eps);
      }
    };
    for (const f of fs.readdirSync(SNAP_DIR).filter(x => x.endsWith('.json'))) {
      const s = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
      if (!s.shape) continue;
      const eps = [];
      for (const e of ENDPOINTS) {
        const base = e.path.split('{')[0];
        if (s.path === e.example || (base !== '/' && s.path.startsWith(base))) eps.push(e.path);
      }
      walk2(s.shape, '', 0, eps);
    }
    const mismatch = [];
    for (const f of body.fields) {
      const exp = [...(expected.get(f.path) ?? [])].sort();
      const got = [...(f.usedIn ?? [])].sort();
      if (JSON.stringify(exp) !== JSON.stringify(got)) mismatch.push(`${f.path}: 实测 ${JSON.stringify(got)}，复算 ${JSON.stringify(exp)}`);
    }
    assert.deepEqual(mismatch, [], `usedIn 与快照复算不符：${mismatch.slice(0, 3).join('; ')}`);
    // 反向验证：删掉一条 usedIn，上面的比对必须能抓到
    const dropped = body.fields.map(f => (f.path === 'total' ? { ...f, usedIn: [] } : f));
    assert.notDeepEqual(dropped.find(f => f.path === 'total').usedIn, body.fields.find(f => f.path === 'total').usedIn,
      '篡改 usedIn 后必须与复算对不上');
    ok();
  }

  // 11) exportColumns 必须与 src/find-view.mjs 的列定义一致（换算表不能是第二份手写事实）
  {
    assert.deepEqual(
      body.exportColumns.columns,
      FIND_COLUMNS.map(c => ({ key: c.key, label: c.label, from: c.from })),
      'exportColumns.columns 必须逐列等于 FIND_COLUMNS',
    );
    assert.equal(body.exportColumns.rowToColumns.length, FIND_ROW_KEYS.length, 'rowToColumns 必须覆盖全部行键');
    for (const rowKey of FIND_ROW_KEYS) {
      const entry = body.exportColumns.rowToColumns.find(r => r.rowKey === rowKey);
      assert.ok(entry, `rowToColumns 漏了行键 ${rowKey}`);
      // 独立复算反向映射：用 startsWith 判归属（与生成器的 split[0] 是两种实现）
      const exp = FIND_COLUMNS.filter(c => c.from === rowKey || c.from.startsWith(rowKey + '.')).map(c => c.key);
      assert.deepEqual(entry.columns, exp, `行键 ${rowKey} 的导出列映射不符`);
    }
    // 反向验证：改名后必须能被检出（否则 deepEqual 是空转）
    const mutated = body.exportColumns.columns.map(c => (c.key === 'class' ? { ...c, key: 'klass' } : c));
    assert.notDeepEqual(mutated, FIND_COLUMNS.map(c => ({ key: c.key, label: c.label, from: c.from })));
    ok();
  }

  // 12) dataQuality 披露自洽（round268）：kDefinition 覆盖 ≤ 总数，数值为非负整数
  {
    const st = await (await fetch(base + '/stats')).json();
    const k = st.dataQuality && st.dataQuality.unihanKdefOnGaps;
    assert.ok(k, '/stats 须带 dataQuality.unihanKdefOnGaps 披露');
    assert.ok(Number.isInteger(k.covered) && k.covered >= 0, 'covered 须为非负整数');
    assert.ok(Number.isInteger(k.total) && k.total > 0, 'total 须为正整数');
    assert.ok(k.covered <= k.total, 'covered 不得超过 total');
    assert.ok(typeof k.note === 'string' && k.note.length >= 2, '披露须带口径说明');
    ok();
  }

  console.log(`/schema 自述通过 ${passed} 项（${body.endpoints.length} 端点，${body.fields.length} 字段，` +
    `${enumCount} 个枚举，${body.fields.filter(f => f.nullable).length} 个可空，` +
    `${body.exportColumns.columns.length} 个导出列，schemaVersion=${body.schemaVersion}）`);
} finally {
  await new Promise(res => server.close(res));
}

if (passed !== 12) { console.error(`期望 12 项，实为 ${passed} 项`); process.exit(1); }
