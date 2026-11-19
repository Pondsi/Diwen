// 组合坐标碰撞实证（验证 SEMANTIC-COVERAGE-PROOF T4a，零模型）。
// composeRoot 把 (base, construction, args) 映到坐标 (base.s3a, construction.index)、id=composed:base.id:construction.index。
// args 不进 id/坐标 ⇒ 同 base+构造不同 args 完全坍缩；不同 base 共 s3a + 同构造 ⇒ 坐标碰撞（id 仍异）。
// 用法：node scripts/qa/composition-collision.mjs
import { loadLexicon } from '../../src/lexicon/index.js';
import { S3B_CONSTRUCTIONS } from '../../src/core/constants.js';
import { MAX_DEPTH } from '../../src/compose/engine.js';
const lex = loadLexicon();
const roots = lex.roots;
const glyphRoots = roots.filter((r) => r.s3a != null && r.s3b != null);
const distinctS3a = new Set(glyphRoots.map((r) => r.s3a)).size;
const K = S3B_CONSTRUCTIONS.length;
// 一层组合：每个有字形 root × 每个构造
const totalPairs = glyphRoots.length * K;
const coordSet = new Set();
const idSet = new Set();
for (const r of glyphRoots) for (const c of S3B_CONSTRUCTIONS) {
  coordSet.add(r.s3a + ':' + c.index);
  idSet.add('composed:' + r.id + ':' + c.index);
}
const distinctCoords = coordSet.size;
const distinctIds = idSet.size;
// 理论上界 |Comp(C,Ω,d)| ≤ |C|·Σ_{i=0..d}(|Ω|·|C|^maxArity)^i（maxArity=2）
const maxArity = Math.max(...S3B_CONSTRUCTIONS.map((c) => c.arity));
let bound = 0; let term = 1;
for (let i = 0; i <= MAX_DEPTH; i += 1) { bound += term; term *= K * Math.pow(roots.length, maxArity); }
const out = {
  semanticApproval: false,
  roots: roots.length, glyphRoots: glyphRoots.length, glyphless: roots.length - glyphRoots.length,
  distinctS3a, constructions: K, maxDepth: MAX_DEPTH, maxArity,
  depth1: { totalPairs, distinctCoords, distinctIds, coordCollisionRate: +(1 - distinctCoords / totalPairs).toFixed(4), idCollisionRate: +(1 - distinctIds / totalPairs).toFixed(4) },
  argCollapse: '同 base+构造不同 args → 同 id 同坐标（args 未编码，结构性完全坍缩）',
  compSizeUpperBound: bound.toExponential(3),
  note: '坐标碰撞率＝1−distinctCoords/totalPairs；id 唯一但坐标非单射⇒字形渲染（公理①按坐标）对组合 entry 歧义。深度≤5 组合空间有限（T1）。',
};
console.log(JSON.stringify(out, null, 1));