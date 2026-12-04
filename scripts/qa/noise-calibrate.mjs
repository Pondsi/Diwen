// noise-calibrate.mjs —— 噪声门 P1/P2/P4 校准实测（round262 立项的 A/B 证据）。
//
//   node scripts/qa/noise-calibrate.mjs [--models=gemma3:12b,qwen3:8b] [--out=tmp/noise-calibrate.json]
//
// 合成噪声三类（确定性注入，来源 gold-draft 干净句 + curated 混淆集/反义对/成语误用对）：
//   typo     —— 形近错字注入 → 测 P1 cscEnsemble 召回；干净词过模型 → 测模型层过度纠正倾向
//   misuse   —— 成语误用对   → 测 P2 misuseCheckNLI 召回；正确用法 → 测 FPR
//   discourse—— 反义句对     → 测 P4 检出；无关句对 → 测 FPR
// 全部 semanticApproval=false；只测不改数据。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cscEnsemble, misuseCheckNLI, discourseContradiction, splitSentences } from '../../src/mapping/noise-layers.js';
import { CONTRADICTION_PAIRS } from '../../src/mapping/noise-gate.js';
import { loadLexicon } from '../../src/lexicon/index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const MODEL_NAMES = (arg('models', 'gemma3:12b,qwen3:8b') || '').split(',').map((s) => s.trim()).filter(Boolean);
const OUT = path.join(ROOT, arg('out', 'tmp/noise-calibrate.json'));
const lex = loadLexicon();
const have = new Set(lex.roots.map((r) => r.lemma_zh));

// ── 确定性取样（LCG，不用 Math.random，便于复跑对齐）──
function lcg(seed = 20261205) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; }; }

// ── typo：形近混淆注入 ──────────────────────────────────────
const CONFUSIONS = [['己', '已'], ['未', '末'], ['士', '土'], ['干', '千'], ['日', '曰'], ['天', '夭']];
function injectTypo(word) {
  for (const [right, wrong] of CONFUSIONS) {
    const i = word.indexOf(right);
    if (i >= 0) return { original: word, typo: word.slice(0, i) + wrong + word.slice(i + 1) };
  }
  return null;
}

// ── 语料：gold-draft 干净句 ────────────────────────────────
const gold = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/zh-sense-gold-draft.json'), 'utf8'));
const rnd = lcg();
const cleanSentences = gold.entries.map((e) => e.text).filter((t) => t && t.length >= 8 && t.length <= 30);
const picked = [];
for (const t of cleanSentences) { if (picked.length >= 12) break; if (rnd() < 0.02) picked.push(t); }
while (picked.length < 12 && cleanSentences.length > picked.length) picked.push(cleanSentences[picked.length * 7 % cleanSentences.length]);

// P1 样本：全量 gold 句里找含混淆字的词注入错字（前 8 个，确定性顺序）
const typoCases = [];
for (const sent of cleanSentences) {
  for (const w of (sent.match(/[一-鿿]{2,4}/g) || [])) {
    const inj = injectTypo(w);
    if (inj && !have.has(inj.typo) && have.has(w)) { typoCases.push({ sentence: sent, word: w, typo: inj.typo }); break; }
  }
  if (typoCases.length >= 8) break;
}

// P2 成语误用对（curated：正例=定义与语境相容，反例=矛盾）
const misusePairs = [
  { surface: '首当其冲', definition: '首先受到冲击或遭受灾难。', good: '洪水冲来，堤坝首当其冲。', bad: '比赛里他首当其冲拿了冠军。' },
  { surface: '差强人意', definition: '大体上还能使人满意。', good: '这份稿子虽有疏漏，总算差强人意。', bad: '成绩之差，真是差强人意。' },
  { surface: '文不加点', definition: '写文章一气呵成，不用涂改。', good: '他文思敏捷，文不加点。', bad: '这篇作文文不加点，错字连篇。' },
  { surface: '不刊之论', definition: '不可改动或磨灭的言论。', good: '先生这番话是不刊之论。', bad: '这篇漏洞百出的文章是不刊之论。' },
  { surface: '久假不归', definition: '长期借用而不归还。', good: '他久假不归，书该还了。', bad: '他久假不归，终于回到故乡。' },
  { surface: '万人空巷', definition: '人们都从巷子里出来（多形容庆祝盛况）。', good: '庆典那天万人空巷。', bad: '疫情来时万人空巷，街上一个人都没有。' },
];

// P4 句对（反义注入 vs 无关句对）
const discPairs = [];
for (const [a, b] of CONTRADICTION_PAIRS.slice(0, 8)) {
  discPairs.push({ kind: 'contradiction', a, b, s1: '这个东西的状态是' + a + '。', s2: '这个东西的状态是' + b + '。' });
}
for (let i = 0; i < 6; i += 1) {
  discPairs.push({ kind: 'neutral', s1: picked[i] || '他打开了门。', s2: picked[i + 6] || '今天天气很好。' });
}

const models = MODEL_NAMES;
console.log('校准模型:', models.join(' + ') || '（无，仅符号层）', '｜typo', typoCases.length, 'misuse', misusePairs.length, 'disc', discPairs.length);

const results = { semanticApproval: false, models, generatedAt: new Date().toISOString(), p1: {}, p2: {}, p4: {} };

// ── P1：typo 召回 + 错纠率 + 干净词门后 FPR ─────────────────
{
  let recall = 0, wrong = 0, acceptedTotal = 0, n = typoCases.length;
  for (const c of typoCases) {
    const r = await cscEnsemble(c.sentence, [c.typo], { lex, models });
    acceptedTotal += r.suggestions.length;
    if (r.suggestions.some((s) => s.corrected === c.word)) recall += 1;
    wrong += r.suggestions.filter((s) => s.corrected !== c.word).length;
  }
  // 门后 FPR：干净词（词库内）作为目标——按设计（L1 只纠词库外）目标过滤后不应产生任何建议
  let cleanFp = 0;
  for (const c of typoCases) {
    const r = await cscEnsemble(c.sentence, [c.word], { lex, models });
    cleanFp += r.suggestions.length;
  }
  results.p1 = {
    typoRecall: recall, typoTotal: n,
    wrongCorrections: wrong, acceptedTotal,
    cleanGateFP: cleanFp, cleanTotal: n,
    note: 'typoRecall=一致纠正回原词；wrongCorrections=采纳的非原词纠正；cleanGateFP=干净词库内目标被误产建议（设计上恒 0，门控验证）',
  };
  console.log('P1 typo 召回', recall + '/' + n, '｜错纠', wrong, '｜干净词门后 FPR', cleanFp + '/' + n);
}

// ── P2：误用召回 + 正确用法 FPR ────────────────────────────
{
  let hit = 0, fp = 0;
  for (const p of misusePairs) {
    const words = [{ surface: p.surface, root: { id: 900000, lemma_zh: p.surface, nsm: [], bfo_type: 'Quality' } }];
    const cand = { entries: [{ surface: p.surface, senses: [{ sense_key: 'cal', concept: 900000, definitionZh: p.definition }] }] };
    const bad = await misuseCheckNLI(p.bad, words, cand, { models });
    if (bad.some((f) => f.surface === p.surface)) hit += 1;
    const good = await misuseCheckNLI(p.good, words, cand, { models });
    if (good.some((f) => f.surface === p.surface)) fp += 1;
  }
  results.p2 = { misuseRecall: hit, misuseTotal: misusePairs.length, cleanFP: fp, cleanTotal: misusePairs.length };
  console.log('P2 误用召回', hit + '/' + misusePairs.length, '｜正确用法误报', fp + '/' + misusePairs.length);
}

// ── P4：矛盾句对召回 + 无关句对 FPR ────────────────────────
{
  let hit = 0, fp = 0, symHit = 0;
  for (const p of discPairs) {
    const flags = await discourseContradiction(p.s1 + p.s2, { models });
    const flagged = flags.some((f) => f.type === 'DISCOURSE_CONTRADICTION' || f.type === 'CONTRADICTION');
    if (p.kind === 'contradiction') {
      if (flagged) hit += 1;
      if (flags.some((f) => f.type === 'CONTRADICTION')) symHit += 1;
    } else if (flagged) fp += 1;
  }
  const nC = discPairs.filter((p) => p.kind === 'contradiction').length;
  const nN = discPairs.filter((p) => p.kind === 'neutral').length;
  results.p4 = { contradictionRecall: hit, contradictionTotal: nC, symbolicRecall: symHit, neutralFP: fp, neutralTotal: nN };
  console.log('P4 矛盾检出', hit + '/' + nC, '（符号层', symHit + '/' + nC, '）｜无关句对误报', fp + '/' + nN);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(results, null, 1) + '\n');
console.log('已写', path.relative(ROOT, OUT));
