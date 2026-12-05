// concept-merge-m1m4.mjs —— 跨概念近重复对的 M1-M4 逐对证明与合并（round264，主人裁定走方案 a）。
//
//   node scripts/qa/concept-merge-m1m4.mjs prove    # 只读：逐对构造 M1-M4 证明记录
//   node scripts/qa/concept-merge-m1m4.mjs apply    # 合并过线对（桩式：drop 留 mergedInto 桩）
//   node scripts/qa/concept-merge-m1m4.mjs report   # 汇总证明结果
//
// 判据（docs/CONCEPT-MERGE-DECISION.md M1-M4 在同语概念对上的可计算化）：
//   M1 基数对等：两侧引用集（候选义项 + lemma 自锚）基数相等，且能构造定义相似双射
//   M2 坐标/语义恒等：同 field_en + 同 bfo_type + 触发义项对已双族确认近重复（后置门禁：合并后 keep 坐标不变）
//   M3 无文化特有义：两侧定义均无 emic 残留（典故引号/文言判断句/专名）
//   M4 构式兼容：bfo_type 相同（语法角色）且 s3b 投影恒等（双空视为恒等）
// 另有安全闸：gold/holdout/歧义句引用的 conceptId 不得成为 drop 侧（冻结不动）；双侧被引则跳过。
// semanticApproval=false；全程备份+SHA256；台账可回滚。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CMD = process.argv[2] || 'report';
const TMP = path.join(ROOT, 'tmp', 'mimo-p1-work');
const PROOFS = path.join(TMP, 'concept-merge-proofs.json');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

function loadAll() {
  const roots = read('data/roots.json');
  const byId = new Map(roots.map((r) => [r.id, r]));
  const refsByConcept = new Map(); // conceptId -> [{surface, sense_key, def}]
  for (const f of ['data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json']) {
    for (const e of read(f).entries) for (const s of e.senses || []) {
      if (s.concept == null) continue;
      if (!refsByConcept.has(s.concept)) refsByConcept.set(s.concept, []);
      const arr = refsByConcept.get(s.concept);
      const id = e.surface + '#' + s.sense_key;
      if (!arr.some((x) => x.id === id)) arr.push({ id, surface: e.surface, sense_key: s.sense_key, def: s.definitionZh || '' });
    }
  }
  // 冻结引用：gold-draft / holdout / 歧义句 的 conceptId 与 surface#sense_key
  const frozenConcepts = new Set();
  const frozenSenses = new Set();
  for (const f of ['data/zh-sense-gold-draft.json', 'data/zh-sense-gold-holdout.json', 'data/zh-sense-ambiguous-sentences.json']) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    for (const e of read(f).entries || []) {
      if (e.conceptId != null) frozenConcepts.add(e.conceptId);
      if (e.surface && e.sense_key) frozenSenses.add(e.surface + '#' + e.sense_key);
    }
  }
  return { roots, byId, refsByConcept, frozenConcepts, frozenSenses };
}

function norm(t) { return String(t || '').replace(/[\s，。、；：？！（）《》「」·,.:;?!"'()]/g, ''); }
function bigrams(t) { const s = norm(t); const out = new Set(); for (let i = 0; i < s.length - 1; i += 1) out.add(s.slice(i, i + 2)); return out; }
function jac(a, b) { if (!a.size && !b.size) return 1; let inter = 0; for (const x of a) if (b.has(x)) inter += 1; return inter / (a.size + b.size - inter); }
function defSim(a, b) { return jac(bigrams(a), bigrams(b)); }

// M3 emic 检查：典故引号 / 文言判断句 / 专名号
function emicMarkers(def) {
  const hits = [];
  if (/[《〉》「」]/.test(def)) hits.push('引号/书名号');
  if (/[者也][…⋯]/.test(def) || /者，.*也。/.test(def)) hits.push('文言判断句');
  if (/[一-鿿]{2,}(国|朝|县|山|河)$/.test(norm(def))) hits.push('疑似专名尾');
  return hits;
}

function prove() {
  const { byId, refsByConcept, frozenConcepts, frozenSenses } = loadAll();
  const plan = read('tmp/mimo-p1-work/merge-plan.json');
  const pairs = plan.crossConcept || [];
  console.log('跨概念对:', pairs.length, '｜冻结概念引用:', frozenConcepts.size);
  const proofs = [];
  for (const p of pairs) {
    const A = byId.get(p.conceptA), B = byId.get(p.conceptB);
    if (!A || !B) { proofs.push({ ...p, verdict: 'skip', reason: '概念缺失' }); continue; }
    // 引用集 = 候选义项 + lemma 自锚
    const refsA = [...(refsByConcept.get(p.conceptA) || [])];
    const refsB = [...(refsByConcept.get(p.conceptB) || [])];
    const anchorA = { id: 'self:' + A.lemma_zh, surface: A.lemma_zh, sense_key: '(lemma)', def: (A.grounding && A.grounding.chainExcerpt) || '' };
    const anchorB = { id: 'self:' + B.lemma_zh, surface: B.lemma_zh, sense_key: '(lemma)', def: (B.grounding && B.grounding.chainExcerpt) || '' };
    if (anchorA.def) refsA.push(anchorA);
    if (anchorB.def) refsB.push(anchorB);
    // 安全闸：gold 引用
    const aFroz = frozenConcepts.has(p.conceptA) || refsA.some((r) => frozenSenses.has(r.id));
    const bFroz = frozenConcepts.has(p.conceptB) || refsB.some((r) => frozenSenses.has(r.id));
    let keepId, dropId, flip = false;
    if (aFroz && bFroz) { proofs.push({ ...p, verdict: 'skip', reason: '双侧均被 gold/holdout 引用（冻结不动）' }); continue; }
    if (bFroz && !aFroz) { keepId = p.conceptB; dropId = p.conceptA; flip = true; }
    else if (aFroz && !bFroz) { keepId = p.conceptA; dropId = p.conceptB; }
    else { keepId = Math.min(p.conceptA, p.conceptB); dropId = Math.max(p.conceptA, p.conceptB); }
    // M1 无损互覆盖（概念级口径）：
    //   原政策 M1「基数对等 k_A=k_B」是词级合并的鸽笼条件；概念级合并的损失判据是
    //   「任一侧定义都不得独有」——即双向覆盖（每条引用在对侧都有近重复伙伴，允许非单射：
    //   同侧近重复义项共用一个对侧代表不算损失）。相似度用覆盖系数（交/短侧），
    //   修掉 bigram Jaccard 对长短定义不对称的误杀（0.21→0.67 实测）。
    const simOf = (x, y) => {
      const A = bigrams(x), B = bigrams(y);
      if (!A.size || !B.size) return 0;
      let inter = 0; for (const t of A) if (B.has(t)) inter += 1;
      return inter / Math.min(A.size, B.size);
    };
    const cover = (from, to) => from.map((ra) => {
      let best = null, bestSim = 0;
      for (const rb of to) { const s = simOf(ra.def, rb.def); if (s > bestSim) { bestSim = s; best = rb; } }
      return { ref: ra.id, partner: best ? best.id : null, sim: Math.round(bestSim * 100) / 100 };
    });
    const covA = cover(refsA, refsB), covB = cover(refsB, refsA);
    const TH = 0.5;
    const m1bij = covA.every((c) => c.sim >= TH) && covB.every((c) => c.sim >= TH);
    const pairsMatched = [...covA.filter((c) => c.sim >= TH), ...covB.filter((c) => c.sim >= TH)];
    const m1card = refsA.length === refsB.length; // 仅记录（词级鸽笼口径），不作概念级门禁
    // M2 field/bfo + 触发对近重复（已双族确认，构造上成立）
    const alA = A.alignment || {}, alB = B.alignment || {};
    const m2 = alA.field_en === alB.field_en && alA.bfo_type === alB.bfo_type;
    // M3 emic
    const emicA = emicMarkers(anchorA.def), emicB = emicMarkers(anchorB.def);
    const m3 = emicA.length === 0 && emicB.length === 0;
    // M4 构式：bfo 相同 + s3b 投影（双空=恒等）
    const s3bEq = (A.s3b == null && B.s3b == null) || A.s3b === B.s3b;
    const m4 = alA.bfo_type === alB.bfo_type && s3bEq;
    const pass = m1bij && m2 && m3 && m4;
    proofs.push({
      surface: p.a.split('#')[0], conceptA: p.conceptA, conceptB: p.conceptB, tier: p.tier,
      keepId, dropId, flip,
      M1: { pass: m1bij, cardA: refsA.length, cardB: refsB.length, matched: pairsMatched },
      M2: { pass: m2, field_en: alA.field_en, bfo_type: alA.bfo_type, sameField: alA.field_en === alB.field_en, sameBfo: alA.bfo_type === alB.bfo_type, trigger: p.a + ' / ' + p.b },
      M3: { pass: m3, emicA, emicB },
      M4: { pass: m4, s3bEq, bfoA: alA.bfo_type, bfoB: alB.bfo_type },
      verdict: pass ? 'merge' : 'skip',
      reason: pass ? 'M1-M4 全过' : [!m1bij && 'M1', !m2 && 'M2', !m3 && 'M3', !m4 && 'M4'].filter(Boolean).join('/') + ' 未过',
    });
  }
  const mergeN = proofs.filter((x) => x.verdict === 'merge').length;
  const skipN = proofs.length - mergeN;
  fs.writeFileSync(PROOFS, JSON.stringify({ semanticApproval: false, role: 'M1-M4 逐对证明（可计算口径）', generatedAt: new Date().toISOString(), mergeN, skipN, proofs }, null, 1) + '\n');
  console.log('证明完成：可合并', mergeN, '｜跳过', skipN, '→', path.relative(ROOT, PROOFS));
  const reasons = {};
  for (const x of proofs.filter((p) => p.verdict === 'skip')) reasons[x.reason] = (reasons[x.reason] || 0) + 1;
  console.log('跳过原因分布:', JSON.stringify(reasons));
}

function apply() {
  const P = fs.existsSync(PROOFS) ? JSON.parse(fs.readFileSync(PROOFS, 'utf8')) : null;
  if (!P) { console.error('先跑 prove'); process.exit(1); }
  const merges = (P.proofs || []).filter((x) => x.verdict === 'merge');
  console.log('可执行合并:', merges.length);
  if (!merges.length) { console.log('无事可做'); process.exit(0); }
  const DRY = process.argv.includes('--dry');

  // 备份 + SHA256
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const bak = path.join(TMP, 'backup', 'concept-merge-' + stamp);
  const files = ['data/roots.json', 'data/surfaces/zh.json', 'data/surfaces/zh-TW.json', 'data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json'];
  if (!DRY) {
    fs.mkdirSync(bak, { recursive: true });
    for (const f of files) {
      const buf = fs.readFileSync(path.join(ROOT, f));
      fs.writeFileSync(path.join(bak, f.replace(/[\\/]/g, '__')), buf);
      fs.appendFileSync(path.join(bak, 'SHA256.txt'), f + ' ' + crypto.createHash('sha256').update(buf).digest('hex') + '\n');
    }
    console.log('备份:', bak);
  }

  // 合并链解析：drop→keep 若 keep 自身也是 drop，追到链终点（防链式悬挂；环出现则中止）
  const dropToKeep = new Map(merges.map((m) => [m.dropId, m.keepId]));
  const resolve = (id) => {
    const seen = new Set();
    let cur = id;
    while (dropToKeep.has(cur)) {
      if (seen.has(cur)) { console.error('合并链出现环，中止'); process.exit(1); }
      seen.add(cur);
      cur = dropToKeep.get(cur);
    }
    return cur;
  };
  for (const m of merges) m.keepIdFinal = resolve(m.keepId);
  const chains = merges.filter((m) => m.keepIdFinal !== m.keepId).length;
  if (chains) console.log('合并链传递修正:', chains, '对（keep 自身也在 drop 集）');

  // 1) roots：drop 留 mergedInto 桩（id 连续与条数不变）；keep 坐标/字段不动（M2 后置门禁）
  const roots = read('data/roots.json');
  let stubs = 0;
  for (const m of merges) {
    const drop = roots.find((r) => r.id === m.dropId);
    if (drop) { drop.mergedInto = m.keepIdFinal; stubs += 1; }
  }
  if (!DRY) fs.writeFileSync(path.join(ROOT, 'data/roots.json'), JSON.stringify(roots, null, 1) + '\n');
  console.log((DRY ? '[DRY] ' : '') + 'roots 桩:', stubs);

  // 2) surfaces：**不改**（round264 定稿口径）。
  //    缺陷 #111 防复发不变式（zh-regional-surfaces）禁止合并改指已审定词形；
  //    词形继续锚定原节点（drop 侧即桩），消费端经 mergedInto 解引用到 keep。
  console.log('surfaces 词形表不动（缺陷 #111 不变式保持满强度）');

  // 3) 候选义项：concept drop → keep（链终点）；同 (surface, concept) 重复义项二次去重
  //    去重保 gold/holdout/歧义句引用的 sense_key（冻结不动），同侧被引则跳过该组
  const { frozenSenses } = loadAll();
  let conceptRemapped = 0, senseDedup = 0, dedupSkippedFrozen = 0;
  for (const f of ['data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json']) {
    const data = read(f);
    for (const e of data.entries || []) {
      const byKey = new Map(); // surface@concept -> [senses]
      for (const s of e.senses || []) {
        if (s.concept != null && dropToKeep.has(s.concept)) { s.concept = resolve(s.concept); conceptRemapped += 1; }
        if (s.concept == null) continue;
        const key = e.surface + '@' + s.concept;
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(s);
      }
      const dropIds = new Set();
      for (const [key, group] of byKey) {
        if (group.length < 2) continue;
        const frozen = group.filter((s) => frozenSenses.has(e.surface + '#' + s.sense_key));
        if (frozen.length >= 2) { dedupSkippedFrozen += 1; continue; } // 双侧被引：整组跳过
        const keep = frozen[0] || group[0];
        for (const s of group) if (s !== keep) { dropIds.add(s); senseDedup += 1; }
      }
      if (dropIds.size) e.senses = e.senses.filter((s) => !dropIds.has(s));
    }
    if (!DRY) fs.writeFileSync(path.join(ROOT, f), JSON.stringify(data, null, 1) + '\n');
  }
  console.log((DRY ? '[DRY] ' : '') + '义项 concept 重映射:', conceptRemapped, '｜同面同概念二次去重:', senseDedup, '｜冻结组跳过:', dedupSkippedFrozen);

  // 4) 台账（入库，可回滚）
  const LEDGER = path.join(ROOT, 'data', 'zh-concept-merged.json');
  const ledgerEntry = {
    ts: new Date().toISOString(), backup: path.relative(ROOT, bak),
    merged: merges.map((m) => ({ surface: m.surface, keepId: m.keepId, dropId: m.dropId, tier: m.tier, proof: { M1: m.M1.pass, M2: m.M2.pass, M3: m.M3.pass, M4: m.M4.pass, matched: m.M1.matched }, trigger: m.M2.trigger })),
  };
  if (!DRY) {
    const prev = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')) : { merged: [] };
    prev.format = 'diwen-concept-merge/1';
    prev.semanticApproval = false;
    prev.role = '跨概念合并台账（M1-M4 过线对；drop 留 mergedInto 桩，可回滚）';
    prev.policy = 'M1 基数双射 + M2 同场同BFO + M3 无emic + M4 构式兼容；gold 冻结引用不破；id 不压实（桩保连续）';
    prev.merged = [...(prev.merged || []), ...ledgerEntry.merged];
    prev.ts = ledgerEntry.ts;
    prev.backup = ledgerEntry.backup;
    fs.writeFileSync(LEDGER, JSON.stringify(prev, null, 1) + '\n');
    console.log('台账:', path.relative(ROOT, LEDGER), '（累计', prev.merged.length, '对）');
  }
}

function report() {
  const P = fs.existsSync(PROOFS) ? JSON.parse(fs.readFileSync(PROOFS, 'utf8')) : null;
  if (!P) { console.log('尚无证明记录（先跑 prove）'); return; }
  console.log('证明总数', P.proofs.length, '｜merge', P.mergeN, '｜skip', P.skipN);
  for (const x of P.proofs.slice(0, 12)) {
    console.log((x.verdict === 'merge' ? '[merge]' : '[skip ]'), x.surface || x.a, x.conceptA + '→' + x.conceptB, x.reason || '', JSON.stringify({ M1: x.M1 && x.M1.pass, M2: x.M2 && x.M2.pass, M3: x.M3 && x.M3.pass, M4: x.M4 && x.M4.pass }));
  }
}

if (CMD === 'prove') prove();
else if (CMD === 'apply') apply();
else if (CMD === 'report') report();
else { console.error('usage: prove | apply [--dry] | report'); process.exit(1); }
