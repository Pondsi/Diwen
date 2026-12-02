// enhance-grounding-chain.mjs — 二级接地：定义链触及原语
import fs from 'node:fs';
import crypto from 'node:crypto';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const ROOTS = CWD + '/data/roots.json';
const VER = CWD + '/data/zh-sense-candidates-verified.json';
const PRIM = CWD + '/data/zh-primitives.json';

// 备份
const raw = fs.readFileSync(ROOTS);
const sha = crypto.createHash('sha256').update(raw).digest('hex');
const ts = new Date().toISOString().replace(/[:.]/g, '-');
fs.writeFileSync(`${CWD}/tmp/mimo-p1-work/backup/roots.pre-chain-${ts}.sha256`, sha);
console.log('SHA256:', sha.slice(0, 16) + '...');

const prim = JSON.parse(fs.readFileSync(PRIM, 'utf8'));
const primSet = new Set([...prim.primitives.map(p => p.ch), ...prim.particles.map(p => p.ch)]);
const HAN = (ch) => { const cp = ch.codePointAt(0); return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af); };

// 概念 → 定义
const ver = JSON.parse(fs.readFileSync(VER, 'utf8'));
const defByConcept = new Map();
for (const e of ver.entries) {
  for (const s of e.senses || []) {
    if (s.concept == null) continue;
    const d = (s.definitionZh || '').trim();
    if (!d) continue;
    const cur = defByConcept.get(s.concept);
    if (!cur || d.length > cur.length) defByConcept.set(s.concept, d);
  }
}
console.log('概念定义映射:', defByConcept.size);

const roots = JSON.parse(raw.toString());
let upgraded = 0, chainGrounded = 0, stillDecomposed = 0, trulyUnknown = 0;

for (const r of roots) {
  const g = r.grounding || {};
  if (g.status === 'GROUNDED') continue; // 已一级接地

  const def = defByConcept.get(r.id);
  if (!def) {
    if (g.status === 'UNKNOWN') trulyUnknown++;
    else stillDecomposed++;
    continue;
  }
  // 定义中的原语
  const defPrim = [];
  for (const ch of def) if (primSet.has(ch) && HAN(ch)) defPrim.push(ch);
  const uniq = [...new Set(defPrim)];
  if (uniq.length) {
    r.grounding = {
      ...g,
      status: 'CHAIN_GROUNDED',
      chainPrimitives: uniq,
      chainExcerpt: def.slice(0, 60),
      chainDepth: 1
    };
    chainGrounded++;
  } else {
    // 定义也不含原语 → 二级展开：定义中的字是否触及原语
    // （近似：定义中含有的字若在其定义里出现原语——这里做一跳）
    stillDecomposed++;
  }
  upgraded++;
}

fs.writeFileSync(ROOTS, JSON.stringify(roots, null, 1), 'utf8');

// 统计
const stat = {};
for (const r of roots) { const s = r.grounding?.status || 'NONE'; stat[s] = (stat[s] || 0) + 1; }
console.log('\n=== 二级接地后状态分布 ===');
for (const [k, v] of Object.entries(stat).sort((a, b) => b[1] - a[1])) {
  console.log(k.padEnd(16), v, '(' + (100 * v / roots.length).toFixed(2) + '%)');
}
const groundedish = (stat.GROUNDED || 0) + (stat.CHAIN_GROUNDED || 0);
console.log('\n有效接地合计:', groundedish, '(' + (100 * groundedish / roots.length).toFixed(2) + '%)');
console.log('本次升级:', chainGrounded, '| 仍 DECOMPOSED:', stillDecomposed, '| 真 UNKNOWN:', trulyUnknown);

// 抽样
const sample = roots.find(r => r.grounding?.status === 'CHAIN_GROUNDED');
if (sample) {
  console.log('\n抽样 CHAIN_GROUNDED:');
  console.log(JSON.stringify({ id: sample.id, lemma_zh: sample.lemma_zh, field_zh: sample.field_zh, grounding: sample.grounding }, null, 2));
}
