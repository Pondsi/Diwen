// concept-links-adjudicate.mjs —— 链接表 uncertain 对的五裁判定型（round270，补上 round268 双族分歧后的终裁层）。
//
//   node scripts/qa/concept-links-adjudicate.mjs [--apply] [--conc=1] [--limit=N]
//
// 背景：round268 双族（mimo-v2.6-flash + qwen3:8b）同判才定型，132 对分歧如实 uncertain。
// 2 族平局不该用「二元任务校准权重」破平（跨任务迁移不可靠——mimo 权重略高会吞掉全部
// 平局，见 tmp/judge-wmv.json 多类回放留档）。正确做法是终裁层补票：五裁判
// （mimo-v2.6-flash / lfm3-omni:2b / gemma3:12b / qwen3:8b / qwen3.8-27b）按同一
// 关系分类法投票，classMajority 加权计票（wmv-vote.mjs），无权结果并列披露。
// 仍不过半/平局 → 维持 uncertain（诚实悬置）。--apply 写回 data/zh-concept-links.json
// （先备份+SHA256）。semanticApproval=false；只标注关系，不改 ID/词形/义项。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { leaveOneOutEstimate, resolveWeights, classMajority } from './wmv-vote.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8'));
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const APPLY = process.argv.includes('--apply');
const LIMIT = parseInt(arg('limit', '0'), 10) || 0;
const CLASSES = ['narrower-a', 'narrower-b', 'overlap', 'distinct'];
const OUTP = path.join(ROOT, 'data/zh-concept-links.json');
const WORK = path.join(ROOT, 'tmp', 'concept-links-adjudicate.json');

// —— 裁判面板（与 concept-merge-adjudicate.mjs 同一五裁判）——
const mtxt = fs.readFileSync('C:/Users/p/.openclaw/workspace/大龙虾互动区/mimoapi.txt', 'utf8');
const MKEY = (mtxt.match(/[A-Za-z0-9_-]{20,}/) || [])[0];
const MBASE = ((mtxt.match(/https?:\/\/[^\s]+/) || [])[0] || 'https://api.xiaomimimo.com/v1').replace(/\/$/, '');
const ollamaCall = (model) => async (prompt) => {
  const r = await fetch('http://localhost:11434/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 800 }, messages: [{ role: 'user', content: prompt }] }),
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
      body: JSON.stringify({ model: 'mimo-v2.6-flash', temperature: 0.1, max_tokens: 800, messages: [{ role: 'user', content: prompt }] }),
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

// —— 上下文：概念定义（与 concept-links.mjs 同源）——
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

const linksDoc = read('data/zh-concept-links.json');
const targets = [];
for (const l of linksDoc.links || []) {
  if (l.relation !== 'uncertain') continue;
  targets.push({
    key: l.surface + '@' + l.a + '@' + l.b,
    surface: l.surface, a: l.a, b: l.b,
    prevVotes: l.votes || {}, notMerged: l.notMerged || '',
    defsA: defsOf(l.a), defsB: defsOf(l.b),
  });
}
if (LIMIT) targets.length = Math.min(targets.length, LIMIT);
console.log('uncertain 待定型:', targets.length, '（表内共', (linksDoc.links || []).length, '条）');

// —— 断点续跑：已收集的面板票 ——
const work = fs.existsSync(WORK) ? read(WORK) : { semanticApproval: false, role: '五裁判关系定型工作稿（断点续跑）', ts: new Date().toISOString(), panel: {}, votes: {} };
if (!work.votes) work.votes = {};
if (!work.panel) work.panel = {};
const buildPrompt = (batch) => [
  '你是中文概念关系分类器。对每一对概念（同词的两个义项概念，A/B），判断二者关系类型：',
  'narrower-a = A 是 B 的更细特指（A ⊂ B）；narrower-b = B 是 A 的更细特指；overlap = 部分交叉；distinct = 彼此不同的义（相关但不是包含）。',
  '严格 JSON：{"results":[{"i":1,"relation":"narrower-a|narrower-b|overlap|distinct"}]}',
  '',
  ...batch.map((x, i) => `[${i + 1}] 词：${x.surface}（A=概念${x.a}，B=概念${x.b}）\n  A 定义：${x.defsA.join(' ｜ ') || '（无）'}\n  B 定义：${x.defsB.join(' ｜ ') || '（无）'}`),
].join('\n');
const parse = (t, chunk) => {
  const s = String(t || '');
  let p = null;
  try { p = JSON.parse(s); } catch { const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a >= 0 && b > a) { try { p = JSON.parse(s.slice(a, b + 1)); } catch { /* fall */ } } }
  if (!p || !Array.isArray(p.results)) return null;
  const out = {};
  for (const r of p.results) {
    const i = Number(String(r.i).replace(/[^0-9]/g, '')) - 1;
    if (i >= 0 && i < chunk.length && CLASSES.includes(r.relation)) out[chunk[i].key] = r.relation;
  }
  return Object.keys(out).length ? out : null;
};

// 收集面板票：逐裁判逐批（本地 Ollama 不并发；批大小 2 保小模型 JSON 可解析）
const BATCH = 2;
for (const j of JUDGES) {
  const todo = targets.filter((t) => !(work.votes[t.key] && work.votes[t.key][j.label]));
  if (!todo.length) { console.log(j.label, '：票面已齐'); continue; }
  console.log(j.label, '：待投', todo.length, '对');
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    let got = null;
    for (let a = 0; a < 2 && !got; a++) {
      try { got = parse(await j.call(buildPrompt(batch)), batch); } catch { await new Promise((r) => setTimeout(r, 1500)); }
    }
    if (got) {
      for (const [k, rel] of Object.entries(got)) {
        if (!work.votes[k]) work.votes[k] = {};
        work.votes[k][j.label] = rel;
      }
    } else {
      for (const t of batch) {
        if (!work.votes[t.key]) work.votes[t.key] = {};
        work.votes[t.key][j.label] = null; // 解析失败显式记 null，不计入分母
      }
    }
    work.ts = new Date().toISOString();
    fs.writeFileSync(WORK, JSON.stringify(work, null, 1) + '\n');
    if (i % 10 < BATCH) console.log('  ', j.label, '进度', Math.min(i + BATCH, todo.length) + '/' + todo.length);
  }
}

// —— 聚合：两级定型（round270 决策规则，跨任务权重不破平）——
//   tier1 majority3：同一关系类 ≥3 张有效票（与 round266 终裁「多数≥3」同协议）；
//   tier2 plurality+FS：唯一众数 + F-S 证据分符号同轴（W>0.5 ↔ 非 distinct；
//     W<-0.5 ↔ distinct；|W|≤0.5 弱分不借力）。二元校准权重只做敏感度披露，
//     不作主判据——迁移标注关系类不可靠（56/132 会因权重强决，见 tmp/judge-wmv.json）。
//   其余维持 uncertain（票面 + W 全披露，人工队列见 concept-links-vs-fs.mjs）。
const binItems = [];
for (const [file] of [['tmp/concept-merge-audit.json'], ['tmp/concept-merge-adjudicate.json']]) {
  if (!fs.existsSync(path.join(ROOT, file))) continue;
  for (const r of read(file).results || read(file).verdicts || []) {
    const votes = {};
    for (const [j, v] of Object.entries(r.votes || {})) {
      const val = v && typeof v === 'object' ? v.covered : v;
      if (typeof val === 'boolean') votes[j] = val ? 1 : 0;
    }
    if (Object.keys(votes).length >= 2) binItems.push({ id: r.surface || '', votes });
  }
}
const calibW = resolveWeights(leaveOneOutEstimate(binItems));
const fsScore = fs.existsSync(path.join(ROOT, 'tmp/concept-merge-fs-score.json')) ? read('tmp/concept-merge-fs-score.json') : null;
const wByKey = new Map();
for (const r of (fsScore && fsScore.uncertainRanked) || []) {
  wByKey.set((r.surface || '') + '@' + (r.a ?? r.conceptA) + '@' + (r.b ?? r.conceptB), r.W);
}
const panelVotes = JUDGES.map((j) => j.label);
const results = [];
for (const t of targets) {
  const v = {};
  for (const j of panelVotes) {
    const x = work.votes[t.key] && work.votes[t.key][j];
    if (x && CLASSES.includes(x)) v[j] = x;
  }
  const uv = classMajority(v, new Map(panelVotes.map((j) => [j, 1])), CLASSES);
  const wv = classMajority(v, calibW, CLASSES);
  const valid = Object.keys(v).length;
  const counts = {};
  for (const x of Object.values(v)) counts[x] = (counts[x] || 0) + 1;
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const best = sorted[0] || ['tie', 0];
  const second = sorted[1] || ['tie', 0];
  const w = wByKey.get(t.key);
  let relation = 'uncertain', tier = 'none';
  if (valid >= 3 && best[1] >= 3) {
    relation = best[0]; tier = 'majority3';
  } else if (valid >= 3 && best[1] > second[1] && w != null) {
    const fsMerge = w > 0.5, fsDistinct = w < -0.5;
    const sideMerge = best[0] !== 'distinct';
    if ((sideMerge && fsMerge) || (!sideMerge && fsDistinct)) {
      relation = best[0]; tier = 'plurality+FS';
    }
  }
  results.push({
    key: t.key, surface: t.surface, a: t.a, b: t.b,
    panel: v, valid, W: w ?? null,
    unweighted: uv, weightedSensitivity: wv,
    relation, tier,
  });
}
const typed = results.filter((r) => r.relation !== 'uncertain');
const still = results.filter((r) => r.relation === 'uncertain');
const tierCounts = {};
for (const r of typed) tierCounts[r.tier] = (tierCounts[r.tier] || 0) + 1;
console.log('定型', typed.length, JSON.stringify(tierCounts), '｜维持 uncertain', still.length, '｜加权敏感度相异', results.filter((r) => r.unweighted !== r.weightedSensitivity).length);

if (APPLY) {
  // 备份 + SHA256（数据变更纪律）
  const bakDir = path.join(ROOT, 'tmp', 'mimo-p1-work', 'backup');
  fs.mkdirSync(bakDir, { recursive: true });
  const bak = path.join(bakDir, 'zh-concept-links.json.' + Date.now() + '.bak');
  fs.copyFileSync(OUTP, bak);
  const sha = crypto.createHash('sha256').update(fs.readFileSync(OUTP)).digest('hex');
  fs.writeFileSync(bak + '.sha256', sha + '  ' + path.basename(bak) + '\n');
  console.log('备份:', bak, 'sha256=' + sha.slice(0, 16) + '…');

  const byKey = new Map(results.map((r) => [r.key, r]));
  const links = (linksDoc.links || []).map((l) => {
    const key = l.surface + '@' + l.a + '@' + l.b;
    const r = byKey.get(key);
    if (!r) return l;
    return {
      ...l,
      relation: r.relation,
      votes: { ...l.votes, ...r.panel },
      adjudicated: {
        panel: '5-judge',
        tier: r.tier,
        method: r.tier === 'majority3' ? '≥3 票同向' : r.tier === 'plurality+FS' ? '唯一众数+F-S 符号同轴' : 'still-uncertain',
        valid: r.valid, W: r.W,
        unweighted: r.unweighted, weightedSensitivity: r.weightedSensitivity,
      },
    };
  });
  const counts = {};
  for (const l of links) counts[l.relation] = (counts[l.relation] || 0) + 1;
  fs.writeFileSync(OUTP, JSON.stringify({
    ...linksDoc,
    policy: '双族（mimo-v2.6-flash + qwen3:8b）同判才定型；分歧对经五裁判终裁：tier1 同类 ≥3 票定型，tier2 唯一众数+F-S 符号同轴定型；其余 uncertain（二元校准权重只作敏感度披露，不破关系类平局）。链接只标注关系，不改任何 ID/词形/义项',
    ts: new Date().toISOString(),
    counts,
    links,
  }, null, 1) + '\n');
  console.log('关系分布:', JSON.stringify(counts), '→ data/zh-concept-links.json');
} else {
  console.log('（未 --apply，未写 data/zh-concept-links.json；工作稿 tmp/concept-links-adjudicate.json）');
}
fs.writeFileSync(WORK, JSON.stringify({ ...work, summary: { typed: typed.length, still: still.length, results } }, null, 1) + '\n');
