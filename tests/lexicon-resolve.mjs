// lexicon-resolve.mjs —— resolveConcept 合并桩解引用（round265）。零网络。
// 口径：getId 原始 id 稳定（桩可查）；resolveConcept 跟 mergedInto 链到存活概念；
//       环与断链返回 null（不静默返回桩）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildIndex, loadLexicon } from '../src/lexicon/index.js';

let passed = 0;
const ok = () => { passed += 1; };

// 1) 存活概念：resolveConcept === getId
{
  const lex = loadLexicon();
  const live = lex.roots.find((r) => r.mergedInto == null && r.id != null);
  assert.ok(live, '须有存活概念');
  assert.equal(lex.resolveConcept(live.id), lex.getId(live.id), '存活概念解引用应为自身');
  ok();
}

// 2) 真实合并桩：resolveConcept 到 keep，getId 仍是桩（原始 id 稳定）
{
  const lex = loadLexicon();
  const ledgerPath = new URL('../data/zh-concept-merged.json', import.meta.url);
  if (fs.existsSync(ledgerPath)) {
    const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    const m = (ledger.merged || [])[0];
    assert.ok(m, '台账须有合并对');
    const stub = lex.getId(m.dropId);
    assert.equal(stub.mergedInto, m.keepId, 'drop 侧须是桩且指向 keep');
    const resolved = lex.resolveConcept(m.dropId);
    assert.equal(resolved.id, m.keepId, 'resolveConcept 须落到 keep');
    assert.notEqual(lex.getId(m.dropId).id, m.keepId, 'getId 不得偷换原始 id');
    ok();
  } else {
    // 无台账时用合成数据兜底（同一断言语义）
    const idx = buildIndex([{ id: 1, mergedInto: 2, s3a: null, s3b: null, field: 'f' }, { id: 2, s3a: null, s3b: null, field: 'f' }]);
    assert.equal(idx.resolveConcept(1).id, 2);
    assert.equal(idx.getId(1).id, 1);
    ok();
  }
}

// 3) 链式桩：a→b→c 跟到终点
{
  const idx = buildIndex([
    { id: 10, mergedInto: 11, s3a: null, s3b: null, field: 'f' },
    { id: 11, mergedInto: 12, s3a: null, s3b: null, field: 'f' },
    { id: 12, s3a: 1, s3b: 1, field: 'f' },
  ]);
  assert.equal(idx.resolveConcept(10).id, 12, '须跟完两跳');
  assert.equal(idx.getId(10).mergedInto, 11, 'getId 保留第一跳桩');
  ok();
}

// 4) 环防护：a↔b 互指返回 null，不悬挂不误返
{
  const idx = buildIndex([
    { id: 20, mergedInto: 21, s3a: null, s3b: null, field: 'f' },
    { id: 21, mergedInto: 20, s3a: null, s3b: null, field: 'f' },
  ]);
  assert.equal(idx.resolveConcept(20), null, '环必须返回 null');
  assert.equal(idx.resolveConcept(21), null, '环必须返回 null');
  ok();
}

// 5) 断链：mergedInto 指向不存在的 id → null
{
  const idx = buildIndex([{ id: 30, mergedInto: 9999, s3a: null, s3b: null, field: 'f' }]);
  assert.equal(idx.resolveConcept(30), null, '断链必须返回 null');
  assert.equal(idx.resolveConcept(404), null, '未知 id 返回 null');
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: 'resolveConcept 合并桩解引用（getId 稳定 + 链解引用 + 环/断链防护）', semanticApproval: false }));
