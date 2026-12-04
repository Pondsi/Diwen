// sense-merge-candidates.mjs —— 中文义项合并候选清单（P1-4）：筛查，不合并。
//
//   node scripts/qa/sense-merge-candidates.mjs prefilter        # A 级：机械预筛（零模型）
//   node scripts/qa/sense-merge-candidates.mjs scan [--conc=6]  # B 级：mimo-v2.6-flash 单族语义筛查（断点续跑）
//   node scripts/qa/sense-merge-candidates.mjs doc              # 生成 docs/SENSE-MERGE-CANDIDATES.md
//
// 只读 data/zh-sense-candidates-{verified,bulk}.json；产物写 tmp/mimo-p1-work/ 与 docs/。
// semanticApproval=false：清单是候选筛查结果，不是合并裁定（CONCEPT-MERGE-DECISION 默认不合并）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = path.join(ROOT, 'tmp', 'mimo-p1-work');
const MECH = path.join(TMP, 'merge-candidates-mech.json');
const MIMO = path.join(TMP, 'merge-candidates-mimo.json');
const CMD = process.argv[2] || 'prefilter';
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };

const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const norm = (t) => String(t || '').replace(/[\s，。、；：？！（）《》「」·,.:;?!"'()]/g, '');
const bigrams = (t) => { const s = norm(t); const out = new Set(); for (let i = 0; i < s.length - 1; i += 1) out.add(s.slice(i, i + 2)); return out; };
const jac = (a, b) => { if (!a.size && !b.size) return 1; let inter = 0; for (const x of a) if (b.has(x)) inter += 1; return inter / (a.size + b.size - inter); };

function collectSiblings() {
  const surfaces = new Map();
  for (const [file, src] of [['data/zh-sense-candidates-verified.json', 'verified'], ['data/zh-sense-candidates-bulk.json', 'bulk']]) {
    for (const e of read(file).entries) {
      for (const s of e.senses || []) {
        if (s.verbatim || !s.definitionZh) continue;
        if (!surfaces.has(e.surface)) surfaces.set(e.surface, []);
        const arr = surfaces.get(e.surface);
        const id = e.surface + '#' + s.sense_key;
        if (arr.some((x) => x.id === id)) continue;
        arr.push({ id, sense_key: s.sense_key, definitionZh: s.definitionZh, src });
      }
    }
  }
  return [...surfaces.entries()].filter(([, arr]) => arr.length >= 2);
}

function prefilter() {
  const poly = collectSiblings();
  let pairs = 0;
  const hits = [];
  for (const [surface, arr] of poly) {
    for (let i = 0; i < arr.length; i += 1) for (let j = i + 1; j < arr.length; j += 1) {
      pairs += 1;
      const A = arr[i], B = arr[j];
      const exact = norm(A.definitionZh) === norm(B.definitionZh);
      const sim = jac(bigrams(A.definitionZh), bigrams(B.definitionZh));
      if (exact || sim >= 0.6) hits.push({ surface, a: A.id, b: B.id, sim: Math.round(sim * 100) / 100, exact, defA: A.definitionZh.slice(0, 30), defB: B.definitionZh.slice(0, 30) });
    }
  }
  hits.sort((x, y) => y.sim - x.sim);
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(MECH, JSON.stringify({ semanticApproval: false, role: '概念合并候选（机械预筛，非裁定）', polysemySurfaces: poly.length, pairs, hits }, null, 1) + '\n');
  console.log(`多义面 ${poly.length} ｜兄弟对 ${pairs} ｜机械命中 ${hits.length} → ${path.relative(ROOT, MECH)}`);
}

async function scan() {
  const CONC = parseInt(arg('conc', '6'), 10);
  const poly = collectSiblings();
  const prev = fs.existsSync(MIMO) ? JSON.parse(fs.readFileSync(MIMO, 'utf8')) : {};
  const hits = prev.hits || [];
  const done = new Set(prev.processed || []);
  const todo = poly.filter(([surface]) => !done.has(surface));
  console.log(`模型扫描待判 ${todo.length}（已完成 ${done.size}）｜mimo-v2.6-flash`);
  // 密钥仅内存：从主人密钥文件读取，不打印、不落盘
  const mtxt = fs.readFileSync('C:/Users/p/.openclaw/workspace/大龙虾互动区/mimoapi.txt', 'utf8');
  const MKEY = (mtxt.match(/[A-Za-z0-9_-]{20,}/) || [])[0];
  const MBASE = ((mtxt.match(/https?:\/\/[^\s]+/) || [])[0] || 'https://api.xiaomimimo.com/v1').replace(/\/$/, '');
  if (!MKEY) { console.error('NO_MIMO_KEY'); process.exit(1); }
  const MODEL = 'mimo-v2.6-flash';
  const buildPrompt = (batch) => [
    '你是中文义项去重筛查器。对每个词给出的多个义项定义，判断是否存在「近重复义」——两条定义语义几乎相同（换词表述同一义），而不是相关义或粗细粒度差异。',
    '注意：「论述并证明」与「用论据表明为真」属于近重复；「面部」与「面貌（相貌）」属于近重复；「东西的表面」与「体面/情面」不是。',
    '严格输出 JSON：{"results":[{"w":1,"dups":[[1,2]],"note":"..."}]}，w=词编号，dups=近重复的义项编号对（没有则空数组）。',
    '',
    ...batch.map((x, i) => {
      const defs = x.arr.map((s, k) => `    (${k + 1}) ${s.definitionZh}`).join('\n');
      return `[${i + 1}] 词：${x.surface}\n${defs}`;
    }),
  ].join('\n');
  const parse = (text, chunk) => {
    const t = String(text || ''); let p = null;
    try { p = JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) try { p = JSON.parse(t.slice(a, b + 1)); } catch { } }
    if (!p || !Array.isArray(p.results)) return null;
    const out = [];
    for (const r of p.results) {
      const w = Number(String(r.w).replace(/[^0-9]/g, ''));
      const idx = w >= 1 && w <= chunk.length ? w - 1 : -1;
      if (idx < 0) continue;
      const x = chunk[idx];
      for (const pair of (Array.isArray(r.dups) ? r.dups : [])) {
        const i = Number(pair && pair[0]) - 1, j = Number(pair && pair[1]) - 1;
        if (i >= 0 && j >= 0 && i < x.arr.length && j < x.arr.length && i !== j) {
          out.push({ surface: x.surface, a: x.arr[i].id, b: x.arr[j].id, defA: x.arr[i].definitionZh.slice(0, 30), defB: x.arr[j].definitionZh.slice(0, 30), note: (r.note || '').slice(0, 60) });
        }
      }
    }
    return out;
  };
  const call = async (batch) => {
    const r = await fetch(MBASE + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MKEY },
      body: JSON.stringify({ model: MODEL, temperature: 0.1, max_tokens: 2000, messages: [{ role: 'user', content: buildPrompt(batch) }] }),
      signal: AbortSignal.timeout(180000),
    });
    const j = await r.json();
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let i = 0, fail = 0;
  await Promise.all(Array.from({ length: CONC }, async () => {
    while (i < todo.length) {
      const batch = todo.slice(i, i + 8).map(([surface, arr]) => ({ surface, arr })); i += batch.length;
      let got = null;
      for (let a = 0; a < 3 && !got; a++) { try { got = parse(await call(batch), batch); } catch { await sleep(1500); } }
      if (got) {
        for (const g of got) hits.push(g);
        for (const x of batch) done.add(x.surface);
      } else fail++;
      fs.writeFileSync(MIMO, JSON.stringify({ semanticApproval: false, role: '概念合并候选（mimo-v2.6-flash 单族筛查，非裁定）', model: MODEL, hits, processed: [...done] }, null, 1) + '\n');
    }
  }));
  console.log(`DONE 扫描 hits=${hits.length} chunkFail=${fail} processed=${done.size}/${poly.length}`);
}

function doc() {
  const mech = fs.existsSync(MECH) ? JSON.parse(fs.readFileSync(MECH, 'utf8')) : { hits: [], pairs: 0, polysemySurfaces: 0 };
  const mimo = fs.existsSync(MIMO) ? JSON.parse(fs.readFileSync(MIMO, 'utf8')) : { hits: [], processed: [] };
  const processed = (mimo.processed || []).length;
  const mechKeys = new Set(mech.hits.map((h) => [h.a, h.b].sort().join('|')));
  const mimoOnly = (mimo.hits || []).filter((h) => !mechKeys.has([h.a, h.b].sort().join('|')));
  const allRows = [
    ...mech.hits.map((h) => ({ ...h, tier: 'A 定义全等' })),
    ...mimoOnly.map((h) => ({ ...h, tier: 'B 语义近重复（单族筛查）' })),
  ];
  const rowsMd = allRows.map((r, i) => `| ${i + 1} | ${r.tier} | ${r.surface} | \`${r.a}\` / \`${r.b}\` | ${(r.defA || '').replace(/\|/g, '\\|')} / ${(r.defB || '').replace(/\|/g, '\\|')} |`).join('\n');
  const md = `# 迪文中文义项合并候选清单（P1-4）

> 生成于 ${new Date().toISOString().slice(0, 10)}｜**semanticApproval=false；本清单是筛查产物，不是合并裁定。**
> 按 [docs/CONCEPT-MERGE-DECISION.md](CONCEPT-MERGE-DECISION.md)「默认不合并」原则，**本文档不执行、也不授权任何合并**；候选需另行双族裁定 + 主人批准才会动手。

## 一、口径与方法

- **对象**：同一词（surface）的兄弟义项对（多义面内），范围 = \`data/zh-sense-candidates-verified.json\` + \`data/zh-sense-candidates-bulk.json\` 的 content 义项（非 verbatim）。
- **规模**：多义面 **${mech.polysemySurfaces || 0}** 个（≥2 义），兄弟义项对 **${mech.pairs || 0}** 对。
- **两级筛选**：
  1. **A 级 机械预筛**（零模型）：归一化定义全等，或字面二元组 Jaccard ≥ 0.6。命中 **${mech.hits.length}** 对。
  2. **B 级 语义筛查**（mimo-v2.6-flash 单族盲筛，批内给全兄弟定义问「有无近重复义」）：覆盖 **${processed}/${mech.polysemySurfaces || 0}** 个多义面，命中 **${(mimo.hits || []).length}** 对（含与 A 级重合）。
- **典型近重复**（判断标准示例）：「论述并证明」vs「用论据表明为真」（换词同义）；「面部」vs「面貌」。**不算**：粗细粒度差（「东西的表面」vs「体面」）。
- **已知局限**：B 级是**单族**筛查（可能过度敏感，如把「无所不能」与「用途极广」并列判重）；单族命中只是候选，**不是共识**。双族交叉（如 gemma3:12b 复筛取交集）与人工抽核是下一步，不是本清单的一部分。

## 二、候选表（共 ${allRows.length} 对）

| # | 级别 | 词 | 义项对 | 定义（截断） |
|---|---|---|---|---|
${rowsMd}

## 三、再生成方式

\`\`\`
node scripts/qa/sense-merge-candidates.mjs prefilter   # A 级机械预筛
node scripts/qa/sense-merge-candidates.mjs scan        # B 级 mimo 筛查（断点续跑）
node scripts/qa/sense-merge-candidates.mjs doc         # 重新生成本文件
\`\`\`

原始产物（tmp/ 不入库）：\`tmp/mimo-p1-work/merge-candidates-mech.json\`、\`tmp/mimo-p1-work/merge-candidates-mimo.json\`。
`;
  fs.writeFileSync(path.join(ROOT, 'docs', 'SENSE-MERGE-CANDIDATES.md'), md, 'utf8');
  console.log(`已写 docs/SENSE-MERGE-CANDIDATES.md（A ${mech.hits.length} + B-独有 ${mimoOnly.length}，B 覆盖 ${processed}）`);
}

if (CMD === 'prefilter') prefilter();
else if (CMD === 'scan') await scan();
else if (CMD === 'doc') doc();
else { console.error('usage: prefilter | scan [--conc=N] | doc'); process.exit(1); }
