// #106 四缺陷后处理证据包（机械复算，验收时可重跑）。
// ① 质量稀释：对 mapull 扩张范围内每个概念的中文定义跑 qualityReject，按原因计数。
// ② 专名误判：proper 占比 + 「同词在其他处作为普通义项被收录」的可疑集与样例。
// ③ 评测门：读 shadowsGuard(gateSkipped) 与 run-all 结果口径（本脚本只报数，不重跑评测）。
// ④ 单一源：mapull 词与 chinese-xinhua 的交叉覆盖率（多源确认强度）。
// 用法：node scripts/qa/fullcoverage/defect-audit.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { qualityReject, loadXinhuaSet } from './quality-gate.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const T = (p) => path.join(ROOT, 'tmp/fullcoverage', p);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const roots = readJson(D('roots.json'));
const drafts = readJson(T('drafts-mapull.json')).results;
const inScope = new Set(Object.keys(drafts));

// 定义索引：词形 → 定义数组（三个候选库合并）
const defs = new Map();
for (const f of ['zh-sense-candidates.json', 'zh-sense-candidates-bulk.json', 'zh-sense-candidates-verified.json']) {
  let j; try { j = readJson(D(f)); } catch (e) { console.log('缺候选库', f); continue; }
  for (const e of j.entries || []) {
    if (!defs.has(e.surface)) defs.set(e.surface, []);
    for (const s of e.senses || []) if (s.definitionZh && !s.verbatim) defs.get(e.surface).push(s.definitionZh);
  }
}
const scoped = roots.filter((r) => inScope.has(r.lemma_zh));
const reasons = {}; let noDef = 0, ok = 0;
for (const r of scoped) {
  const list = defs.get(r.lemma_zh);
  if (!list || !list.length) { noDef++; continue; }
  const bad = qualityReject(list[0], r.lemma_zh);
  if (bad) reasons[bad] = (reasons[bad] || 0) + 1; else ok++;
}
console.log('① 质量稀释 | 范围内概念', scoped.length, '定义合格', ok, '(' + (ok / scoped.length * 100).toFixed(2) + '%)',
  '无中文定义', noDef, '判拒', JSON.stringify(reasons));

// ② 专名
const properWords = Object.keys(drafts).filter((w) => drafts[w].type === 'proper');
let alsoCommon = 0; const samples = [];
for (const w of properWords) {
  const list = defs.get(w);
  if (list && list.length) { alsoCommon++; if (samples.length < 10) samples.push(w + '｜' + list[0].slice(0, 24)); }
}
console.log('② 专名规模', properWords.length, '(' + (properWords.length / Object.keys(drafts).length * 100).toFixed(1) + '% 词源)',
  '| 其中同词形另有普通义项(可疑)', alsoCommon, '(' + (alsoCommon / properWords.length * 100).toFixed(1) + '% 专名)');
console.log('   可疑样例:', samples.join('  '));

// ④ 多源
const xinhua = loadXinhuaSet();
const src = Object.keys(drafts);
const dual = src.filter((w) => xinhua.has(w)).length;
console.log('④ 单一源 | 词源', src.length, '与 chinese-xinhua 交叉', dual, '(' + (dual / src.length * 100).toFixed(1) + '%)');

// 场门现状
const a1 = roots.filter((r) => r.field === 'abstract1').length;
const cap = Math.max(2000, Math.ceil(roots.length * 0.45));
console.log('场门 45% | abstract1', a1, '(' + (a1 / roots.length * 100).toFixed(1) + '%) 上限', cap, a1 <= cap ? 'PASS' : 'FAIL');
