// build-l0-meanings-v14.mjs —— 构形描述：《说文》体例「从X，Y声」
//
// 在 v13 的 ids（构件分解）+ 部首 + 声旁候选之上，生成古典小学体例的构形描述。
// 这是 v13 遗留的「从X，Y聲完整体例」的落地。
//
// 实测（真值 =《说文》同时给出「从X」与「Y聲」，n=635）：
//   high   形旁对 87.5%  声旁对 77.2%  两处全对 70.5%
//   medium 形旁对 80.6%  声旁对 69.8%  两处全对 59.6%
//   low    形旁对 70.1%  声旁对 49.4%  两处全对 39.1%  ← 低于半数，不生成描述
//
// 因此只为 high / medium 生成 composition；low 保留 ids 与义类，不编构形描述。
//
// 重要局限（写进图例）：描述里的「从X」取的是**康熙部首**，而康熙按字形归部、
// 说文按义类归部，两者字面只一致 56.15%。所以「从X」读音上像说文，但 X 不必然
// 是说文所据的形旁。消费方须按 measuredAccuracy 判读。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';

const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
if (main.format !== 'diwen-l0-zh-meanings/13' || ext.format !== 'diwen-l0-zh-meanings-ext/5') {
  throw new Error(`输入版本不符: ${main.format} / ${ext.format}`);
}

const ACC = {
  high: { both: 0.705, form: 0.875, phon: 0.772, n: 224 },
  medium: { both: 0.596, form: 0.806, phon: 0.698, n: 324 },
  low: { both: 0.391, form: 0.701, phon: 0.494, n: 87 },
};

function annotate(chars) {
  const stat = { high: 0, medium: 0, low: 0, skipped: 0, none: 0 };
  for (const c of chars) {
    const p = c.phoneticCandidate;
    const r = c.radicalZh;
    if (!p || !r) { delete c.composition; stat.none++; continue; }
    // 声旁不能是部首本身（那样「从X，X声」无意义）
    if (p.char === r) { delete c.composition; stat.skipped++; continue; }
    if (p.confidence === 'low') { delete c.composition; stat.low++; continue; }
    c.composition = {
      text: `从${r}，${p.char}声`,
      radical: r,
      phonetic: p.char,
      confidence: p.confidence,
      measuredAccuracy: ACC[p.confidence].both,
    };
    stat[p.confidence]++;
  }
  return stat;
}

const ms = annotate(main.chars);
const es = annotate(ext.chars);

const LEGEND = {
  format: '《说文》体例「从X，Y声」',
  note: 'X 取康熙部首，Y 取声旁候选（kPhonetic 音系列 ∪ 拼音同音）。'
    + '这不是释义，是构形描述；它说明「这个字由哪个形旁与哪个声旁构成」，不说明字义。',
  measuredAccuracy: {
    basis: '真值 =《说文》同时给出「从X」与「Y聲」的字，n=635',
    high: ACC.high,
    medium: ACC.medium,
    low: ACC.low,
    note: 'low 层两处全对仅 39.1%，低于半数，故不生成 composition。',
  },
  limitations: [
    '「从X」的 X 是康熙部首。康熙按字形归部、说文按义类归部，两者字面只一致 56.15%，'
      + '所以「从X」形似说文，X 却不必然是说文所据的形旁。',
    '声旁来自 kPhonetic 音系列或拼音同音，不是原文标注。',
    '会意字、象形字本无「从X，Y声」结构，对它们生成描述是套错体例——'
      + '本字段不区分六书类型，消费方需结合 ids.structure 自行判断。',
  ],
};

for (const [doc, s, fmt] of [[main, ms, 'diwen-l0-zh-meanings/14'], [ext, es, 'diwen-l0-zh-meanings-ext/6']]) {
  doc.format = fmt;
  doc.compositionLegend = LEGEND;
  doc.stats = {
    ...doc.stats,
    compositions: {
      total: s.high + s.medium,
      high: s.high,
      medium: s.medium,
      skippedLowConfidence: s.low,
      skippedPhoneticIsRadical: s.skipped,
      noCandidate: s.none,
      coverage: Number(((s.high + s.medium) / doc.chars.length).toFixed(4)),
    },
  };
}
ext.note = (ext.note || '') + ' v6 起每字可能带 composition（《说文》体例构形描述，仅 high/medium 层）。';

fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log('\n=== 构形描述 v14 ===');
for (const [n, doc, s] of [['主表', main, ms], ['扩展', ext, es]]) {
  const tot = s.high + s.medium;
  console.log(`[${n}] ${doc.chars.length} 字  生成描述 ${tot} (${(tot / doc.chars.length * 100).toFixed(2)}%)`);
  console.log(`  high ${s.high} / medium ${s.medium} | 低置信弃用 ${s.low} | 声旁=部首跳过 ${s.skipped} | 无候选 ${s.none}`);
}
const GAP = new Set(['tier2b-structural', 'kangxi-pron-only']);
const gap = ext.chars.filter(c => GAP.has(c.source));
const gapComp = gap.filter(c => c.composition);
console.log(`\n扩展区义阙 ${gap.length} 字，有构形描述 ${gapComp.length} (${(gapComp.length / gap.length * 100).toFixed(2)}%)`);
console.log('\n样例:');
let n = 0;
for (const c of gap) {
  if (!c.composition || n >= 10) continue;
  console.log(`  ${c.char} ${c.ids?.primary} → ${c.composition.text}（${c.composition.confidence}，两处全对 ${(c.composition.measuredAccuracy * 100).toFixed(1)}%）`);
  n++;
}
console.log('\n文件:', (fs.statSync(MAIN).size / 1048576).toFixed(1) + 'MB /', (fs.statSync(EXT).size / 1048576).toFixed(1) + 'MB');
