// concept-merge-m1-model.mjs —— M1 语义覆盖的模型判定（双族，round264）。
// 对 M2/M3/M4 过线但 M1 大语料未过的对子，逐引用问「是否被对侧某定义语义覆盖（同义/上位包容）」，
// 双族（gemma3:12b + qwen3:8b）都判覆盖才算覆盖。更新 concept-merge-proofs.json。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(ROOT, 'tmp', 'mimo-p1-work');
const PROOFS = path.join(TMP, 'concept-merge-proofs.json');
const P = JSON.parse(fs.readFileSync(PROOFS, 'utf8'));
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// 重建材料：proven refs
const refsByConcept = new Map();
for (const f of ['data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json']) {
  for (const e of read(f).entries) for (const s of e.senses || []) {
    if (s.concept == null) continue;
    if (!refsByConcept.has(s.concept)) refsByConcept.set(s.concept, []);
    const arr = refsByConcept.get(s.concept);
    const id = e.surface + '#' + s.sense_key;
    if (!arr.some((x) => x.id === id)) arr.push({ id, surface: e.surface, def: s.definitionZh || '' });
  }
}
const roots = new Map(read('data/roots.json').map((r) => [r.id, r]));
function refsOf(cid) {
  const r = roots.get(cid);
  const arr = [...(refsByConcept.get(cid) || [])];
  const anchor = r && r.grounding && r.grounding.chainExcerpt;
  if (anchor) arr.push({ id: 'self:' + r.lemma_zh, surface: r.lemma_zh, def: anchor });
  return arr;
}

const targets = P.proofs.filter((x) => x.verdict === 'skip' && /M1/.test(x.reason) && x.M2 && x.M2.pass && x.M3.pass && x.M4.pass);
console.log('待模型判定 M1 的对子:', targets.length);

const MODELS = ['gemma3:12b', 'qwen3:8b'];
const call = async (model, prompt) => {
  const r = await fetch('http://localhost:11434/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 1200 }, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(120000),
  });
  const j = await r.json();
  return (j.message && j.message.content) || '';
};
const parse = (t) => {
  const s = String(t || '');
  try { return JSON.parse(s); } catch { }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { } }
  return null;
};

const prompt = (defsFrom, defsTo) => [
  '你是中文定义语义覆盖判定器。判断「源定义」是否被「目标定义集」中某条覆盖：同义改写、上位包容（目标更宽但涵盖源义）都算覆盖；仅相关、部分交叉、粗细方向相反（目标更窄）不算。',
  '严格 JSON：{"results":[{"i":1,"covered":true|false,"by":编号或0,"relation":"synonym|hypernym|none"}]}',
  '',
  '目标定义集：',
  ...defsTo.map((d, k) => `  (${k + 1}) ${d}`),
  '源定义：',
  ...defsFrom.map((d, k) => `[${k + 1}] ${d}`),
].join('\n');

let fixed = 0;
for (const x of targets) {
  const refsA = refsOf(x.conceptA), refsB = refsOf(x.conceptB);
  const judge = async (from, to) => {
    // 双族都判覆盖才算
    const votes = new Map();
    for (const m of MODELS) {
      let p = null;
      for (let a = 0; a < 2 && !p; a++) { try { p = parse(await call(m, prompt(from.map((r) => r.def), to.map((r) => r.def)))); } catch { } }
      for (const r of (p && p.results) || []) {
        const i = Number(String(r.i).replace(/[^0-9]/g, '')) - 1;
        if (i >= 0 && i < from.length && r.covered === true) votes.set(i, (votes.get(i) || 0) + 1);
      }
    }
    return from.map((_, i) => (votes.get(i) || 0) >= 2);
  };
  const covA = await judge(refsA, refsB);
  const covB = await judge(refsB, refsA);
  const m1 = covA.every(Boolean) && covB.every(Boolean);
  x.M1.modelCoverA = refsA.map((r, i) => ({ ref: r.id, covered: covA[i] }));
  x.M1.modelCoverB = refsB.map((r, i) => ({ ref: r.id, covered: covB[i] }));
  if (m1) {
    x.verdict = 'merge';
    x.reason = 'M1-M4 全过（M1 经双族语义覆盖判定）';
    x.M1.pass = true;
    x.M1.method = 'model-coverage(gemma3+qwen3 双族一致)';
    fixed += 1;
  } else {
    x.M1.method = 'model-coverage 未全过';
    x.reason = x.reason.replace('M1', 'M1(模型判定)') ;
  }
  console.log(x.surface, x.conceptA + '→' + x.conceptB, m1 ? 'M1 ✓ 转 merge' : 'M1 ✗');
}
fs.writeFileSync(PROOFS, JSON.stringify(P, null, 1) + '\n');
P.mergeN = P.proofs.filter((x) => x.verdict === 'merge').length;
P.skipN = P.proofs.length - P.mergeN;
fs.writeFileSync(PROOFS, JSON.stringify(P, null, 1) + '\n');
console.log('模型判定后可合并:', P.mergeN, '（新增', fixed, '）｜跳过', P.skipN);
