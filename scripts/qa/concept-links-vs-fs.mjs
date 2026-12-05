// concept-links-vs-fs.mjs —— 五裁判定型结果与 Fellegi-Sunter 证据分的一致性分析（round270）。
//
//   node scripts/qa/concept-links-vs-fs.mjs
//
// 只读分析：定型对的 W 符号与 5-judge 关系是否同向（overlap/narrower 记「有合并证据」侧，
// distinct 记无）；仍 uncertain 的对按 W 排序给人工优先级。不改任何数据。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const links = read('data/zh-concept-links.json').links || [];
const fsScore = fs.existsSync(path.join(ROOT, 'tmp/concept-merge-fs-score.json'))
  ? read('tmp/concept-merge-fs-score.json') : null;
if (!fsScore) { console.error('缺 tmp/concept-merge-fs-score.json，先跑 concept-merge-fs-score.mjs'); process.exit(1); }

// F-S 分按 surface@a@b 对齐（uncertainRanked 覆盖全部 132 个待定型对）
const wByKey = new Map();
for (const r of fsScore.uncertainRanked || []) {
  const k = (r.surface || '') + '@' + (r.a ?? r.conceptA) + '@' + (r.b ?? r.conceptB);
  if (typeof r.W === 'number') wByKey.set(k, r.W);
}
console.log('F-S 分覆盖', wByKey.size, '对');

let concordant = 0, discordant = 0, noScore = 0;
const still = [];
for (const l of links) {
  const k = l.surface + '@' + l.a + '@' + l.b;
  const w = wByKey.get(k);
  const typed = l.relation !== 'uncertain';
  const mergeEvidence = l.relation === 'overlap' || l.relation === 'narrower-a' || l.relation === 'narrower-b';
  if (!typed) {
    still.push({ surface: l.surface, a: l.a, b: l.b, w, valid: (l.adjudicated && l.adjudicated.valid) || 0, votes: l.votes });
    continue;
  }
  if (w == null) { noScore += 1; continue; }
  const fsSaysMerge = w > 0;
  if (fsSaysMerge === mergeEvidence) concordant += 1; else discordant += 1;
}
console.log('定型对 F-S 同向', concordant, '｜反向', discordant, '｜无分', noScore);
still.sort((a, b) => (b.w ?? -99) - (a.w ?? -99));
console.log('仍 uncertain', still.length, '；W 最高的 8 对（人工优先级）:');
for (const s of still.slice(0, 8)) console.log('  ', s.surface, 'W=' + (s.w ?? 'n/a'), 'valid=' + s.valid);
const out = {
  semanticApproval: false,
  role: '五裁判定型 × F-S 证据分一致性（只读分析）',
  concordant, discordant, noScore,
  stillUncertain: still.length,
  stillTop: still.slice(0, 20),
};
fs.writeFileSync(path.join(ROOT, 'tmp/concept-links-vs-fs.json'), JSON.stringify(out, null, 1) + '\n');
console.log('已写 tmp/concept-links-vs-fs.json');
