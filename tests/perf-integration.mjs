// 性能优化集成回归：LMDB 优先加载 / Merkle 完整性验证 API / WASM NB 后验。
// 全部自包含（合成数据 + 临时目录），不依赖 data/lmdb、data/merkle 产物。
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { loadRoots, openRootsDb, lmdbStatus } from '../src/data-loader.mjs';
import {
  buildMerkleTree, loadManifest, getRootHash, getProof, verifyProof, verifyEntry,
  computeLeafHash, canonicalJSON,
} from '../src/merkle.mjs';
import {
  posterior, referencePosterior, compileModel, createPosterior, wasmStatus, DEFAULT_ALPHA,
} from '../src/optimized-posterior.mjs';
import { dataDir } from '../src/data-dir.js';

let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { console.error(`  FAIL ${name}: ${e.message}`); process.exit(1); }
};

// ---------------------------------------------------------------- 1. NB 后验
console.log('[1/3] optimized-posterior');
{
  const fields = ['social', 'space', 'food2', 'speech'];
  let seed = 12345;
  const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
  const rows = [];
  for (let i = 0; i < 500; i++) {
    const field = fields[Math.floor(rnd() * fields.length)];
    const feats = [];
    const n = 1 + Math.floor(rnd() * 20);
    for (let j = 0; j < n; j++) feats.push('f' + Math.floor(rnd() * 300));
    rows.push({ id: i, field, _feats: feats });
  }
  const featsOf = (r) => r._feats;
  const build = (rows, feats) => {
    const C = new Map(), F = new Map(), V = new Set(), featLen = new Map();
    for (const r of rows) {
      C.set(r.field, (C.get(r.field) || 0) + 1);
      const fx = [...new Set(feats(r))];
      featLen.set(r.field, (featLen.get(r.field) || 0) + fx.length);
      for (const f of fx) { V.add(f); const k = r.field + '|' + f; F.set(k, (F.get(k) || 0) + 1); }
    }
    return { C, F, V, N: rows.length, labels: [...C.keys()], featLen };
  };
  const M = build(rows.slice(0, 400), featsOf);

  check('wasm 内核可用（不可用则 typed-js 亦须通过）', () => {
    const st = wasmStatus();
    assert.ok(st.available === true || st.available === false);
    assert.ok(['wasm', 'typed'].includes(compileModel(M).mode));
  });

  check('posterior 与 reference 同算（含未见/空特征）', () => {
    const cases = [...rows.slice(400),
      { id: 999, field: 'x', _feats: [] },
      { id: 1000, field: 'x', _feats: ['zzz1', 'zzz2', 'zzz3'] },
      { id: 1001, field: 'x', _feats: ['f1', 'f1', 'f1', 'zzz'] }];
    for (const r of cases) {
      const ref = referencePosterior(M, r, featsOf);
      const opt = posterior(M, r, featsOf);
      assert.deepStrictEqual(Object.keys(opt).sort(), Object.keys(ref).sort());
      let sum = 0;
      for (const k of Object.keys(ref)) {
        assert.ok(Math.abs(ref[k] - opt[k]) < 1e-9, `label ${k}: ${ref[k]} vs ${opt[k]}`);
        sum += opt[k];
      }
      assert.ok(Math.abs(sum - 1) < 1e-12, 'prob sum');
    }
  });

  check('API 兼容：签名 (M, r, feats) 与 createPosterior', () => {
    const fn = posterior(M, rows[401], featsOf);
    assert.strictEqual(typeof fn, 'object');
    const cls = createPosterior(M);
    assert.deepStrictEqual(cls(rows[401], featsOf), fn);
  });

  check('全零计数标签模型返回 {}', () => {
    const M0 = { C: new Map([['a', 0]]), F: new Map(), V: new Set(['f']), N: 1, labels: ['a'], featLen: new Map([['a', 1]]) };
    assert.deepStrictEqual(posterior(M0, rows[0], featsOf), {});
  });

  check('alpha 可调且与 reference 一致', () => {
    const ref = referencePosterior(M, rows[402], featsOf, 1.0);
    const opt = posterior(M, rows[402], featsOf, { alpha: 1.0 });
    for (const k of Object.keys(ref)) assert.ok(Math.abs(ref[k] - opt[k]) < 1e-9);
    assert.strictEqual(DEFAULT_ALPHA, 0.3);
  });
}

// ---------------------------------------------------------------- 2. Merkle
console.log('[2/3] merkle 完整性验证 API');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diwen-merkle-'));
try {
  const recs = Array.from({ length: 10 }, (_, i) => ({
    id: i + 1, lemma_zh: '词' + i, field: i % 2 ? 'social' : 'space', nested: { a: i, b: [1, 2, { c: 'x' }] },
  }));
  const manif1 = await buildMerkleTree(recs, tmp, { source: 'synthetic' });
  const manif2 = await buildMerkleTree(recs, tmp + '-b');

  check('构建产物：manifest 与根哈希确定性', () => {
    assert.strictEqual(manif1.leafCount, 10);
    assert.strictEqual(manif1.height, 4);
    assert.strictEqual(loadManifest(tmp).rootHash, getRootHash(tmp));
    assert.strictEqual(manif1.rootHash, manif2.rootHash, '两次构建根哈希一致');
    assert.ok(fs.existsSync(path.join(tmp, 'merkle-paths.bin')));
    assert.ok(fs.existsSync(path.join(tmp, 'merkle-leaves.bin')));
    assert.ok(fs.existsSync(path.join(tmp, 'merkle-levels.bin')));
  });

  check('verifyEntry 全量通过', () => {
    for (let i = 0; i < recs.length; i++) assert.ok(verifyEntry(i, recs[i], tmp), `#${i}`);
  });

  check('getProof + verifyProof（含显式 rootHash）', () => {
    for (let i = 0; i < recs.length; i++) {
      const proof = getProof(i, tmp);
      assert.strictEqual(proof.path.length, manif1.height);
      assert.ok(verifyProof(i, recs[i], proof), `#${i}`);
      assert.ok(verifyProof(i, recs[i], proof, manif1.rootHash), `#${i} explicit root`);
    }
  });

  check('篡改/换位检出', () => {
    const tampered = JSON.parse(JSON.stringify(recs[3]));
    tampered.lemma_zh += '篡';
    assert.strictEqual(verifyEntry(3, tampered, tmp), false, '内容篡改须失败');
    assert.strictEqual(verifyEntry(4, recs[3], tmp), false, '位置冒充须失败');
    assert.strictEqual(verifyProof(3, tampered, getProof(3, tmp)), false);
  });

  check('canonicalJSON 键序无关（叶哈希稳定）', () => {
    const a = { x: 1, y: { b: 2, a: 3 } };
    const b = { y: { a: 3, b: 2 }, x: 1 };
    assert.strictEqual(computeLeafHash(a).toString('hex'), computeLeafHash(b).toString('hex'));
    assert.strictEqual(canonicalJSON(a), canonicalJSON(b));
  });

  check('越界下标报错', () => {
    assert.throws(() => getProof(10, tmp), /超出范围/);
    assert.throws(() => getProof(-1, tmp), /超出范围/);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(tmp + '-b', { recursive: true, force: true });
}

// ---------------------------------------------------------------- 3. LMDB 优先加载
console.log('[3/3] data-loader（LMDB 优先，JSON 回退）');
{
  const digestOf = (arr) => {
    const h = createHash('sha256');
    for (const r of arr) h.update(canonicalJSON(r));
    return h.digest('hex');
  };
  const ROOTS = path.join(dataDir(), 'roots.json');
  const status = lmdbStatus();
  console.log(`  lmdb: ${JSON.stringify(status)}`);

  check('loadRoots() 与 JSON 全量解析逐条等价', () => {
    const viaJson = JSON.parse(fs.readFileSync(ROOTS, 'utf8'));
    const viaLoader = loadRoots();
    assert.strictEqual(viaLoader.length, viaJson.length);
    assert.strictEqual(digestOf(viaLoader), digestOf(viaJson), '整表内容一致');
    assert.strictEqual(viaLoader[0].id, viaJson[0].id);
    assert.strictEqual(viaLoader[viaLoader.length - 1].id, viaJson[viaJson.length - 1].id);
  });

  check('非规范路径走 JSON（行为不变）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diwen-loader-'));
    try {
      const p = path.join(dir, 'roots.json');
      fs.writeFileSync(p, JSON.stringify([{ id: 1, field: 'x' }, { id: 2, field: 'y' }]));
      assert.deepStrictEqual(loadRoots(p), [{ id: 1, field: 'x' }, { id: 2, field: 'y' }]);
      assert.throws(() => loadRoots(path.join(dir, 'missing.json')), /词典文件不存在/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  if (status.available) {
    check('LMDB 内容：点查/倒排与 JSON 一致', () => {
      const viaJson = JSON.parse(fs.readFileSync(ROOTS, 'utf8'));
      const db = openRootsDb();
      try {
        assert.strictEqual(db.records, viaJson.length);
        for (const i of [0, 1, 42, 7777, viaJson.length - 1]) {
          assert.strictEqual(canonicalJSON(db.getById(i + 1)), canonicalJSON(viaJson[i]), `id=${i + 1}`);
        }
        const field = viaJson[0].field;
        const expect = viaJson.filter((r) => r.field === field).map((r) => r.id);
        assert.deepStrictEqual(db.getIdsByField(field), expect);
      } finally {
        db.close();
      }
    });
  } else {
    console.log('  skip LMDB 内容校验（lmdb 不可用时回退 JSON 即为正确行为）');
  }
}

console.log(`\nperf-integration: ${passed} 项全部通过 (wasm=${wasmStatus().available})`);
