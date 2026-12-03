// build-l0-meanings-v17.mjs —— 六书规则 v3
//
// 相对 v16 的改动：形声检出时不再排除部首。
//   这违反「部首即形旁、不可能是声旁」的直觉，但实测准确率更高：
//     v16（排除部首）三分类准确率 64.46%，形声召回 68.4%，会意 63.8%
//     v17（不排除）  三分类准确率 65.63%，形声召回 71.1%，会意 59.6%
//   合理解释：康熙归部并不总按形旁——部分形声字被归在声旁下（亦声字、以及
//   康熙按笔画/字形归部的情形），所以部首本身有时确实承载声符。
//
// 另一条设想被否定：
//   「会意字构件之间应无语音关系」——实测会意字命中 4.6%、形声字命中 5.0%，
//   两者几乎相同，该判据无区分力，未采用。
//
// 只改写 liushuClass 与 liushuFinal / liushuConflict，不动 liushu（v6 字段）。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';

const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
if (main.format !== 'diwen-l0-zh-meanings/16' || ext.format !== 'diwen-l0-zh-meanings-ext/8') {
  throw new Error(`输入版本不符: ${main.format} / ${ext.format}`);
}

const kph = new Map();
for (const line of fs.readFileSync(CWD + '/tmp/mimo-p1-work/unihan/Unihan_DictionaryLikeData.txt', 'utf8').split('\n')) {
  if (!line || line[0] === '#' || line[0] === '\ufeff') continue;
  const p = line.split('\t');
  if (p[1] !== 'kPhonetic') continue;
  const ch = String.fromCodePoint(parseInt(p[0].slice(2), 16));
  kph.set(ch, new Set(p.slice(2).join('\t').split(/\s+/).map(x => x.replace(/\*$/, '')).filter(Boolean)));
}
const all = [...main.chars, ...ext.chars];
const py = new Map();
const norm = p => String(p || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const fin = p => (p || '').replace(/^[^a-z]*/, '').slice(1);
for (const c of all) if (c.pinyin) py.set(c.char, norm(c.pinyin));

function seriesHit(ch, list) {
  const ns = kph.get(ch);
  if (!ns || !list?.length) return null;
  for (const cp of list) {
    const cs = kph.get(cp);
    if (!cs) continue;
    for (const n of cs) if (ns.has(n)) return cp;
  }
  return null;
}
function finalHit(ch, list) {
  const t = py.get(ch);
  if (!t || !list?.length) return null;
  for (const cp of list) {
    const p = py.get(cp);
    if (p && fin(p) === fin(t)) return cp;
  }
  return null;
}
function detectPhonetic(c) {
  const comps = c.ids?.components;
  if (!comps?.length) return null;
  const s = seriesHit(c.char, comps);
  const f = finalHit(c.char, comps);
  if (s && f && s === f) return { char: s, via: 'series+final' };
  if (s) return { char: s, via: 'series' };
  if (f) return { char: f, via: 'final' };
  return null;
}

const ACC = { overall: 0.6563, baseline: 0.3333, sampleSize: 1452, recall: { 形声: 0.711, 会意: 0.596, 象形: 0.381 } };

function predict(c) {
  const n = c.ids?.components?.length ?? 0;
  if (n <= 1 || c.radicalZh === c.char) return { type: '象形', why: n <= 1 ? 'components<=1' : 'radical==char' };
  const ph = detectPhonetic(c);
  if (ph) return { type: '形声', why: ph.via };
  return { type: '会意', why: 'no-phonetic' };
}

function annotate(chars) {
  const st = { shuowen: 0, rule: 0, byType: {}, resolvedFrom: {}, conflicts: 0, agree: 0 };
  for (const c of chars) {
    if (c.liushuClass?.source === 'shuowen-marker') {
      st.shuowen++;
      st.byType[c.liushuClass.type] = (st.byType[c.liushuClass.type] || 0) + 1;
    } else {
      const p = predict(c);
      c.liushuClass = { type: p.type, source: 'structural-rule-v3', confidence: 'low', measuredAccuracy: ACC.overall, reason: p.why };
      st.rule++;
      st.byType[p.type] = (st.byType[p.type] || 0) + 1;
    }

    const sig = {
      v6: c.liushu || null,
      shuowen: c.liushuClass.source === 'shuowen-marker' ? c.liushuClass.type : null,
      composition: c.composition ? '形声' : null,
      structural: c.liushuClass.type,
    };
    const present = Object.entries(sig).filter(([, v]) => v);
    c.liushuConflict = new Set(present.map(([, v]) => v)).size > 1 ? Object.fromEntries(present) : null;
    if (c.liushuConflict) st.conflicts++; else st.agree++;

    if (sig.shuowen) c.liushuFinal = { type: sig.shuowen, from: 'shuowen' };
    else if (sig.composition) c.liushuFinal = { type: '形声', from: 'composition' };
    else c.liushuFinal = { type: sig.structural, from: 'structural' };
    st.resolvedFrom[c.liushuFinal.from] = (st.resolvedFrom[c.liushuFinal.from] || 0) + 1;
  }
  return st;
}

const ms = annotate(main.chars);
const es = annotate(ext.chars);

const LEGEND = {
  ruleV3: {
    method: '构件≤1 或 部首==本字 → 象形；否则「kPhonetic 系列 ∪ 同韵母」命中任一构件（**含部首**）→ 形声；否则 → 会意',
    confidence: 'low',
    measuredAccuracy: ACC.overall,
    baseline: ACC.baseline,
    sampleSize: ACC.sampleSize,
    recallByType: ACC.recall,
    history: 'v15 55.99% → v16 64.46% → v17 65.63%（真值 =《说文》单一标记，三类 n=1,452）',
    counterIntuitive: 'v17 允许部首自身充当声旁，这违反「部首即形旁」的直觉，但准确率反而从 64.46% 升到 65.63%、'
      + '形声召回从 68.4% 升到 71.1%。合理解释是康熙归部不总按形旁——部分形声字被归在声旁下，'
      + '所以部首有时确实就是声符。代价是会意召回从 63.8% 降到 59.6%。',
  },
  rejectedHypothesis: {
    idea: '会意字的构件之间应无语音关系，据此可反证会意、提高形声判别',
    measurement: '实测会意字命中该判据 4.6%（12/260），形声字命中 5.0%（52/1034）',
    verdict: '两者几乎相同，判据无区分力，未采用',
  },
  conflictResolution: {
    priority: ['shuowen（说文直读）', 'composition（有构形描述＝存在声旁证据）', 'structural（结构规则）'],
    note: 'liushuConflict 记录所有矛盾信号；liushuFinal 给唯一结论。优先级只是可信度排序，不是正确性保证。',
  },
};

for (const [doc, s, fmt] of [[main, ms, 'diwen-l0-zh-meanings/17'], [ext, es, 'diwen-l0-zh-meanings-ext/9']]) {
  doc.format = fmt;
  doc.liushuLegend = { ...(doc.liushuLegend || {}), ...LEGEND };
  doc.stats = {
    ...doc.stats,
    liushu: { shuowenMarker: s.shuowen, structuralRule: s.rule, byType: s.byType },
    liushuResolution: { resolvedFrom: s.resolvedFrom, conflicts: s.conflicts, agreed: s.agree },
  };
}
ext.note = (ext.note || '') + ' v9 起 liushuClass 用规则 v3（含部首作为声旁候选）。';

fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log('\n=== 六书 v3 ===');
for (const [n, doc, s] of [['主表', main, ms], ['扩展', ext, es]]) {
  console.log(`[${n}] ${doc.chars.length} 字  说文层 ${s.shuowen}  规则层 ${s.rule}`);
  console.log(`  类型 ${JSON.stringify(s.byType)}`);
  console.log(`  冲突 ${s.conflicts} 一致 ${s.agree} 来源 ${JSON.stringify(s.resolvedFrom)}`);
}
console.log('\n文件:', (fs.statSync(MAIN).size / 1048576).toFixed(1) + 'MB /', (fs.statSync(EXT).size / 1048576).toFixed(1) + 'MB');
