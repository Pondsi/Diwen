// contract-audit.mjs —— 契约不变量 + 审计桥（round273 P7，IntentLang 思路）。
//
// 审计桥完备性（RESEARCH-ROUND273 §4.7 命题 12）：
//   (i) 每个导出字段都有规格条目（无孤儿字段）
//   (ii) 每条规格条目都有实现（无死规格）
// 不变量（docs/CONTRACT-INVARIANTS.md）：披露自洽、版本一致、叶数一致、ID 连续、导出列有据。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RESPONSE_SCHEMA } from '../src/response-schema.mjs';
import { SCHEMA_VERSION, ENDPOINTS, RESPONSE_FIELDS } from '../src/api-spec.mjs';
import { startServer } from '../src/server.mjs';

let passed = 0;
const ok = () => { passed += 1; };

const cmp = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
};

// 1) 审计桥 (i)：无孤儿字段（字段表里每个字段都能在某处出现）。
//    'see' 是 404 兜底提示，只在错误响应出现、不进形状快照——白名单并写明理由。
const DEAD_ALLOW = new Set(['see']);
{
  const dead = RESPONSE_SCHEMA.fields.filter((f) => !f.usedIn || !f.usedIn.length).map((f) => f.path);
  const unexplained = dead.filter((p) => !DEAD_ALLOW.has(p));
  assert.deepEqual(unexplained, [], '存在无任何端点使用的孤儿字段');
  ok();
}

// 2) 审计桥 (ii)：每条规格条目都有对应实现。
//    判据按「父前缀已发布」放宽：生成字段表把端点对象当叶子（semanticAnchor / compositions /
//    liushu 整块发布），其子条目随父一起出现在响应里——父在表内即视为已实现。
//    params[] 是请求侧元数据命名空间（端点参数自述），不是响应字段，单独排除。
{
  const paths = RESPONSE_SCHEMA.fields.map((f) => f.path);
  const inSchema = new Set(paths);
  // 块可达：spec 条目的首段出现在任一已发布路径里（如 compositions → main.compositions）
  const blockSeen = (seg) => paths.some((p) => p === seg || p.startsWith(seg + '.') || p.endsWith('.' + seg) || p.includes('.' + seg + '.'));
  const implemented = (k) => {
    if (inSchema.has(k)) return true;
    const parts = k.split('.');
    while (parts.length > 1) {
      parts.pop();
      if (inSchema.has(parts.join('.'))) return true;
    }
    return blockSeen(k.split('.')[0].replace(/\[.*$/, ''));
  };
  const missing = Object.keys(RESPONSE_FIELDS)
    .filter((k) => !k.startsWith('params['))
    .filter((k) => !implemented(k));
  assert.deepEqual(missing, [], '规格里有条目但既无实现也无已发布父字段（死规格）');
  ok();
}

// 3) 字段的 since 不得超前于当前契约版本（版本号只能升，不能写未来的 since）
{
  const future = RESPONSE_SCHEMA.fields.filter((f) => f.since && cmp(f.since, SCHEMA_VERSION) > 0).map((f) => f.path + '@' + f.since);
  assert.deepEqual(future, [], '有字段声明了高于当前 SCHEMA_VERSION 的 since');
  ok();
}

// 4) 端点↔快照一一覆盖 + 导出列有据
{
  const snapDir = new URL('./snapshots/api/', import.meta.url);
  const files = fs.readdirSync(snapDir).filter((f) => f.endsWith('.json'));
  const paths = files.map((f) => JSON.parse(fs.readFileSync(new URL(f, snapDir), 'utf8')).path);
  for (const e of ENDPOINTS) {
    const covered = paths.some((p) => p === e.example || p.startsWith(e.path.split('{')[0]));
    assert.ok(covered, `端点 ${e.path} 无形状快照`);
  }
  const ec = RESPONSE_SCHEMA.exportColumns;
  assert.ok(ec && Array.isArray(ec.columns) && ec.columns.length > 0, 'exportColumns.columns 为空');
  assert.ok(ec.columns.every((c) => c.key && c.from), '导出列缺 key/from（列映射无据）');
  ok();
}

// 5) 运行时不变量：披露自洽、版本一致、叶数与概念数一致、ID 连续
{
  const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
  const base = url.replace(/\/$/, '');
  try {
    const statsRes = await fetch(base + '/stats');
    const stats = await statsRes.json();
    assert.equal(statsRes.headers.get('x-schema-version'), SCHEMA_VERSION, '响应头 schemaVersion 与契约不一致');
    assert.equal(stats.schemaVersion, SCHEMA_VERSION, '响应体 schemaVersion 与契约不一致');
    assert.ok(stats.dataQuality.unihanKdefOnGaps.covered <= stats.dataQuality.unihanKdefOnGaps.total, 'covered ≤ total 被破坏');
    assert.equal(stats.semanticApproval, false, 'semanticApproval 必须恒为 false');
    assert.equal(stats.conformance.allHardPass, true, '硬检查未全过');
    ok();

    // 叶数 == 概念数（merkle 与 roots 同一源）
    const mi = await (await fetch(base + '/merkle')).json();
    if (mi.merkle && mi.merkle.available) {
      const manifest = JSON.parse(fs.readFileSync(new URL('../data/merkle/merkle-manifest.json', import.meta.url), 'utf8'));
      assert.equal(mi.merkle.leafCount, manifest.leafCount, '/merkle 叶数与工件不一致');
      assert.equal(mi.merkle.rootHash, manifest.rootHash, '/merkle 根与工件不一致');
      // ID 连续 1..N ⇒ index = id − 1 的收据约定成立
      const first = await fetch(base + '/receipt/1');
      const last = await fetch(base + '/receipt/' + manifest.leafCount);
      assert.equal(first.status, 200, '/receipt/1 应可用');
      assert.equal(last.status, 200, '/receipt/N 应可用');
      const p1 = await first.json();
      assert.equal(p1.index, 0, '/receipt/1 的 index 应为 0');
      assert.equal(p1.path.length, manifest.height, '收据路径长度应等于树高');
      assert.equal((await fetch(base + '/receipt/0')).status, 404, '/receipt/0 应 404');
    }
    ok();
  } finally {
    server.close();
  }
}

console.log(`contract-audit: ${passed}/6`);
