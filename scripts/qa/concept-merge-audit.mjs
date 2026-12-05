// concept-merge-audit.mjs —— 合并事后独立复核（round265）。
//
//   node scripts/qa/concept-merge-audit.mjs [--out=tmp/concept-merge-audit.json]
//
// 对 data/zh-concept-merged.json 的每一对合并，用**未参与判定的两个家族**
// （mimo-v2.6-flash + d3:4b；原 M1 判定是 gemma3+qwen3）独立复核：
// 「keep 侧定义集是否完整覆盖 drop 侧义涵（合并不丢义）」。
// 双族一致判覆盖才算复核通过；任一族判不覆盖 → 该对列入 rollback 建议（不动数据，只出报告）。
// 同时导出合并台账 CSV 供人工复核。semanticApproval=false。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const OUT = path.join(ROOT, arg('out', 'tmp/concept-merge-audit.json'));
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const ledger = read('data/zh-concept-merged.json');
const merges = ledger.merged || [];
console.log('待复核合并对:', merges.length);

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
  for (const x of (refsByConcept.get(cid) || [])) if (!out.includes(x.def) && x.def) out.push(x.def);
  return out;
}

// 两个独立家族：mimo-v2.6-flash（云，Xiaomi）+ lfm3-omni:2b（本地，Liquid AI）。
// 均未参与原 M1 判定（那是 gemma3+qwen3）。d3:4b/clef 经实测不支持 chat，弃用。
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
        body: JSON.stringify({ model: 'mimo-v2.6-flash', temperature: 0.1, max_tokens: 1000, messages: [{ role: 'user', content: prompt }] }),
        signal: AbortSignal.timeout(120000),
      });
      const j = await r.json();
      return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    },
  },
  {
    label: 'lfm3-omni:2b',
    call: async (prompt) => {
      const r = await fetch('http://localhost:11434/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'lfm3-omni:2b', stream: false, think: false, format: 'json', options: { temperature: 0.1, num_predict: 800 }, messages: [{ role: 'user', content: prompt }] }),
        signal: AbortSignal.timeout(180000),
      });
      const j = await r.json();
      return (j.message && j.message.content) || '';
    },
  },
];

const buildPrompt = (keepDefs, dropDefs, surface) => [
  '你是中文义项合并复核器。合并把概念 B（旧）并入概念 A（新），问：A 侧定义集是否**完整覆盖** B 侧的义涵？',
  '判断口径：B 的每条定义都能被 A 的某条定义同义或上位包容 → 覆盖；若 B 含 A 没有的独立义涵（更窄的特指、不同侧重点、额外用法），则不覆盖。',
  '严格 JSON：{"covered":true|false,"lost":"若有未覆盖义涵，用纯中文简述；否则空串"}',
  '',
  '词：' + surface,
  'A 侧（保留方）定义集：',
  ...keepDefs.map((d, i) => `  (A${i + 1}) ${d}`),
  'B 侧（被并方）定义集：',
  ...dropDefs.map((d, i) => `  (B${i + 1}) ${d}`),
].join('\n');

const parse = (t) => {
  const s = String(t || '');
  try { return JSON.parse(s); } catch { /* fall */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* fall */ } }
  return null;
};

const results = [];
for (const m of merges) {
  const keepDefs = defsOf(m.keepId), dropDefs = defsOf(m.dropId);
  const votes = {};
  for (const j of JUDGES) {
    let p = null;
    for (let a = 0; a < 2 && !p; a++) {
      try { p = parse(await j.call(buildPrompt(keepDefs, dropDefs, m.surface))); } catch { await new Promise((r) => setTimeout(r, 1200)); }
    }
    votes[j.label] = p ? { covered: p.covered === true, lost: String(p.lost || '').slice(0, 60) } : { covered: null, lost: '解析失败' };
  }
  // 判定口径：双族都判覆盖 → pass；任一族**显式**判不覆盖 → fail（rollback 建议）；
  // 其余（解析失败/未决）→ inconclusive（不建议回滚，但不冒充通过）。
  const vals = Object.values(votes);
  const anyFalse = vals.some((v) => v.covered === false);
  const allTrue = vals.length === JUDGES.length && vals.every((v) => v.covered === true);
  const verdict = allTrue ? 'pass' : (anyFalse ? 'fail' : 'inconclusive');
  results.push({ surface: m.surface, keepId: m.keepId, dropId: m.dropId, keepDefs: keepDefs.length, dropDefs: dropDefs.length, votes, audit: verdict });
  console.log(('[' + verdict.padEnd(12) + ']'), m.surface, m.keepId + '←' + m.dropId, JSON.stringify(Object.fromEntries(Object.entries(votes).map(([k, v]) => [k, v.covered]))));
}

const failed = results.filter((r) => r.audit === 'fail');
const inconclusive = results.filter((r) => r.audit === 'inconclusive');
const report = {
  semanticApproval: false,
  role: '合并事后独立复核（mimo-v2.6-flash + lfm3-omni:2b，未参与原判定）',
  generatedAt: new Date().toISOString(),
  total: results.length,
  pass: results.filter((r) => r.audit === 'pass').length,
  fail: failed.length,
  inconclusive: inconclusive.length,
  rollbackRecommended: failed.map((r) => ({ surface: r.surface, keepId: r.keepId, dropId: r.dropId })),
  results,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 1) + '\n');
console.log('复核: pass ' + report.pass + ' / fail ' + report.fail + ' / inconclusive ' + report.inconclusive + '（共 ' + report.total + '）→ ' + path.relative(ROOT, OUT));

// 台账 CSV（人工复核用）
const csv = ['surface,keepId,dropId,audit,mimo,lfm3', ...results.map((r) =>
  [r.surface, r.keepId, r.dropId, r.audit, r.votes['mimo-v2.6-flash'].covered, r.votes['lfm3-omni:2b'].covered].join(','))].join('\n') + '\n';
fs.writeFileSync(path.join(ROOT, 'data', 'zh-concept-merged-audit.csv'), csv, 'utf8');
console.log('已写 data/zh-concept-merged-audit.csv');
