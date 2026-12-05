// concept-merge-adjudicate.mjs —— 4 对审计分歧的终裁（round266）。
//
//   node scripts/qa/concept-merge-adjudicate.mjs [--apply]
//
// 背景：round265 独立复核里 4 对（尖利/脚本/出身/运营商）mimo 显式判「keep 未覆盖 drop」
// 而 lfm3 判覆盖——保守回滚。本轮用五裁判多数终裁：
//   mimo-v2.6-flash（Xiaomi）/ lfm3-omni:2b（Liquid）/ gemma3:12b（Google）/ qwen3:8b / qwen3.8-27b（Qwen）
// 多数（≥3 张有效票）判覆盖 → 改判 merge（--apply 时执行重合并）；否则维持回滚。
// 解析失败的票不计入多数分母。semanticApproval=false；重合并走恢复式 apply（幂等）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leaveOneOutEstimate, resolveWeights, binaryMajority } from './wmv-vote.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const APPLY = process.argv.includes('--apply');

const audit = read('tmp/concept-merge-audit.json');
const disputed = audit.rollbackRecommended;
console.log('待终裁:', disputed.map((d) => d.surface).join('、'));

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

const mtxt = fs.readFileSync('C:/Users/p/.openclaw/workspace/大龙虾互动区/mimoapi.txt', 'utf8');
const MKEY = (mtxt.match(/[A-Za-z0-9_-]{20,}/) || [])[0];
const MBASE = ((mtxt.match(/https?:\/\/[^\s]+/) || [])[0] || 'https://api.xiaomimimo.com/v1').replace(/\/$/, '');

const ollamaCall = (model) => async (prompt) => {
  const r = await fetch('http://localhost:11434/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 600 }, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(180000),
  });
  const j = await r.json();
  return (j.message && j.message.content) || '';
};
const JUDGES = [
  { label: 'mimo-v2.6-flash', call: async (prompt) => {
    const r = await fetch(MBASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MKEY },
      body: JSON.stringify({ model: 'mimo-v2.6-flash', temperature: 0.1, max_tokens: 600, messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(120000),
    });
    const j = await r.json();
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  } },
  { label: 'lfm3-omni:2b', call: ollamaCall('lfm3-omni:2b') },
  { label: 'gemma3:12b', call: ollamaCall('gemma3:12b') },
  { label: 'qwen3:8b', call: ollamaCall('qwen3:8b') },
  { label: 'qwen3.8-27b', call: ollamaCall('qwen3.8-27b:iq3-128K') },
];

const buildPrompt = (keepDefs, dropDefs, surface) => [
  '你是中文义项合并终裁判定器。合并把概念 B（旧）并入概念 A（新），请终裁：A 侧定义集是否完整覆盖 B 侧义涵？',
  'B 的每条定义都能被 A 某条同义或上位包容 → covered:true；B 含 A 没有的独立义涵（更窄特指/不同侧重点/额外用法）→ covered:false。',
  '严格 JSON：{"covered":true|false,"lost":"未覆盖义涵简述或空串"}',
  '',
  '词：' + surface,
  'A 侧（保留方）：', ...keepDefs.map((d, i) => `  (A${i + 1}) ${d}`),
  'B 侧（被并方）：', ...dropDefs.map((d, i) => `  (B${i + 1}) ${d}`),
].join('\n');

const parse = (t) => {
  const s = String(t || '');
  try { return JSON.parse(s); } catch { /* fall */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* fall */ } }
  return null;
};

const REAGG = process.argv.includes('--reaggregate'); // 不打模型，只用已有票面重算（round270 WMV 固化）
const verdicts = [];
if (REAGG) {
  const prev = read('tmp/concept-merge-adjudicate.json');
  for (const r of prev.verdicts || []) {
    verdicts.push({ surface: r.surface, keepId: r.keepId, dropId: r.dropId, votes: r.votes, valid: r.valid, yes: r.yes, decision: null });
  }
  console.log('--reaggregate：重算已有', verdicts.length, '条票面');
} else {
  for (const d of disputed) {
    const keepDefs = defsOf(d.keepId), dropDefs = defsOf(d.dropId);
    const votes = {};
    for (const j of JUDGES) {
      let p = null;
      for (let a = 0; a < 2 && !p; a++) { try { p = parse(await j.call(buildPrompt(keepDefs, dropDefs, d.surface))); } catch { await new Promise((r) => setTimeout(r, 1200)); } }
      votes[j.label] = p && typeof p.covered === 'boolean' ? { covered: p.covered, lost: String(p.lost || '').slice(0, 60) } : { covered: null };
    }
    const valid = Object.values(votes).filter((v) => v.covered !== null);
    const yes = valid.filter((v) => v.covered).length;
    verdicts.push({ surface: d.surface, keepId: d.keepId, dropId: d.dropId, votes, valid: valid.length, yes, decision: null });
  }
}

// WMV 加权多数（round270 固化，替换无权多数 yes>=3）：校准权重从全部二元票面估计，
// 未校准裁判用经验贝叶斯收缩（见 scripts/qa/wmv-vote.mjs）。无权结果一并披露。
const binItems = [];
function pushBin(id, votesRaw) {
  const votes = {};
  for (const [j, v] of Object.entries(votesRaw || {})) {
    const val = v && typeof v === 'object' ? v.covered : v;
    if (typeof val === 'boolean') votes[j] = val ? 1 : 0;
  }
  if (Object.keys(votes).length >= 2) binItems.push({ id, votes });
}
if (fs.existsSync(path.join(ROOT, 'tmp/concept-merge-audit.json'))) {
  for (const r of read('tmp/concept-merge-audit.json').results || []) pushBin('audit:' + (r.surface || ''), r.votes);
}
for (const v of verdicts) pushBin('adj:' + v.surface, v.votes);
const calibW = resolveWeights(leaveOneOutEstimate(binItems));
for (const v of verdicts) {
  const wv = binaryMajority(v.votes, calibW);
  const uv = binaryMajority(v.votes, new Map([...calibW.keys()].map((j) => [j, 1])));
  v.unweighted = uv ? 're-merge' : 'stay-rolled-back';
  v.decision = wv ? 're-merge' : 'stay-rolled-back';
  const valid = Object.values(v.votes).filter((x) => x && x.covered !== null && x.covered !== undefined);
  v.valid = valid.length;
  v.yes = valid.filter((x) => x.covered).length;
  console.log((wv ? '[re-merge]' : '[stay   ]'), v.surface, 'w=' + v.decision, 'u=' + v.unweighted, v.yes + '/' + v.valid,
    JSON.stringify(Object.fromEntries(Object.entries(v.votes).map(([k, x]) => [k, x && x.covered]))));
}

const out = { semanticApproval: false, role: '4 对审计分歧五裁判终裁（WMV 加权多数；round270 固化，无权结果并列披露）', judges: JUDGES.map((j) => j.label), weights: Object.fromEntries(calibW), generatedAt: new Date().toISOString(), verdicts };
fs.writeFileSync(path.join(ROOT, 'tmp/concept-merge-adjudicate.json'), JSON.stringify(out, null, 1) + '\n');
const remerge = verdicts.filter((v) => v.decision === 're-merge');
console.log('终裁：重合并', remerge.length, '｜维持回滚', verdicts.length - remerge.length);

if (APPLY && remerge.length) {
  // 改判 proofs → 清台账 → 幂等 apply（已合并的 43 对幂等无副作用，新增改判对执行合并）
  const proofsPath = path.join(ROOT, 'tmp/mimo-p1-work/concept-merge-proofs.json');
  const P = JSON.parse(fs.readFileSync(proofsPath, 'utf8'));
  const keys = new Set(remerge.map((v) => v.surface + '@' + v.keepId + '@' + v.dropId));
  let flipped = 0;
  for (const x of P.proofs) {
    const key = (x.surface || '') + '@' + x.keepId + '@' + x.dropId;
    if (x.verdict === 'skip' && x.auditOverride && keys.has(key)) {
      x.verdict = 'merge';
      x.reason = 'M1-M4 全过 + round266 五裁判终裁覆盖（多数≥3）';
      x.auditOverride = false;
      flipped += 1;
    }
  }
  if (flipped !== remerge.length) { console.error('改判数不符:', flipped, '≠', remerge.length); process.exit(1); }
  P.mergeN = P.proofs.filter((x) => x.verdict === 'merge').length;
  P.skipN = P.proofs.length - P.mergeN;
  fs.writeFileSync(proofsPath, JSON.stringify(P, null, 1) + '\n');
  if (fs.existsSync(path.join(ROOT, 'data/zh-concept-merged.json'))) fs.unlinkSync(path.join(ROOT, 'data/zh-concept-merged.json'));
  console.log('proofs 改判', flipped, '对；台账已清；下一步: node scripts/qa/concept-merge-m1m4.mjs apply');
}
