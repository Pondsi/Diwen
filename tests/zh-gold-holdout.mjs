import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLexicon } from '../src/lexicon/index.js';
import { validateSenseGold } from '../src/mapping/sense-gold.js';
import { buildSenseGoldDraft } from '../scripts/qa/build-sense-gold.mjs';
import {
  makeLcg, canonicalEntries, holdoutSignature, splitHoldout, buildFrozenHoldout, verifyHoldoutSignature, devOf,
} from '../scripts/qa/gold-holdout.mjs';

// 决策6（D6）冻结留出集 + 代批签名门禁（第116轮）。机械结构/统计/防篡改，无语义批准。
// holdout≥100 冻结不调参；切分确定性可复现；签名防篡改；holdout 为合法 gold 子集且与当前 gold 一致。
let passed = 0;
const ok = () => { passed += 1; };
const lex = loadLexicon();
const rootIds = new Set(lex.roots.map((r) => r.id));
const candidates = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const { gold } = buildSenseGoldDraft({ lex });
const OPTS = { holdoutTarget: 120, seed: 1 };

// 1) 切分完备性：holdout≥100、dev+holdout=全 gold、互斥、并集覆盖、词形全覆盖
{
  const split = splitHoldout(gold, OPTS);
  assert.ok(split.holdout.length >= 100, 'holdout 须≥100，实际 ' + split.holdout.length);
  assert.equal(split.holdout.length + split.dev.length, gold.entries.length);
  const hIds = new Set(split.holdout.map((e) => e.id));
  const dIds = new Set(split.dev.map((e) => e.id));
  assert.equal(hIds.size, split.holdout.length); // holdout 内无重复
  assert.equal(dIds.size, split.dev.length);
  for (const id of hIds) assert.equal(dIds.has(id), false, 'holdout/dev 须互斥: ' + id);
  const allIds = new Set(gold.entries.map((e) => e.id));
  assert.equal(hIds.size + dIds.size, allIds.size);
  for (const id of allIds) assert.ok(hIds.has(id) || dIds.has(id), '并集须覆盖全 gold: ' + id);
  // 词形全覆盖（分层抽样保证每词形有代表入 holdout）
  const allSurfaces = new Set(gold.entries.map((e) => e.surface));
  const hSurfaces = new Set(split.holdout.map((e) => e.surface));
  assert.equal(hSurfaces.size, allSurfaces.size);
  ok();
}

// 2) 切分确定性：同种子同切分（可复现）；异种子异切分但仍合法
{
  const a = splitHoldout(gold, OPTS);
  const b = splitHoldout(gold, OPTS);
  assert.deepEqual(a.holdout.map((e) => e.id), b.holdout.map((e) => e.id));
  assert.deepEqual(a.dev.map((e) => e.id), b.dev.map((e) => e.id));
  const c = splitHoldout(gold, { holdoutTarget: 120, seed: 2 });
  assert.notDeepEqual(a.holdout.map((e) => e.id), c.holdout.map((e) => e.id));
  assert.ok(c.holdout.length >= 100);
  assert.equal(c.holdout.length + c.dev.length, gold.entries.length);
  // LCG 与项目 bootstrap 同算法确定性
  const l1 = makeLcg(1), l2 = makeLcg(1);
  for (let i = 0; i < 5; i += 1) assert.equal(l1(), l2());
  ok();
}

// 3) 代批签名：自校验通过；每处独立突变必须被检出（防篡改）
{
  const frozen = buildFrozenHoldout(gold, OPTS);
  assert.equal(frozen.frozen, true);
  assert.equal(frozen.semanticApproval, false);
  assert.equal(frozen.independentGold, true);
  assert.equal(verifyHoldoutSignature(frozen).valid, true);
  const base = () => JSON.parse(JSON.stringify(frozen));
  const mut = (fn) => { const f = base(); fn(f); return verifyHoldoutSignature(f).valid; };
  assert.equal(mut((f) => { f.entries[0].conceptId = f.entries[0].conceptId === null ? 958 : null; }), false);
  assert.equal(mut((f) => { f.entries[0].text = '篡改句'; }), false);
  assert.equal(mut((f) => { f.entries[0].id = 'g9999'; }), false);
  assert.equal(mut((f) => { f.entries[0].sense_key = 'tampered'; }), false);
  assert.equal(mut((f) => { f.entries.pop(); }), false);
  assert.equal(mut((f) => { f.signature = '0'.repeat(64); }), false);
  ok();
}

// 4) 规范化签名：键序/条目排列漂移不改签名（canonical 稳定）
{
  const entries = gold.entries.slice(0, 10);
  const sig1 = holdoutSignature(entries);
  // 打乱条目顺序
  const shuffled = [...entries].reverse();
  assert.equal(holdoutSignature(shuffled), sig1);
  // 打乱每条目的键序
  const rekeyed = entries.map((e) => {
    const o = {};
    for (const k of Object.keys(e).reverse()) o[k] = e[k];
    return o;
  });
  assert.equal(holdoutSignature(rekeyed), sig1);
  assert.equal(canonicalEntries(entries), canonicalEntries(shuffled));
  ok();
}

// 5) 冻结 holdout 为合法 gold 子集（结构校验通过）
{
  const frozen = buildFrozenHoldout(gold, OPTS);
  const v = validateSenseGold(frozen, { rootIds, candidates });
  assert.equal(v.valid, true, JSON.stringify(v.errors));
  assert.equal(v.semanticApproval, false);
  assert.equal(v.independentGold, true);
  ok();
}

// 6) 落盘冻结文件自洽：签名匹配 + 条目与当前 gold 按 id 内容一致（冻结未被扩容/再生漂移）
{
  const onDisk = JSON.parse(fs.readFileSync(new URL('../data/zh-sense-gold-holdout.json', import.meta.url), 'utf8'));
  assert.equal(onDisk.frozen, true);
  assert.equal(onDisk.semanticApproval, false);
  assert.ok(onDisk.entries.length >= 100);
  assert.equal(verifyHoldoutSignature(onDisk).valid, true, '落盘签名须自洽');
  const v = validateSenseGold(onDisk, { rootIds, candidates });
  assert.equal(v.valid, true, JSON.stringify(v.errors));
  // 冻结条目须与当前 gold 同 id 内容逐字一致（证明冻结未漂移）
  const goldById = new Map(gold.entries.map((e) => [e.id, e]));
  for (const e of onDisk.entries) {
    const g = goldById.get(e.id);
    assert.ok(g, '冻结条目须仍在当前 gold: ' + e.id);
    assert.deepEqual(e, g, '冻结条目内容须与当前 gold 一致: ' + e.id);
  }
  // 冻结时分区自洽：holdoutSize + devSize === freeze-time goldSize
  assert.equal(onDisk.holdoutSize + onDisk.devSize, onDisk.goldSize);
  assert.equal(onDisk.entries.length, onDisk.holdoutSize);
  if (gold.entries.length === onDisk.goldSize) {
    // 未扩容：同种子由当前 gold 重建签名须相等（切分可复现）
    const rebuilt = buildFrozenHoldout(gold, { holdoutTarget: onDisk.holdoutTarget, seed: onDisk.splitSeed });
    assert.equal(rebuilt.signature, onDisk.signature);
  } else {
    // 扩容后：冻结 holdout 不变，新条目一律入 dev（dev = 当前 gold \ holdout）
    assert.ok(gold.entries.length > onDisk.goldSize, '本分支仅在扩容后成立');
    const dev = devOf(gold, onDisk);
    assert.equal(dev.length, gold.entries.length - onDisk.entries.length);
    const hIds = new Set(onDisk.entries.map((e) => e.id));
    for (const e of dev) assert.equal(hIds.has(e.id), false, 'dev 须与冻结 holdout 互斥');
    assert.equal(dev.length + onDisk.entries.length, gold.entries.length);
  }
  ok();
}

// 7) 原型污染防护：surface='__proto__' 不污染 Object.prototype
{
  const malicious = { entries: [{ id: 'm1', surface: '__proto__', sense_key: 'polluted', text: 'x', span: [0, 1], conceptId: null, verbatim: true, domain: 'd' }] };
  const frozen = buildFrozenHoldout(malicious, { holdoutTarget: 1, seed: 1 });
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(({}).polluted, undefined);
  assert.equal(verifyHoldoutSignature(frozen).valid, true);
  ok();
}

console.log(JSON.stringify({ passed, total: passed, role: 'D6 冻结留出集+代批签名门禁（第116轮）', semanticApproval: false }));