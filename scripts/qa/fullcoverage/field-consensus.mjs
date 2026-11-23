// 语义场跨家族共识（方案 C）：仅当本地 35B 与云端 mimo 两家族的粗标签（经 FIELD_MAP 后）一致时写场。
// 不一致/任一为 abstract → 保持 abstract1（诚实标记为"未验证场"），并输出比例供 KPI/文档引用。
// 用法：node field-consensus.mjs [--apply]
import { readJsonRetry } from './safe-io.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateLexicon } from '../../../src/lexicon/index.js';
import { toYaml, toOwl } from '../../../src/lexicon/export.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const T = (p) => path.join(ROOT, 'tmp/fullcoverage', p);
const APPLY = process.argv.includes('--apply');
const argOf = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const FIELD_MAP = { tech: 'technology', technology: 'technology', food: 'food2', emotion: 'emotion2', social: 'social', body: 'health2', health: 'health2', nature: 'space', abstract: 'abstract1', education: 'education', commerce: 'commerce', transport: 'city', city: 'city', media: 'media2', speech: 'speech', perception: 'perception', time: 'time', space: 'space', quantity: 'quantity', evaluation: 'evaluation', governance: 'governance', office: 'office', everyday: 'everyday2a', family: 'social', animal: 'animal3', plant: 'plant1' };
const roots = readJsonRetry(D('roots.json'));
// Windows 瞬时写锁重试（与 merge 同源防护；EBUSY/EPERM/UNKNOWN）
function writeRetry(fp, data) {
  for (let i = 1; ; i++) {
    try { fs.writeFileSync(fp, data); return; }
    catch (e) {
      if (i >= 6) throw e;
      console.log('WRITE RETRY', path.basename(fp), String(e.code || ''), 'attempt', i);
      const t = Date.now(); while (Date.now() - t < 1200 * i) { /* 退避 */ }
    }
  }
}
const dw = new Set(Object.keys(readJsonRetry(T('drafts-mapull.json')).results));
const collapsed = roots.filter((r) => r.field === 'abstract1' && dw.has(r.lemma_zh));
const A = JSON.parse(fs.readFileSync(T('field-map.json'), 'utf8'));
const B = JSON.parse(fs.readFileSync(T('field-map-mimo.json'), 'utf8'));
// 第三家族（可选）：--third=field-map-ds.json（DeepSeek flash）。提供时按 2-of-3 多数裁决（含原本两家族不一致者）。
const C = argOf('third', null) ? JSON.parse(fs.readFileSync(T(argOf('third')), 'utf8')) : null;
const byId = new Map(roots.map((r) => [r.id, r]));
const plan = new Map();
let both = 0, agreeNonAbs = 0, bothAbstract = 0, majority3 = 0, noMajority = 0;
const map = (x) => (x ? FIELD_MAP[x] || 'abstract1' : null);
for (const c of collapsed) {
  const w = c.lemma_zh, a = map(A[w]), b = map(B[w]), d = C ? map(C[w]) : null;
  if (!a || !b) continue;
  both++;
  if (a === b) {
    if (a === 'abstract1') { bothAbstract++; continue; }
    agreeNonAbs++; plan.set(c.id, a); continue;
  }
  if (!C) continue;
  const votes = [a, b, d].filter(Boolean);
  const tally = new Map(); for (const v of votes) tally.set(v, (tally.get(v) || 0) + 1);
  const top = [...tally].sort((x, y) => y[1] - x[1])[0];
  if (top && top[1] >= 2 && top[0] !== 'abstract1') { majority3++; plan.set(c.id, top[0]); }
  else if (top && top[1] >= 2) bothAbstract++;
  else noMajority++;
}
const dist = new Map(); for (const f of plan.values()) dist.set(f, (dist.get(f) || 0) + 1);
const a1n = roots.filter((r) => r.field === 'abstract1').length;
console.log(JSON.stringify({
  collapsed: collapsed.length, bothLabeled: both, pairConsensus: agreeNonAbs, majority3, noMajority, consensusAbstract: bothAbstract,
  totalToAssign: plan.size, abstract1Before: a1n, abstract1After: a1n - plan.size,
  abstract1ShareAfter: ((a1n - plan.size) / roots.length).toFixed(3),
}, null, 1));
console.log('去向 top12:', [...dist].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([k, v]) => k + '=' + v).join(', '));
// 分层统计：策展期新增、仅有单家族标签的概念，与第三家族（--second=field-map-ds2.json）的一致比例
const second = argOf('second', null);
if (second) {
  const S = JSON.parse(fs.readFileSync(T(second), 'utf8'));
  let n = 0, agree = 0;
  for (const r of roots) {
    if (r.field === 'abstract1' || !dw.has(r.lemma_zh) || r.lemma_zh in A) continue;
    const s = S[r.lemma_zh]; if (!s) continue;
    n++; if ((FIELD_MAP[s] || 'abstract1') === r.field) agree++;
  }
  console.log('单家族新增概念 T2 交叉核对: 可比', n, '与第三家族一致', n ? (agree / n).toFixed(3) : 'n/a', '（一致者可视作 T1，不一致者保持单家族标注并计入未验证统计）');
}
if (!APPLY) { console.log('DRY（未写盘）；加 --apply 生效'); process.exit(0); }
for (const [id, f] of plan) byId.get(id).field = f;
const { valid, errors } = validateLexicon(roots);
if (!valid) { console.error('validate 失败，中止', errors.slice(0, 5)); process.exit(1); }
const nf = new Map(); for (const r of roots) nf.set(r.field, (nf.get(r.field) || 0) + 1);
if (nf.size !== 194) { console.error('字段数变化，中止'); process.exit(1); }
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const bak = path.join(ROOT, 'data', '_field-consensus-backup-' + stamp);
fs.mkdirSync(bak, { recursive: true });
const buf = fs.readFileSync(D('roots.json'));
fs.writeFileSync(path.join(bak, 'roots.json'), buf);
fs.writeFileSync(path.join(bak, 'SHA256.json'), JSON.stringify({ 'roots.json': crypto.createHash('sha256').update(buf).digest('hex') }, null, 2));
writeRetry(D('roots.json'), JSON.stringify(roots, null, 1) + '\n');
writeRetry(D('roots.yaml'), toYaml(roots));
writeRetry(D('diwen-ontology.owl'), toOwl(roots));
writeRetry(T('field-consensus-ids.json'), JSON.stringify([...plan.keys()]));
console.log('已写 roots/yaml/owl | 备份', bak, '| 改场', plan.size, '| abstract1 →', nf.get('abstract1'));
