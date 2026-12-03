// build-l0-meanings-v15.mjs —— 六书类型判定（双轨制）
//
// 轨道一（直接读）：释文里明示「X聲」「从A从B」「象形」「指事」→ 直接取，无需预测。
//   实测 1,455 字可无歧义读取（另有 54 字多标记，跳过）。
//   声调名（平/上/去/入 + 聲）不是声旁标注，已排除——不排除会把「去聲」误判为形声。
//
// 轨道二（结构规则）：无标记时按构件数与声旁候选预测 ——
//   构件 ≤1 → 象形；有声旁候选(high/medium) → 形声；否则 → 会意。
//   实测（真值 1,455，三类 n=1,452）：准确率 55.99%，随机基线 33.33%。
//   分类型召回：形声 57.8% / 会意 70.9% / 象形 16.3% / 指事 0%（无法识别）。
//
// 因此双轨分置信：shuowen 层 high，structural-rule 层 low + 实测准确率随行。
// 只增字段，不改 meaningZh / source。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';

const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
if (main.format !== 'diwen-l0-zh-meanings/14' || ext.format !== 'diwen-l0-zh-meanings-ext/6') {
  throw new Error(`输入版本不符: ${main.format} / ${ext.format}`);
}

const TONE = new Set([...'平上去入']);
const PHON_RE = new RegExp('([\\u3400-\\u9fff\\u{20000}-\\u{3ffff}])[聲声]', 'gu');
const hasPhoneticMarker = t => {
  for (const m of String(t).matchAll(PHON_RE)) if (!TONE.has(m[1])) return true;
  return false;
};
const RE_HUIYI = /从[\u3400-\u9fff\u{20000}-\u{3ffff}]+从[\u3400-\u9fff\u{20000}-\u{3ffff}]/u;
const RE_XIANGXING = /象形|象[^。]{0,12}之形/;
const RE_ZHISHI = /指事/;

function markerKind(meaning) {
  const t = String(meaningZh(meaning));
  if (!/说文解字|說文解字|說文|说文/.test(t)) return null;
  const ks = [];
  if (hasPhoneticMarker(t)) ks.push('形声');
  if (RE_HUIYI.test(t)) ks.push('会意');
  if (RE_XIANGXING.test(t)) ks.push('象形');
  if (RE_ZHISHI.test(t)) ks.push('指事');
  return ks.length === 1 ? ks[0] : null;
}
const meaningZh = c => c.meaningZh;

function predict(c) {
  const n = c.ids?.components?.length ?? 0;
  const ph = c.phoneticCandidate;
  if (n <= 1) return '象形';
  if (ph && ph.confidence !== 'low') return '形声';
  return '会意';
}

const ACC_RULE = { overall: 0.5599, recall: { 形声: 0.578, 会意: 0.709, 象形: 0.163, 指事: 0 } };

function annotate(chars) {
  const st = { shuowen: 0, rule: 0, byType: {} };
  for (const c of chars) {
    const m = markerKind(c);
    if (m) {
      c.liushuClass = { type: m, source: 'shuowen-marker', confidence: 'high' };
      st.shuowen++;
      st.byType[m] = (st.byType[m] || 0) + 1;
      continue;
    }
    const p = predict(c);
    c.liushuClass = { type: p, source: 'structural-rule', confidence: 'low', measuredAccuracy: ACC_RULE.overall };
    st.rule++;
    st.byType[p] = (st.byType[p] || 0) + 1;
  }
  return st;
}

const ms = annotate(main.chars);
const es = annotate(ext.chars);

const LEGEND = {
  note: '六书类型（liushuClass），双轨制，不改动既有 liushu 字段。shuowen-marker 层从释文直接读取（形声/会意/象形/指事），'
    + 'structural-rule 层按「构件数 + 声旁候选」预测。两层不可混用。',
  shuowenMarker: {
    method: '释文明示：X聲（排除平/上/去/入声调名）、从A从B、象形、指事',
    confidence: 'high',
    note: '直接读取，非预测。仅收单一标记，多标记（54 字）跳过不猜。',
  },
  structuralRule: {
    method: '构件 ≤1 → 象形；有声旁候选(high/medium) → 形声；否则 → 会意',
    confidence: 'low',
    measuredAccuracy: ACC_RULE.overall,
    baseline: 0.3333,
    sampleSize: 1452,
    recallByType: ACC_RULE.recall,
    note: '真值 =《说文》单一标记，n=1,452（三类）。准确率 55.99%，随机基线 33.33%。'
      + '形声召回仅 57.8%——主因是声旁检测召回只有 45.95%，大量形声字落到「会意」。'
      + '象形召回 16.3%，因为 IDS 是结构分解，象形字也常被拆出多个构件。'
      + '指事完全无法识别（真值仅 3 例，规则从不输出）。',
  },
};

for (const [doc, s, fmt] of [[main, ms, 'diwen-l0-zh-meanings/15'], [ext, es, 'diwen-l0-zh-meanings-ext/7']]) {
  doc.format = fmt;
  doc.liushuLegend = {
    ...LEGEND,
    conflictWithComposition: {
      note: 'liushu 与 composition 可能冲突。例：奇 的说文明言「从大从可」→ 六书判会意，'
        + '而结构规则从构件里检出「可」为声旁 → 构形写成「从大，可声」。'
        + '两者都各有依据：说文按义理归类，构形按构件与读音推断。',
      resolution: '当 liushu.source = shuowen-marker（high）时，以 liushu 为准；'
        + 'structural-rule 层与 composition 冲突时，两者都不可信，建议视为「构形存疑」。',
    },
  };
  doc.stats = {
    ...doc.stats,
    liushu: {
      shuowenMarker: s.shuowen,
      structuralRule: s.rule,
      byType: s.byType,
    },
  };
}
ext.note = (ext.note || '') + ' v7 起每字带 liushu（六书类型（liushuClass），双轨制，不改动既有 liushu 字段）。';

fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log('\n=== 六书 v15 ===');
for (const [n, doc, s] of [['主表', main, ms], ['扩展', ext, es]]) {
  console.log(`[${n}] ${doc.chars.length} 字`);
  console.log(`  说文标记层(high) ${s.shuowen}   结构规则层(low) ${s.rule}`);
  console.log(`  类型分布: ${JSON.stringify(s.byType)}`);
}
const GAP = new Set(['tier2b-structural', 'kangxi-pron-only']);
const gap = ext.chars.filter(c => GAP.has(c.source));
const gs = { shuowen: 0, rule: 0 };
const gt = {};
for (const c of gap) {
  if (c.liushuClass.source === 'shuowen-marker') gs.shuowen++; else gs.rule++;
  gt[c.liushuClass.type] = (gt[c.liushuClass.type] || 0) + 1;
}
console.log(`\n扩展区义阙 ${gap.length} 字: 说文层 ${gs.shuowen} / 规则层 ${gs.rule}`);
console.log(`  类型: ${JSON.stringify(gt)}`);
console.log('\n样例:');
let n = 0;
for (const c of gap) {
  if (n >= 6) break;
  console.log(`  ${c.char} ${c.liushuClass.type}（${c.liushuClass.source}）构件${c.ids?.components?.length ?? 0} 声旁${c.phoneticCandidate?.char || '—'} | ${String(c.meaningZh).slice(0, 30)}`);
  n++;
}
console.log('\n文件:', (fs.statSync(MAIN).size / 1048576).toFixed(1) + 'MB /', (fs.statSync(EXT).size / 1048576).toFixed(1) + 'MB');
