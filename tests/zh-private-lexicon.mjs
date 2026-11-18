// 私有迪文扩展机制门禁（round176）：id 分区/坐标碰撞/合并/map/describe/候选合并/模板/校验。
// 零网络、零模型；临时文件写 os.tmpdir，结束清理。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadLexicon } from '../src/lexicon/index.js';
import { mapText } from '../src/mapping/index.js';
import { describeConcept, loadCandidates } from '../src/mapping/pipeline.js';
import { PRIVATE_ID_MIN, validatePrivateRoots, loadPrivateRoots, freeCoordinates, privateTemplate } from '../src/lexicon/private.js';

let passed = 0;
const ok = (fn) => { fn(); passed += 1; };

const baseLex = loadLexicon(undefined, { privatePath: null, noCache: true });
const baseSize = baseLex.size;
const free = freeCoordinates(baseLex.roots, 1)[0];
const tmp = path.join(os.tmpdir(), 'diwen-private-test-' + process.pid + '.json');
const privConcept = {
  id: PRIVATE_ID_MIN, s3a: free.s3a, s3b: free.s3b, field: 'privateTest',
  lemma_zh: '测试私有词', bfo_type: 'Object', place: [{ role: 'C', type: 'Object' }],
  nsm: ['SOMETHING'], pinyin: ['cè', 'shì'],
};
fs.writeFileSync(tmp, JSON.stringify([privConcept]));

// 1. 合并：size+1 / privateCount / getId / private 标记
ok(() => {
  const lex = loadLexicon(undefined, { privatePath: tmp, noCache: true });
  assert.equal(lex.size, baseSize + 1);
  assert.equal(lex.privateCount, 1);
  const r = lex.getId(PRIVATE_ID_MIN);
  assert.ok(r); assert.equal(r.lemma_zh, '测试私有词'); assert.equal(r.private, true);
});
// 2. mapText 命中私有词形（segmentZh:false 隔离分词边界过滤，直验私有根入匹配索引）
ok(() => {
  const lex = loadLexicon(undefined, { privatePath: tmp, noCache: true });
  const m = mapText('这是一个测试私有词例子', lex, { segmentZh: false });
  assert.ok(m.roots.includes(free.s3a + ':' + free.s3b), '私有概念坐标须被匹配');
});
// 3. describeConcept 私有概念
ok(() => {
  const lex = loadLexicon(undefined, { privatePath: tmp, noCache: true });
  const d = describeConcept(PRIVATE_ID_MIN, { lex });
  assert.equal(d.ok, true); assert.equal(d.lemma_zh, '测试私有词'); assert.equal(d.coord, free.s3a + ':' + free.s3b);
});
// 4. 校验拒绝 id 占用基础分区
ok(() => {
  const r = validatePrivateRoots([{ ...privConcept, id: 100 }], baseLex.roots);
  assert.equal(r.valid, false); assert.ok(r.errors.some((e) => e.includes('私有分区')));
});
// 5. 校验拒绝字形坐标与基础冲突
ok(() => {
  const b = baseLex.roots[0];
  const r = validatePrivateRoots([{ ...privConcept, s3a: b.s3a, s3b: b.s3b }], baseLex.roots);
  assert.equal(r.valid, false); assert.ok(r.errors.some((e) => e.includes('已被基础概念占用')));
});
// 6. 校验拒绝缺 lemma_zh
ok(() => {
  const r = validatePrivateRoots([{ ...privConcept, lemma_zh: '' }], baseLex.roots);
  assert.equal(r.valid, false);
});
// 7. freeCoordinates 返回空闲坐标
ok(() => {
  const f = freeCoordinates(baseLex.roots, 5);
  assert.equal(f.length, 5);
  const used = new Set(baseLex.roots.map((r) => r.s3a + ':' + r.s3b));
  for (const c of f) assert.ok(!used.has(c.s3a + ':' + c.s3b));
});
// 8. 模板合法且 id 在私有分区
ok(() => {
  const tpl = privateTemplate(baseLex.roots);
  assert.equal(tpl[0].id, PRIVATE_ID_MIN);
  assert.equal(validatePrivateRoots(tpl, baseLex.roots).valid, true);
});
// 9. loadPrivateRoots 文件不存在抛错
ok(() => { assert.throws(() => loadPrivateRoots(tmp + '.nonexist', baseLex.roots)); });
// 10. 私有候选合并 + describe 释义
ok(() => {
  const candTmp = path.join(os.tmpdir(), 'diwen-private-cand-' + process.pid + '.json');
  fs.writeFileSync(candTmp, JSON.stringify({ entries: [{ surface: '测试私有词', senses: [{ sense_key: 'private_sense', concept: PRIVATE_ID_MIN, definitionZh: '私有释义', verbatim: false }] }] }));
  process.env.DIWEN_PRIVATE_CANDIDATES = candTmp;
  try {
    const c = loadCandidates();
    const e = c.entries.find((x) => x.surface === '测试私有词');
    assert.ok(e); assert.ok(e.senses.some((s) => s.sense_key === 'private_sense' && s.private === true));
    const lex = loadLexicon(undefined, { privatePath: tmp, noCache: true });
    const d = describeConcept(PRIVATE_ID_MIN, { lex, candidates: c });
    assert.ok(d.definitions.some((x) => x.sense_key === 'private_sense'));
  } finally {
    delete process.env.DIWEN_PRIVATE_CANDIDATES;
    fs.unlinkSync(candTmp);
  }
});
// 11. 无私有文件时基础词库不受影响
ok(() => {
  const lex = loadLexicon(undefined, { privatePath: null, noCache: true });
  assert.equal(lex.size, baseSize); assert.equal(lex.privateCount, 0);
});

fs.unlinkSync(tmp);
console.log(JSON.stringify({ passed, total: passed, role: '私有迪文扩展机制：id分区/坐标碰撞/合并/map/describe/候选/模板/校验', semanticApproval: false }));