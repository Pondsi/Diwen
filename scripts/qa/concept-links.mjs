// concept-links.mjs —— 未合并跨概念对的类型化链接表（round268，round263 §六.3 挂账项）。
//
//   node scripts/qa/concept-links.mjs [--conc=2]
//
// 依 CONCEPT-MERGE-DECISION §3「部分重叠一律类型化链接、不共享 ID」：对 M1-M4 未过线
// （含审计/终裁否决）的跨概念对，双族（mimo-v2.6-flash + lfm3-omni:2b）判定关系类型：
//   narrower-a（A 更细）/ narrower-b（B 更细）/ overlap（交叉）/ distinct（不同义）/ uncertain
// 双族同判才定型，否则 uncertain。产出 data/zh-concept-links.json（入库，semanticApproval=false）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const CONC = parseInt(arg('conc', '2'), 10);

const P = read('tmp/mimo-p1-work/concept-merge-proofs.json');
const skips = (P.proofs || []).filter((x) => x.verdict === 'skip' && x.conceptA != null);
console.log('未合并跨概念对:', skips.length);

const roots = new Map(read('data/roots.json').map((r) => [r.id, r]));
const refsByConcept = new Map();
for (const f of ['data/zh-sense-candidates-verified.json', 'data/zh-sense-candidates-bulk.json']) {
  for (const e of read(f).entries) for (const s of e.senses || []) {
    if (s.concept == null) continue;
    if (!refsByConcept.has(s.concept)) refsByConcept.set(s.concept, []);
    const arr = refsByConcept.get(s.concept);
    const id = e.surface + '#' + s.sense_key;
    if (!arr.some((x) => x.id === id)) arr.push({ id, def: s.definitionZh || '' });
  }
}
function defsOf(cid) {
  const r = roots.get(cid);
  const out = [];
  if (r && r.grounding && r.grounding.chainExcerpt) out.push(r.grounding.chainExcerpt);
  for (const x of (refsByConcept.get(cid) || [])) if (x.def && !out.includes(x.def)) out.push(x.def);
  return out;
}

// 裁判：mimo-v2.6-flash + qwen3:8b（lfm3-omni:2b 对批量 JSON 格式解析失败率过高，弃用并留档）。
// 链接表是关系标注（非合并裁定），票面原样记录在 links[].votes 供复核。
const mtxt = fs.readFileSync('C:/Users/p/.openclaw/workspace/大龙虾互动区/mimoapi.txt', 'utf8');
const MKEY = (mtxt.match(/[A-Za-z0-9_-]{20,}/) || [])[0];
const MBASE = ((mtxt.match(/https?:\/\/[^\s]+/) || [])[0] || 'https://api.xiaomimimo.com/v1').replace(/\/$/, '');
const JUDGES = [
  {
    label: 'mimo-v2.6-flash',
    call: async (prompt) => {
      const r = await fetch(MBASE + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MKEY },
        body: JSON.stringify({ model: 'mimo-v2.6-flash', temperature: 0.1, max_tokens: 1500, messages: [{ role: 'user', content: prompt }] }),
        signal: AbortSignal.timeout(120000),
      });
      const j = await r.json();
      return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    },
  },
  {
    label: 'qwen3:8b',
    call: async (prompt) => {
      const r = await fetch('http://localhost:11434/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'qwen3:8b', stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 1500 }, messages: [{ role: 'user', content: prompt }] }),
        signal: AbortSignal.timeout(180000),
      });
      const j = await r.json();
      return (j.message && j.message.content) || '';
    },
  },
];

const buildPrompt = (batch) => [
  '你是中文概念关系分类器。对每一对概念（同词的两个义项概念，A/B），判断二者关系类型：',
  'narrower-a = A 是 B 的更细特指（A ⊂ B）；narrower-b = B 是 A 的更细特指；overlap = 部分交叉；distinct = 彼此不同的义（相关但不是包含）。',
  '严格 JSON：{"results":[{"i":1,"relation":"narrower-a|narrower-b|overlap|distinct"}]}',
  '',
  ...batch.map((x, i) => {
    return `[${i + 1}] 词：${x.surface}（A=概念${x.conceptA}，B=概念${x.conceptB}）\n  A 定义：${x.defsA.join(' ｜ ')}\n  B 定义：${x.defsB.join(' ｜ ')}`;
  }),
].join('\n');

const parse = (t, chunk) => {
  const s = String(t || '');
  let p = null;
  try { p = JSON.parse(s); } catch { const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a >= 0 && b > a) { try { p = JSON.parse(s.slice(a, b + 1)); } catch { /* fall */ } } }
  if (!p || !Array.isArray(p.results)) return null;
  const out = {};
  const V = ['narrower-a', 'narrower-b', 'overlap', 'distinct'];
  for (const r of p.results) {
    const i = Number(String(r.i).replace(/[^0-9]/g, '')) - 1;
    if (i >= 0 && i < chunk.length && V.includes(r.relation)) out[chunk[i].key] = r.relation;
  }
  return Object.keys(out).length ? out : null;
};

const work = skips.map((x) => ({
  key: (x.surface || (roots.get(x.conceptA) || {}).lemma_zh || '?') + '@' + x.conceptA + '@' + x.conceptB,
  surface: x.surface || (roots.get(x.conceptA) || {}).lemma_zh || '(unknown)',
  conceptA: x.conceptA, conceptB: x.conceptB,
  defsA: defsOf(x.conceptA), defsB: defsOf(x.conceptB),
  notMerged: x.reason || '',
}));

const OUTP = path.join(ROOT, 'data/zh-concept-links.json');
const prev = fs.existsSync(OUTP) ? read('data/zh-concept-links.json') : { links: [] };
const doneKeys = new Set((prev.links || []).map((l) => l.surface + '@' + l.a + '@' + l.b));
const todo = work.filter((w) => !doneKeys.has(w.key));
console.log('待分类:', todo.length, '（已有', doneKeys.size, '）');

const votes = new Map(); // key -> {family: relation}
let i = 0;
const queue = [...todo];
async function worker() {
  while (queue.length) {
    const batch = queue.splice(0, 3);
    for (const j of JUDGES) {
      let got = null;
      for (let a = 0; a < 2 && !got; a++) {
        try { got = parse(await j.call(buildPrompt(batch)), batch); } catch { await new Promise((r) => setTimeout(r, 1200)); }
      }
      if (got) for (const [k, rel] of Object.entries(got)) {
        if (!votes.has(k)) votes.set(k, {});
        votes.get(k)[j.label] = rel;
      }
    }
    i += batch.length;
    if (i % 20 < 5) console.log('  进度', i + '/' + todo.length);
  }
}
await Promise.all(Array.from({ length: CONC }, worker));

const links = [...(prev.links || [])];
for (const w of todo) {
  const v = votes.get(w.key) || {};
  const vals = Object.values(v);
  const unanimous = vals.length === JUDGES.length && vals.every((r) => r === vals[0]);
  links.push({
    surface: w.surface, a: w.conceptA, b: w.conceptB,
    relation: unanimous ? vals[0] : 'uncertain',
    votes: v,
    notMerged: w.notMerged,
  });
}
const counts = {};
for (const l of links) counts[l.relation] = (counts[l.relation] || 0) + 1;
fs.writeFileSync(OUTP, JSON.stringify({
  format: 'diwen-concept-links/1',
  semanticApproval: false,
  role: '未合并跨概念对的类型化链接（CONCEPT-MERGE-DECISION §3：部分重叠类型化链接、不共享 ID；非合并裁定）',
  policy: '双族（mimo-v2.6-flash + qwen3:8b）同判才定型，否则 uncertain；链接只标注关系，不改任何 ID/词形/义项',
  ts: new Date().toISOString(),
  counts,
  links,
}, null, 1) + '\n');
console.log('关系分布:', JSON.stringify(counts), '→ data/zh-concept-links.json（', links.length, '条）');
