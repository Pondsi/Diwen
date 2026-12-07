// semantic-drift.mjs —— 跨版本语义漂移度量与锚点收敛（round273 P3，genesis-scope 思路）。
//
//   node scripts/qa/semantic-drift.mjs [--from=<ref>] [--to=<ref|WORK>] [--json]
//
// 数学（docs/RESEARCH-ROUND273-EXTERNAL.md §4.3）：
//   D(A,B) = 1 − |A∩B| / |A∪B|（Jaccard 距离，是度量；凸组合仍是度量）
//   一阶松弛 dD/dt = −κ(D−D*) ⇒ 半衰期 t½ = ln2/κ，达容差 δ 的版本数 T = (1/κ)ln(D₀/δ)
//   锚点定理：冻结锚点两版本逐字节相同 ⇒ D_A = 0 ⇒ D* = 0 ⇒ 漂移单调趋零
//
// 只读：用 git show 取历史版本，不写任何数据文件。默认 from=HEAD~1、to=WORK（工作区）。
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const argOf = (k, d) => {
  const hit = argv.find((a) => a.startsWith('--' + k + '='));
  return hit ? hit.split('=').slice(1).join('=') : d;
};
const FROM = argOf('from', 'HEAD~1');
const TO = argOf('to', 'WORK');
const AS_JSON = argv.includes('--json');

const readAt = (ref, relPath) => {
  try {
    if (ref === 'WORK') return fs.existsSync(relPath) ? fs.readFileSync(relPath, 'utf8') : null;
    return execFileSync('git', ['show', `${ref}:${relPath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
};

const parse = (txt) => { try { return txt ? JSON.parse(txt) : null; } catch { return null; } };

// 语义集合：链接表用「surface@a@b:relation」，合并台账用「dropId→keepId」
function linkSet(doc) {
  const s = new Set();
  for (const l of (doc && doc.links) || []) s.add(`${l.surface}@${l.a}@${l.b}:${l.relation}`);
  return s;
}
function mergeSet(doc) {
  const s = new Set();
  for (const m of (doc && (doc.merged || doc.pairs)) || []) s.add(`${m.dropId}->${m.keepId}`);
  return s;
}
const jaccard = (A, B) => {
  if (!A.size && !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter += 1;
  const union = A.size + B.size - inter;
  return union ? 1 - inter / union : 0;
};

const ANCHORS = ['data/zh-sense-gold-holdout.json', 'data/zh-sense-gold-draft.json', 'data/realdomain/gold_A.json', 'data/realdomain/gold_C.json'];

const linksA = linkSet(parse(readAt(FROM, 'data/zh-concept-links.json')));
const linksB = linkSet(parse(readAt(TO, 'data/zh-concept-links.json')));
const mergedA = mergeSet(parse(readAt(FROM, 'data/zh-concept-merged.json')));
const mergedB = mergeSet(parse(readAt(TO, 'data/zh-concept-merged.json')));

const dLinks = jaccard(linksA, linksB);
const dMerged = jaccard(mergedA, mergedB);

// 锚点：逐字节比对；任一漂移都是硬失败（锚点必须冻结）
// 行尾归一化：git show 给 LF、Windows 工作区是 CRLF；byte 不等不代表语义漂移。
// 只归一化行尾，不动其他空白——真正的语义改动仍会被抓到。
const norm = (t) => (t == null ? t : String(t).replace(/\r\n/g, '\n'));
const anchorRows = ANCHORS.map((f) => {
  const a = norm(readAt(FROM, f)), c = norm(readAt(TO, f));
  const present = a != null && c != null;
  return { file: f, present, identical: present ? a === c : null };
});
const anchorDrift = anchorRows.some((r) => r.present && r.identical === false);

// 权重：链接表是语义层主档（0.7），合并台账是身份层（0.3）
const D = 0.7 * dLinks + 0.3 * dMerged;

// κ 需求表：要把 D₀ 的漂移在 N 个版本内压到 δ，需要 κ
const kappaFor = (d0, n, delta) => (d0 <= delta ? null : Math.log(d0 / delta) / n);
const targets = [1, 2, 5, 10].map((n) => ({ versions: n, delta: 0.01, kappa: kappaFor(D, n, 0.01) }));

const out = {
  semanticApproval: false,
  role: '跨版本语义漂移度量（Jaccard 度量 + 锚点收敛；只读）',
  from: FROM, to: TO,
  links: { from: linksA.size, to: linksB.size, drift: Math.round(dLinks * 1000) / 1000 },
  merged: { from: mergedA.size, to: mergedB.size, drift: Math.round(dMerged * 1000) / 1000 },
  weightedDrift: Math.round(D * 1000) / 1000,
  weights: { links: 0.7, merged: 0.3 },
  anchors: anchorRows,
  anchorHardFail: anchorDrift,
  kappaRequired: targets,
  note: 'D 是度量（非负/对称/三角不等式）；凸组合仍是度量。锚点逐字节相同 ⇒ D_A=0 ⇒ 平衡点归零 ⇒ 漂移单调趋零。',
};

if (AS_JSON) {
  console.log(JSON.stringify(out, null, 1));
} else {
  console.log('== 语义漂移（' + FROM + ' → ' + TO + '）==');
  console.log('链接表  :', linksA.size, '→', linksB.size, '｜D =', out.links.drift);
  console.log('合并台账:', mergedA.size, '→', mergedB.size, '｜D =', out.merged.drift);
  console.log('加权漂移 D =', out.weightedDrift, '（0.7 链接 + 0.3 台账）');
  console.log('锚点:', anchorRows.map((r) => r.file + '=' + (r.present ? (r.identical ? 'identical' : 'DRIFT') : 'n/a')).join(' '));
  if (anchorDrift) console.log('锚点硬失败：冻结数据被改动（必须回滚）');
  console.log('κ 需求（把 D 在 N 版内压到 0.01）:', targets.map((t) => 'N=' + t.versions + '→κ=' + (t.kappa == null ? '已达标' : t.kappa.toFixed(3))).join(' '));
}
fs.writeFileSync('tmp/semantic-drift-273.json', JSON.stringify(out, null, 1) + '\n');
if (!AS_JSON) console.log('已写 tmp/semantic-drift-273.json');
