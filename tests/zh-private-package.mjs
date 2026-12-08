// 私有迪文包草稿冒烟测试（tmp/pp-smoke.mjs）
// 验：computeMergedPrivate 确定性/纯函数 → 冲突裁决（id remap / 义项键覆盖 / 方案B去重 / 同名共存）
//     → 完美卸载（卸B后A还原 / 卸A后B不受损 / 任意子集重算==从头合并）→ 基础零丢失（hash 全程不变）
//     → 非法包整包拒（不写盘）/ 幂等导入 / 升级 / zip 往返 / 导出往返。
// 零网络、零模型；临时目录写 os.tmpdir，结束清理。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  computeMergedPrivate, validatePrivatePackage, importPrivatePackage, uninstallPrivatePackage,
  listPrivatePackages, readInstalledPrivate, exportPrivatePackage, writePrivatePackage, readPrivatePackage,
  baseRootsHash, canonicalJson, semanticKeyOf, resolvePrivateDir, buildIndexPrivateSafe,
  mergeCandidates, mergeEnhance, PRIVATE_ID_MIN,
  nextPrivateVersion, PKG_VERSION_RE,
} from '../src/lexicon/private-package.js';

let passed = 0; const failures = [];
const ok = (name, fn) => {
  try { fn(); passed += 1; console.log('  ok  ' + name); }
  catch (e) { failures.push({ name, err: e }); console.log('FAIL  ' + name + '\n      ' + (e && e.message)); }
};
const eq = (a, b, msg) => assert.equal(canonicalJson(a), canonicalJson(b), msg);

// ── 基础（合成小基础包：含基础义项键 面/face，用于「撞基础整包拒」）
const baseRoots = [
  { id: 1, s3a: 0, s3b: 0, field: 'existence', lemma_zh: '存在', lemma_en: 'exist', bfo_type: 'Process', place: [{ role: 'C', type: 'Occurrent' }], nsm: ['EXIST', 'SOMETHING'], pinyin: ['cún', 'zài'], definitionZh: '事物持续地占有时间或空间。' },
  { id: 958, s3a: 5, s3b: 2, field: 'body', lemma_zh: '面', lemma_en: 'face', bfo_type: 'Object', place: [{ role: 'C', type: 'Object' }], nsm: ['BODY'], pinyin: ['miàn'], definitionZh: '头的前部，脸。' },
  { id: 3317, s3a: 9, s3b: 7, field: 'core', lemma_zh: '基础丙', lemma_en: 'base_c', bfo_type: 'Quality', place: [{ role: 'C', type: 'Quality' }], nsm: ['GOOD'], pinyin: ['jī', 'chǔ', 'bǐng'], definitionZh: '基础测试概念。' },
];
const baseCandidates = { format: 'diwen-zh-sense-candidates/1', entries: [{ surface: '面', senses: [{ sense_key: 'face', concept: 958, definitionZh: '头的前部，脸。', pinyin: 'miàn' }] }] };
const baseEnhance = { 面: { contrastive: { face: '人脸，非物体外表。' }, fewshot: [], notes: '' } };
const baseCtx = { candidates: baseCandidates, enhance: baseEnhance };
const BASE_HASH = baseRootsHash(baseRoots);

const concept = (id, lemma_zh, pinyin, extra = {}) => ({
  id, field: 'smokeDomain', lemma_zh, bfo_type: 'Object',
  place: [{ role: 'C', type: 'Object' }], nsm: ['SOMETHING'], pinyin,
  definitionZh: `${lemma_zh}的释义。`, ...extra,
});
const pkg = (namespace, version, concepts, entries, enhance) => ({
  manifest: {
    format: 'diwen-private-package/1', name: namespace, namespace, version, author: 'smoke',
    baseCompatibility: { diwenVersion: '>=6.0.0', baseRootsHash: BASE_HASH, customStart: PRIVATE_ID_MIN },
    counts: { concepts: concepts.length, senses: entries.reduce((n, e) => n + e.senses.length, 0), enhance: Object.keys(enhance).length },
    dependencies: [], signature: null, semanticApproval: false,
  },
  concepts, candidates: { entries }, enhance,
});

// ── 包 A：id 699051/699052；面「共面」义项 alpha + shared
const A = pkg('smoke.alpha', '1.0.0',
  [concept(699051, '私有甲', ['sī', 'yǒu', 'jiǎ'], { lemma_en: 'smoke_alpha_a' }),
   concept(699052, '私有乙', ['sī', 'yǒu', 'yǐ'], { lemma_en: 'smoke_alpha_b', nsm: ['SOMETHING', 'GOOD'] })],
  [{ surface: '共面', senses: [
    { sense_key: 'alpha', concept: 699051, definitionZh: 'A的alpha。', pinyin: 'gòng' },
    { sense_key: 'shared', concept: 699052, definitionZh: 'A的shared。', pinyin: 'gòng' }] }],
  { 共面: { contrastive: { alpha: 'A-alpha辨析', shared: 'A-shared辨析' }, fewshot: [{ sentence: '这是A的共用面例句。', sense_key: 'shared' }], notes: 'A注' } });

// ── 包 B：id 699051 撞 A（→remap）；699060 与 A 的「私有甲」语义全同（→方案B去重）；
//         义项键 共面/shared 撞 A（→后导入覆盖）；新增 beta
const B = pkg('smoke.beta', '1.0.0',
  [concept(699051, '私有丙', ['sī', 'yǒu', 'bǐng'], { lemma_en: 'smoke_beta_c', nsm: ['SOMETHING', 'BAD'] }),
   concept(699060, '私有甲', ['sī', 'yǒu', 'jiǎ'], { lemma_en: 'smoke_beta_a_dup', definitionZh: 'B对甲的重复释义。' })],
  [{ surface: '共面', senses: [
    { sense_key: 'shared', concept: 699051, definitionZh: 'B的shared。', pinyin: 'gòng' },
    { sense_key: 'beta', concept: 699060, definitionZh: 'B的beta。', pinyin: 'gòng' }] }],
  { 共面: { contrastive: { shared: 'B-shared辨析', beta: 'B-beta辨析' }, fewshot: [{ sentence: '这是B的共用面例句。', sense_key: 'shared' }], notes: 'B注' } });

// ── 包 C：id 699051/699052 均撞（→remap）；再覆盖 shared；独占面「丁面」
const C = pkg('smoke.gamma', '1.0.0',
  [concept(699051, '私有戊', ['sī', 'yǒu', 'wù'], { lemma_en: 'smoke_gamma_e', nsm: ['SOMETHING', 'MOVE'] }),
   concept(699052, '私有丁', ['sī', 'yǒu', 'dīng'], { lemma_en: 'smoke_gamma_d', nsm: ['SOMETHING', 'BIG'] })],
  [{ surface: '共面', senses: [
    { sense_key: 'shared', concept: 699051, definitionZh: 'C的shared。', pinyin: 'gòng' },
    { sense_key: 'gamma', concept: 699052, definitionZh: 'C的gamma。', pinyin: 'gòng' }] },
   { surface: '丁面', senses: [{ sense_key: 'only', concept: 699052, definitionZh: 'C的独占面。', pinyin: 'dīng' }] }],
  { 共面: { contrastive: { shared: 'C-shared辨析', gamma: 'C-gamma辨析' }, fewshot: [], notes: 'C注' },
    丁面: { contrastive: { only: 'C-独占面辨析' }, fewshot: [], notes: '' } });

const senseOf = (view, surface, key) => (view.candidates.entries.find((e) => e.surface === surface)?.senses || []).find((s) => s.sense_key === key) || null;
const baseKeyCollisions = (view, baseCand) => {
  const keys = new Set();
  for (const e of (baseCand.entries || [])) for (const s of (e.senses || [])) keys.add(`${e.surface}\u0000${s.sense_key}`);
  let n = 0;
  for (const e of view.candidates.entries) for (const s of e.senses) if (keys.has(`${e.surface}\u0000${s.sense_key}`)) n += 1;
  return n;
};
const rootByLemma = (view, lemma) => view.roots.filter((r) => r.lemma_zh === lemma);
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'diwen-pp-smoke-'));
const dirMain = path.join(tmpRoot, 'main');
const opts = { privateDir: dirMain, baseCtx };

console.log('\n[1] computeMergedPrivate：确定性 + 纯函数 + 冲突裁决');
const snapBase = canonicalJson(baseRoots);
const snapPkgs = canonicalJson([A, B, C]);
const viewAB = computeMergedPrivate(baseRoots, [A, B], baseCtx);
const viewAB2 = computeMergedPrivate(JSON.parse(JSON.stringify(baseRoots)), JSON.parse(JSON.stringify([A, B])), JSON.parse(JSON.stringify(baseCtx)));

ok('确定性：同输入两次重算逐字节相同', () => eq(viewAB, viewAB2));
ok('确定性：输入顺序打乱后按 seq 归一仍相同', () => {
  const tagged = [{ namespace: 'smoke.beta', seq: 1, pkg: B }, { namespace: 'smoke.alpha', seq: 0, pkg: A }];
  eq(computeMergedPrivate(baseRoots, tagged, baseCtx), viewAB);
});
ok('纯函数：不 mutate baseRoots / pristine 包', () => {
  assert.equal(canonicalJson(baseRoots), snapBase);
  assert.equal(canonicalJson([A, B, C]), snapPkgs);
});
ok('纯函数：不写盘（privateDir 未被创建）', () => assert.equal(fs.existsSync(dirMain), false));
ok('基础 id/lemma/义项键零污染', () => {
  assert.ok(viewAB.roots.every((r) => r.id >= PRIVATE_ID_MIN));
  assert.equal(senseOf(viewAB, '面', 'face'), null);
  assert.ok(viewAB.roots.every((r) => r.s3a === null && r.s3b === null && r.private === true));
});
ok('私有间 id 碰撞 → 分配空闲私有 id（B.699051→699053）', () => {
  assert.equal(viewAB.idMap['smoke.beta']['699051'], 699053);
  assert.equal(viewAB.remaps.length, 1);
  assert.equal(rootByLemma(viewAB, '私有丙')[0].id, 699053);
});
ok('id 重映射引用同步（candidates.concept 跟随）', () => {
  assert.equal(senseOf(viewAB, '共面', 'shared').concept, 699053);
  assert.ok(viewAB.roots.some((r) => r.id === 699053));
});
ok('方案B 真重复去重（B.699060「私有甲」→ A.699051）', () => {
  assert.equal(viewAB.idMap['smoke.beta']['699060'], 699051);
  assert.equal(rootByLemma(viewAB, '私有甲').length, 1);
  assert.equal(viewAB.dedup.length, 1);
  assert.equal(senseOf(viewAB, '共面', 'beta').concept, 699051);
  assert.equal(viewAB.roots.length, 3);
});
ok('方案B 仅同名不同义 → 共存（不报错）', () => {
  const v = computeMergedPrivate(baseRoots, [A, pkg('smoke.co', '1.0.0',
    [concept(699070, '私有甲', ['sī', 'yǒu', 'jiǎ'], { nsm: ['SOMETHING', 'KNOW'], lemma_en: 'co_a' })],
    [{ surface: '共面', senses: [{ sense_key: 'co', concept: 699070, definitionZh: '同形多义。' }] }],
    { 共面: { contrastive: { co: '同形多义辨析' }, fewshot: [], notes: '' } })], baseCtx);
  assert.equal(rootByLemma(v, '私有甲').length, 2);
  assert.equal(v.rejected.length, 0);
  assert.equal(v.dedup.length, 0);
});
ok('私有间义项键碰撞 → 后导入覆盖先导入（shared=B）', () => {
  const s = senseOf(viewAB, '共面', 'shared');
  assert.equal(s.definitionZh, 'B的shared。');
  assert.equal(s.namespace, 'smoke.beta');
  assert.equal(viewAB.overrides.length, 1);
  assert.equal(senseOf(viewAB, '共面', 'alpha').definitionZh, 'A的alpha。');
});
ok('enhance 合并：contrastive 后覆前 + 孤儿键剪除 + 覆盖无缺口', () => {
  assert.equal(viewAB.enhance['共面'].contrastive.shared, 'B-shared辨析');
  assert.equal(viewAB.enhance['共面'].contrastive.alpha, 'A-alpha辨析');
  assert.equal(viewAB.enhance['共面'].notes, 'B注');
  assert.equal(viewAB.enhance['共面'].fewshot.length, 2);
  assert.ok(!viewAB.warnings.some((w) => w.includes('覆盖缺口')));
});

console.log('\n[2] 校验层：撞基础整包拒 / 私有间冲突只登记不拒');
ok('合法包 A/B 校验通过（冲突登记为 conflicts 而非 errors）', () => {
  const va = validatePrivatePackage(A, baseRoots, [], { baseCtx });
  assert.equal(va.valid, true, va.errors.join('; '));
  const vb = validatePrivatePackage(B, baseRoots, [A], { baseCtx });
  assert.equal(vb.valid, true, vb.errors.join('; '));
  assert.equal(vb.conflicts.idCollisions.length, 1);
  assert.equal(vb.conflicts.senseKeyOverrides.length, 1);
  assert.equal(vb.conflicts.duplicates.length, 1);
});
ok('id 越界 / 撞基础 id → 整包拒', () => {
  for (const bad of [100, 1048576, -1]) {
    const p = pkg('smoke.bad', '1.0.0', [concept(bad, '越界词', ['yuè', 'jiè', 'cí'])], [], {});
    const v = validatePrivatePackage(p, baseRoots, [], { baseCtx });
    assert.equal(v.valid, false);
    assert.equal(computeMergedPrivate(baseRoots, [A, p], baseCtx).rejected.length, 1);
  }
});
ok('lemma_zh / lemma_en 撞基础 → 整包拒', () => {
  const p1 = pkg('smoke.bad1', '1.0.0', [concept(699080, '面', ['miàn'])], [], {});
  const p2 = pkg('smoke.bad2', '1.0.0', [concept(699081, '新词', ['xīn', 'cí'], { lemma_en: 'exist' })], [], {});
  assert.equal(validatePrivatePackage(p1, baseRoots, [], { baseCtx }).valid, false);
  assert.equal(validatePrivatePackage(p2, baseRoots, [], { baseCtx }).valid, false);
});
ok('义项键撞基础（面/face）→ 整包拒，基础候选不被污染', () => {
  const p = pkg('smoke.bad3', '1.0.0', [concept(699082, '私有己', ['sī', 'yǒu', 'jǐ'])],
    [{ surface: '面', senses: [{ sense_key: 'face', concept: 699082, definitionZh: '污染基础。' }] }], {});
  const v = validatePrivatePackage(p, baseRoots, [], { baseCtx });
  assert.equal(v.valid, false);
  const merged = computeMergedPrivate(baseRoots, [A, p], baseCtx);
  assert.equal(merged.rejected.length, 1);
  assert.equal(senseOf(merged, '面', 'face'), null);
});
ok('语义护栏：lemma_zh 下划线 / 非法 bfo / 非法 role / 未知 nsm / pinyin 数字调 / 缺 definitionZh', () => {
  const bad = [
    concept(699090, '坏_词', ['huài', 'cí']),
    concept(699091, '坏词', ['huài', 'cí'], { bfo_type: 'NotABfo' }),
    concept(699092, '坏词', ['huài', 'cí'], { place: [{ role: 'Q', type: 'Object' }] }),
    concept(699093, '坏词', ['huài', 'cí'], { nsm: ['NOT_A_PRIME'] }),
    concept(699094, '坏词', ['huai4', 'ci2']),
    concept(699095, '坏词', ['huài', 'cí'], { definitionZh: '' }),
    concept(699096, '坏词', ['huài']),
  ];
  for (const c of bad) {
    const v = validatePrivatePackage(pkg('smoke.badsem', '1.0.0', [c], [], {}), baseRoots, [], { baseCtx });
    assert.equal(v.valid, false, JSON.stringify(c) + ' 应被拒');
  }
});
ok('引用完整性：未知 concept / enhance 覆盖缺口 / 孤儿面 / holdout 泄漏', () => {
  const p = pkg('smoke.ref', '1.0.0', [concept(699097, '私有庚', ['sī', 'yǒu', 'gēng'])],
    [{ surface: '庚面', senses: [{ sense_key: 'x', concept: 699999, definitionZh: '悬空。' }] }],
    { 庚面: { contrastive: {}, fewshot: [{ sentence: '她面上带着温和的笑容。', sense_key: 'x' }], notes: '' } });
  const v = validatePrivatePackage(p, baseRoots, [], { baseCtx, holdout: [{ text: '她面上带着温和的笑容。' }] });
  assert.equal(v.valid, false);
  assert.ok(v.errors.some((e) => e.includes('引用无效')));
  assert.ok(v.errors.some((e) => e.includes('未覆盖义项')));
  assert.ok(v.errors.some((e) => e.includes('holdout')));
  const orphan = pkg('smoke.orphan', '1.0.0', [concept(699098, '私有辛', ['sī', 'yǒu', 'xīn'])], [], { 空面: { contrastive: { z: 'x' }, fewshot: [], notes: '' } });
  assert.equal(validatePrivatePackage(orphan, baseRoots, [], { baseCtx }).valid, false);
});
ok('baseRootsHash 漂移 → 告警不拒（按当前基础重检碰撞）', () => {
  const p = JSON.parse(JSON.stringify(A));
  p.manifest.baseCompatibility.baseRootsHash = 'sha256:deadbeef';
  const v = validatePrivatePackage(p, baseRoots, [], { baseCtx });
  assert.equal(v.valid, true);
  assert.ok(v.warnings.some((w) => w.includes('漂移')));
});

console.log('\n[3] 磁盘生命周期：import pristine + order → list → 重算');
ok('import A / B：pristine 原样存储 + order 递增', () => {
  const ra = importPrivatePackage(A, baseRoots, null, opts);
  assert.equal(ra.rejected, 0, ra.errors.join('; '));
  assert.equal(ra.added, 2);
  const rb = importPrivatePackage(B, baseRoots, null, opts);
  assert.equal(rb.rejected, 0, rb.errors.join('; '));
  assert.equal(rb.remapped, 1);
  assert.equal(rb.deduped, 1);
  const dirA = path.join(dirMain, 'smoke.alpha');
  eq(JSON.parse(fs.readFileSync(path.join(dirA, 'concepts.json'), 'utf8')), A.concepts); // pristine 未改写
  const order = JSON.parse(fs.readFileSync(path.join(dirMain, 'order.json'), 'utf8'));
  eq(order.entries.map((e) => e.namespace), ['smoke.alpha', 'smoke.beta']);
  eq(order.entries.map((e) => e.seq), [0, 1]);
});
ok('listPrivatePackages：namespace/version/counts/序', () => {
  const list = listPrivatePackages(dirMain);
  eq(list.map((x) => x.namespace), ['smoke.alpha', 'smoke.beta']);
  eq(list.map((x) => x.version), ['1.0.0', '1.0.0']);
  eq(list[1].counts, { concepts: 2, senses: 2, enhance: 1 });
});
ok('磁盘重算 == 纯函数 merge（pristine fold）', () => {
  const disk = computeMergedPrivate(baseRoots, readInstalledPrivate(dirMain), baseCtx);
  eq(disk, viewAB);
});
ok('幂等导入：同 namespace+version → no-op，不新增 order', () => {
  const r = importPrivatePackage(B, baseRoots, null, opts);
  assert.equal(r.noop, true);
  assert.equal(r.added, 0);
  assert.equal(listPrivatePackages(dirMain).length, 2);
});
ok('非法包 import → rejected 且不写盘', () => {
  const bad = pkg('smoke.illegal', '1.0.0', [concept(5, '非法词', ['fēi', 'fǎ', 'cí'])], [], {});
  const r = importPrivatePackage(bad, baseRoots, null, opts);
  assert.equal(r.rejected, 1);
  assert.equal(r.added, 0);
  assert.equal(fs.existsSync(path.join(dirMain, 'smoke.illegal')), false);
  assert.equal(listPrivatePackages(dirMain).length, 2);
});
ok('升级：同 namespace 新版本 → 先卸旧再装新（order 末尾）', () => {
  const B2 = JSON.parse(JSON.stringify(B));
  B2.manifest.version = '1.1.0';
  B2.concepts[0].definitionZh = '私有丙的升级释义。';
  const r = importPrivatePackage(B2, baseRoots, null, opts);
  assert.equal(r.upgradedFrom, '1.0.0');
  assert.equal(r.rejected, 0);
  eq(listPrivatePackages(dirMain).map((x) => [x.namespace, x.version]), [['smoke.alpha', '1.0.0'], ['smoke.beta', '1.1.0']]);
  const v = computeMergedPrivate(baseRoots, readInstalledPrivate(dirMain), baseCtx);
  assert.equal(rootByLemma(v, '私有丙')[0].definitionZh, '私有丙的升级释义。');
  // 还原 1.0.0 供后续卸载测试
  importPrivatePackage(B, baseRoots, null, { ...opts, force: true });
  eq(listPrivatePackages(dirMain).map((x) => x.version), ['1.0.0', '1.0.0']);
});

console.log('\n[4] 完美卸载：卸B后A还原 / 卸A后B不受损 / 基础不变');
ok('卸 B → A 被覆盖的义项键自动还原（== 只装 A 的从头合并）', () => {
  const r = uninstallPrivatePackage('smoke.beta', { ...opts, baseRoots });
  assert.equal(r.baseIntact, true);
  assert.equal(r.removedConcepts, 1);   // 丙（甲因去重由 A 承载，不重复计）
  assert.equal(r.removedSenses, 1);     // beta（shared 还原给 A，不算删除）
  const after = computeMergedPrivate(baseRoots, readInstalledPrivate(dirMain), baseCtx);
  eq(after, computeMergedPrivate(baseRoots, [A], baseCtx));
  const s = senseOf(after, '共面', 'shared');
  assert.equal(s.definitionZh, 'A的shared。');
  assert.equal(s.namespace, 'smoke.alpha');
  assert.equal(s.concept, 699052);
  assert.equal(senseOf(after, '共面', 'beta'), null);
  assert.equal(rootByLemma(after, '私有丙').length, 0);
  assert.equal(after.enhance['共面'].contrastive.shared, 'A-shared辨析');
  assert.equal(after.enhance['共面'].notes, 'A注');
  assert.equal(baseRootsHash(baseRoots), BASE_HASH);
});
ok('重复卸载 → 幂等 no-op', () => {
  const r = uninstallPrivatePackage('smoke.beta', { ...opts, baseRoots });
  assert.equal(r.noop, true);
  assert.equal(r.removedConcepts, 0);
  assert.equal(r.baseIntact, true);
});
ok('重装 B 后卸 A → B 不受损（id 重新裁决回 699051，引用一致）', () => {
  importPrivatePackage(B, baseRoots, null, opts);
  const r = uninstallPrivatePackage('smoke.alpha', { ...opts, baseRoots });
  assert.equal(r.baseIntact, true);
  const after = computeMergedPrivate(baseRoots, readInstalledPrivate(dirMain), baseCtx);
  eq(after, computeMergedPrivate(baseRoots, [B], baseCtx));
  assert.equal(rootByLemma(after, '私有丙').length, 1);
  assert.equal(rootByLemma(after, '私有甲').length, 1);   // A  gone → B 的甲不再是重复，独立成概念
  assert.equal(rootByLemma(after, '私有丙')[0].id, 699051); // 重新裁决：不再需要 remap
  assert.equal(senseOf(after, '共面', 'shared').definitionZh, 'B的shared。');
  assert.equal(senseOf(after, '共面', 'beta').definitionZh, 'B的beta。');
  assert.equal(senseOf(after, '共面', 'alpha'), null);
  const ids = new Set(after.roots.map((x) => x.id));
  for (const e of after.candidates.entries) for (const s of e.senses) assert.ok(s.concept === null || ids.has(s.concept), '引用一致性');
  assert.equal(after.dangling.length, 0);
  assert.equal(after.enhance['共面'].contrastive.shared, 'B-shared辨析');
  assert.equal(baseRootsHash(baseRoots), BASE_HASH);
});
ok('卸尽 → 空私有视图；基础逐字节不变', () => {
  uninstallPrivatePackage('smoke.beta', { ...opts, baseRoots });
  const after = computeMergedPrivate(baseRoots, readInstalledPrivate(dirMain), baseCtx);
  assert.equal(after.roots.length, 0);
  assert.equal(after.candidates.entries.length, 0);
  eq(after.enhance, {});
  assert.equal(listPrivatePackages(dirMain).length, 0);
  assert.equal(baseRootsHash(baseRoots), BASE_HASH);
  assert.equal(canonicalJson(baseRoots), snapBase);
});
ok('--dry 卸载不写盘；--backup 产出可回滚快照', () => {
  importPrivatePackage(A, baseRoots, null, opts);
  importPrivatePackage(B, baseRoots, null, opts);
  const dry = uninstallPrivatePackage('smoke.beta', { ...opts, baseRoots, dry: true });
  assert.equal(dry.removedConcepts, 1);
  assert.equal(listPrivatePackages(dirMain).length, 2);
  const bk = uninstallPrivatePackage('smoke.beta', { ...opts, baseRoots, backup: true });
  assert.ok(bk.backupPath && fs.existsSync(bk.backupPath));
  const snap = JSON.parse(fs.readFileSync(bk.backupPath, 'utf8'));
  eq(snap.pkg.concepts, B.concepts);
  assert.equal(listPrivatePackages(dirMain).length, 1);
});

console.log('\n[5] 属性测试：任意卸载子集 → 视图 == 剩余 pristine 从头合并（§11.6）');
ok('三包 {A,B,C} 全 8 子集：卸任意补集后视图 == 新目录从头导入同子集', () => {
  const all = [A, B, C];
  const names = all.map((p) => p.manifest.namespace);
  for (let mask = 0; mask < 8; mask += 1) {
    const keep = all.filter((_, i) => (mask & (1 << i)) !== 0);
    const drop = names.filter((_, i) => (mask & (1 << i)) === 0);
    // 主目录：装全 3 包，再按任意序卸掉补集
    const dir = path.join(tmpRoot, 'prop-main-' + mask);
    for (const p of all) importPrivatePackage(p, baseRoots, null, { privateDir: dir, baseCtx });
    for (const ns of drop.reverse()) uninstallPrivatePackage(ns, { privateDir: dir, baseRoots, baseCtx });
    const afterDisk = computeMergedPrivate(baseRoots, readInstalledPrivate(dir), baseCtx);
    // 新目录：仿佛这些包从未导入过其余包
    const dirFresh = path.join(tmpRoot, 'prop-fresh-' + mask);
    for (const p of keep) importPrivatePackage(p, baseRoots, null, { privateDir: dirFresh, baseCtx });
    const fresh = computeMergedPrivate(baseRoots, readInstalledPrivate(dirFresh), baseCtx);
    eq(afterDisk, fresh, 'mask=' + mask + ' 卸载后视图 != 从头合并');
    eq(afterDisk, computeMergedPrivate(baseRoots, keep, baseCtx), 'mask=' + mask + ' 与纯函数 fold 不一致');
    assert.equal(baseRootsHash(baseRoots), BASE_HASH);
  }
});
ok('三包全装：C 覆盖 shared、id 双 remap、独占面 enhance 存在', () => {
  const v = computeMergedPrivate(baseRoots, [A, B, C], baseCtx);
  assert.equal(senseOf(v, '共面', 'shared').definitionZh, 'C的shared。');
  assert.equal(v.roots.length, 5);
  assert.equal(v.remaps.length, 3);
  assert.ok(v.enhance['丁面']);
  const noC = computeMergedPrivate(baseRoots, [A, B], baseCtx);
  assert.equal(noC.enhance['丁面'], undefined);
});

console.log('\n[6] 导出 / zip / 集成辅助');
ok('exportPrivatePackage → validate → import 往返', () => {
  const merged = computeMergedPrivate(baseRoots, [A], baseCtx);
  const lex = buildIndexPrivateSafe([...baseRoots, ...merged.roots]);
  const exported = exportPrivatePackage(lex, {
    namespace: 'smoke.exported', name: 'exported', version: '1.0.0',
    candidates: merged.candidates, enhance: merged.enhance, baseRoots,
  });
  assert.equal(exported.concepts.length, 2);
  assert.ok(exported.concepts.every((c) => c.s3a === undefined && c.s3b === undefined));
  const v = validatePrivatePackage(exported, baseRoots, [], { baseCtx });
  assert.equal(v.valid, true, v.errors.join('; '));
  const dir = path.join(tmpRoot, 'export');
  const r = importPrivatePackage(exported, baseRoots, null, { privateDir: dir, baseCtx });
  assert.equal(r.rejected, 0, r.errors.join('; '));
  const view = computeMergedPrivate(baseRoots, readInstalledPrivate(dir), baseCtx);
  eq(view.roots.map((x) => x.lemma_zh).sort(), ['私有甲', '私有乙'].sort());
  assert.equal(senseOf(view, '共面', 'shared').definitionZh, 'A的shared。');
});
ok('zip 写读往返（.diwenpkg）', () => {
  const zp = path.join(tmpRoot, 'a.diwenpkg');
  writePrivatePackage(zp, A, { zip: true });
  const back = readPrivatePackage(zp);
  eq(back.concepts, A.concepts);
  eq(back.manifest, A.manifest);
  eq(back.candidates.entries, A.candidates.entries);
  eq(back.enhance, A.enhance);
  const dir = path.join(tmpRoot, 'fromzip');
  const r = importPrivatePackage(zp, baseRoots, null, { privateDir: dir, baseCtx });
  assert.equal(r.rejected, 0, r.errors.join('; '));
  assert.equal(r.added, 2);
});
ok('目录写读往返 + resolvePrivateDir 环境变量覆盖', () => {
  const dp = path.join(tmpRoot, 'dirpkg');
  writePrivatePackage(dp, B);
  eq(readPrivatePackage(dp).concepts, B.concepts);
  const prev = process.env.DIWEN_PRIVATE_DIR;
  process.env.DIWEN_PRIVATE_DIR = dp;
  try { assert.equal(resolvePrivateDir(), dp); } finally { if (prev === undefined) delete process.env.DIWEN_PRIVATE_DIR; else process.env.DIWEN_PRIVATE_DIR = prev; }
});
ok('集成辅助：mergeCandidates/mergeEnhance 基础键不动 + 私有覆盖', () => {
  const merged = computeMergedPrivate(baseRoots, [A, B], baseCtx);
  const cand = mergeCandidates(baseCandidates, merged.candidates);
  assert.equal(cand.entries.find((e) => e.surface === '面').senses.length, 1);
  assert.equal(cand.entries.find((e) => e.surface === '面').senses[0].definitionZh, '头的前部，脸。');
  assert.equal(cand.entries.find((e) => e.surface === '共面').senses.length, 3);
  const enh = mergeEnhance(baseEnhance, merged.enhance);
  assert.equal(enh['面'].contrastive.face, '人脸，非物体外表。');
  assert.equal(enh['共面'].contrastive.shared, 'B-shared辨析');
  eq(baseCandidates.entries[0].senses[0], { sense_key: 'face', concept: 958, definitionZh: '头的前部，脸。', pinyin: 'miàn' });
});
ok('semanticKeyOf：nsm 集合等价 / place 结构等价 / definition 不参与', () => {
  const c1 = concept(699051, '私有甲', ['sī', 'yǒu', 'jiǎ'], { nsm: ['SOMETHING', 'GOOD'] });
  const c2 = concept(699999, '私有甲', ['sī', 'yǒu', 'jiǎ'], { nsm: ['GOOD', 'SOMETHING', 'GOOD'], definitionZh: '别的释义。' });
  assert.equal(semanticKeyOf(c1), semanticKeyOf(c2));
  const c3 = { ...c2, place: [{ role: 'C', type: 'Object' }, { role: 'S', type: 'Any' }] };
  assert.notEqual(semanticKeyOf(c1), semanticKeyOf(c3));
});
ok('全程基础哈希不变（所有写盘操作后）', () => {
  assert.equal(baseRootsHash(baseRoots), BASE_HASH);
  assert.equal(canonicalJson(baseRoots), snapBase);
  assert.equal(canonicalJson([A, B, C]), snapPkgs);
});

console.log('\n[7] 真实基础包（data/roots.json 3317 概念）只读接入');
ok('真实基础：validate/import/uninstall 全程 baseRootsHash 不变 + 零基础碰撞', () => {
  const realBase = JSON.parse(fs.readFileSync(new URL('../data/roots.json', import.meta.url), 'utf8'));
  const realCand = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
  const realEnh = JSON.parse(fs.readFileSync(new URL('../data/wsd-enhance.json', import.meta.url), 'utf8'));
  const ctx = { candidates: realCand, enhance: realEnh };
  const realHash = baseRootsHash(realBase);
  const realLemmaZh = new Set(realBase.map((r) => r.lemma_zh));
  assert.equal(realLemmaZh.has('私有冒烟词'), false);
  const P = pkg('smoke.real', '1.0.0',
    [concept(PRIVATE_ID_MIN, '私有冒烟词', ['sī', 'yǒu', 'mào', 'yān', 'cí'], { lemma_en: 'smoke_real' })],
    [{ surface: '私测面', senses: [{ sense_key: 'smoke', concept: PRIVATE_ID_MIN, definitionZh: '冒烟测试义项。', pinyin: 'sī' }] }],
    { 私测面: { contrastive: { smoke: '冒烟测试辨析。' }, fewshot: [{ sentence: '这是一个私有冒烟词例句。', sense_key: 'smoke' }], notes: '' } });
  const v = validatePrivatePackage(P, realBase, [], { baseCtx: ctx });
  assert.equal(v.valid, true, v.errors.join('; '));
  const dir = path.join(tmpRoot, 'real');
  const r = importPrivatePackage(P, realBase, null, { privateDir: dir, baseCtx: ctx });
  assert.equal(r.rejected, 0, r.errors.join('; '));
  assert.equal(r.added, 1);
  const view = computeMergedPrivate(realBase, readInstalledPrivate(dir), ctx);
  assert.equal(view.roots.length, 1);
  assert.equal(view.roots[0].id, PRIVATE_ID_MIN);
  assert.ok(view.roots.every((x) => x.s3a === null && x.s3b === null));
  assert.equal(baseKeyCollisions(view, realCand), 0, '私有视图不得含基础义项键');
  // 与基础合并后索引可用（byId 命中私有，byPair 不被 null 坐标污染）
  const lex = buildIndexPrivateSafe([...realBase, ...view.roots]);
  assert.equal(lex.size, realBase.length + 1);
  assert.equal(lex.getId(PRIVATE_ID_MIN).lemma_zh, '私有冒烟词');
  assert.equal(lex.byPair.has('null:null'), false);
  const un = uninstallPrivatePackage('smoke.real', { privateDir: dir, baseRoots: realBase, baseCtx: ctx });
  assert.equal(un.baseIntact, true);
  assert.equal(un.removedConcepts, 1);
  assert.equal(baseRootsHash(realBase), realHash);
  // 真实基础碰撞：lemma_zh 撞「存在」/ 义项键撞「面/face」/ id 越界 → 整包拒且不写盘
  const collide = pkg('smoke.collide', '1.0.0',
    [concept(PRIVATE_ID_MIN, '存在', ['cún', 'zài'])],
    [{ surface: '面', senses: [{ sense_key: 'face', concept: PRIVATE_ID_MIN, definitionZh: '污染基础。' }] }], {});
  const vc = validatePrivatePackage(collide, realBase, [], { baseCtx: ctx });
  assert.equal(vc.valid, false);
  assert.ok(vc.conflicts.baseConflicts.length >= 2);
  const rc = importPrivatePackage(collide, realBase, null, { privateDir: dir, baseCtx: ctx });
  assert.equal(rc.rejected, 1);
  assert.equal(fs.existsSync(path.join(dir, 'smoke.collide')), false);
  assert.equal(baseRootsHash(realBase), realHash);
});

// ── [8] round274 身份规范：名字/作者长度、版本循环（99.99.99 → 00.00.01）──
{
  // 8.1 版本循环规则
  assert.equal(nextPrivateVersion('1.0.0'), '01.00.01');
  assert.equal(nextPrivateVersion('1.0.99'), '01.01.00');
  assert.equal(nextPrivateVersion('99.99.99'), '00.00.01'); // 顶格回绕（用户规范）
  assert.equal(nextPrivateVersion('00.00.01'), '00.00.02');
  assert.throws(() => nextPrivateVersion('100.0.0'), /每段 1–2 位数字/);
  assert.throws(() => nextPrivateVersion('1.0'), /每段 1–2 位数字/);
  passed += 1; console.log('  ok  nextPrivateVersion 循环规则');
}
{
  // 8.2 validate 拒：名字超长 / 作者缺失 / 作者超长 / 版本段超 2 位
  const mk = (ns, version, concepts, author) => ({
    manifest: {
      format: 'diwen-private-package/1', name: ns, namespace: ns, version, author,
      baseCompatibility: { diwenVersion: '>=6.0.0', baseRootsHash: BASE_HASH, customStart: PRIVATE_ID_MIN },
      counts: { concepts: concepts.length, senses: 0, enhance: 0 },
      dependencies: [], signature: null, semanticApproval: false,
    },
    concepts, candidates: { entries: [] }, enhance: {},
  });
  const badName = mk('smoke.x' + 'y'.repeat(70), '1.0.0', [concept(699051, '私有甲', ['sī'])], 'smoke');
  assert.equal(validatePrivatePackage(badName, baseRoots, [], { baseCtx }).valid, false, '名字 >64 应拒');
  const noAuthor = mk('smoke.noauthor', '1.0.0', [concept(699051, '私有甲', ['sī'])], '');
  assert.equal(validatePrivatePackage(noAuthor, baseRoots, [], { baseCtx }).valid, false, '作者缺失应拒');
  const longAuthor = mk('smoke.la', '1.0.0', [concept(699051, '私有甲', ['sī'])], 'x'.repeat(40));
  assert.equal(validatePrivatePackage(longAuthor, baseRoots, [], { baseCtx }).valid, false, '作者 >32 应拒');
  const badVer = mk('smoke.badver', '100.0.0', [concept(699051, '私有甲', ['sī'])], 'smoke');
  assert.equal(validatePrivatePackage(badVer, baseRoots, [], { baseCtx }).valid, false, '版本段 >2 位应拒');
  passed += 1; console.log('  ok  validate 身份约束');
}
{
  // 8.3 exportPrivatePackage：作者缺省 Pondsi；名字/版本非法在导出期拒
  const llex = { roots: [concept(699051, '私有导出', ['sī', 'yǒu', 'dǎo'], { private: true })], };
  const exported = exportPrivatePackage(llex, { namespace: 'smoke.exported2' });
  assert.equal(exported.manifest.author, 'Pondsi', '导出作者应缺省为项目署名');
  assert.ok(PKG_VERSION_RE.test(exported.manifest.version), '导出默认版本合法');
  assert.throws(() => exportPrivatePackage(llex, { namespace: 'smoke.longname', name: 'n'.repeat(70) }), /name 须非空/, '导出名字超长应拒');
  assert.throws(() => exportPrivatePackage(llex, { namespace: 'smoke.badver2', version: '100.0.0' }), /version 须为/, '导出版本非法应拒');
  passed += 1; console.log('  ok  exportPrivatePackage 身份规范');
}

// 清理
try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }

console.log(`\n=== pp-smoke: ${passed} passed, ${failures.length} failed ===`);
if (failures.length) {
  for (const f of failures) console.log(`- ${f.name}: ${f.err && f.err.stack ? f.err.stack.split('\n').slice(0, 4).join('\n') : f.err}`);
  process.exit(1);
}
console.log('冲突再裁决 / 完美卸载 / 基础零丢失：全部验证通过');