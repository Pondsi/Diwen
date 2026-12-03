// build-l0-meanings-v12.mjs —— 可靠性信号：义类证据强度 + 声旁候选
//
// 动机：义类档与构形档都需给出可信度，而不是让消费方以为它和释义一样确定。
//
// 依据（在《说文》「从X，Y聲」真值集上实测，见 docs/PROOF-SEMANTIC-CLASS.md）：
//   · 形旁唯一时，康熙部首 == 说文形旁：56.15%
//   · 把部首与形旁都映射到 17 义类后再比：一致率 78.83%（n=1129, 95% CI [76.45, 81.21]）
//   · 说文形旁是否出现在 IDS 构件内，是义类可信度的强信号（在构件内则更可信）
//   · 声旁检测（构件与整字同音）：精确率 68.22%，召回率 25.38%
//
// 新增字段：
//   classEvidence: 'radical-in-components' | 'radical-absent' | 'no-ids'
//   phoneticCandidate: { char, method } | null   仅当精确率规则命中时给出
//
// 只增字段，不改 meaningZh / source / semanticClass / ids。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';

const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
if (main.format !== 'diwen-l0-zh-meanings/11' || ext.format !== 'diwen-l0-zh-meanings-ext/3') {
  throw new Error(`输入版本不符: ${main.format} / ${ext.format}`);
}

const normPy = p => String(p || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const all = [...main.chars, ...ext.chars];
const pyOf = new Map();
for (const c of all) if (c.pinyin) pyOf.set(c.char, normPy(c.pinyin));

// 声旁候选：IDS 构件中与整字拼音完全相同者
function detectPhonetic(c) {
  const comps = c.ids?.components;
  const tgt = pyOf.get(c.char);
  if (!comps?.length || !tgt) return null;
  const hit = comps.find(cp => pyOf.get(cp) === tgt);
  return hit ? { char: hit, method: 'pinyin-identical' } : null;
}

function annotate(chars, label) {
  const stat = { 'radical-in-components': 0, 'radical-absent': 0, 'no-ids': 0, phonetic: 0 };
  for (const c of chars) {
    const comps = c.ids?.components;
    if (!comps?.length) c.classEvidence = 'no-ids';
    else if (c.radicalZh && comps.includes(c.radicalZh)) c.classEvidence = 'radical-in-components';
    else c.classEvidence = 'radical-absent';
    stat[c.classEvidence]++;
    const ph = detectPhonetic(c);
    if (ph) { c.phoneticCandidate = ph; stat.phonetic++; }
    else delete c.phoneticCandidate;
  }
  return { label, total: chars.length, ...stat };
}

const em = annotate(ext.chars, 'ext');
const mm = annotate(main.chars, 'main');

const LEGEND = {
  classEvidence: {
    note: '义类证据来源，仅作描述性标记。在《说文》真值集（形旁唯一、n=1129）上实测：'
      + 'radical-in-components 一致率 80.84% [77.9, 83.8]，radical-absent 76.46% [72.4, 80.5]，'
      + '两者差异 z=1.73 不显著（p>0.05）。因此本字段不可当置信度分级用，'
      + '只陈述「部首是否出现在 IDS 构件里」这一客观事实。',
    measuredAccuracy: 0.7883,
    ci95: [0.7645, 0.8121],
    tierAccuracy: {
      'radical-in-components': { rate: 0.8084, ci95: [0.779, 0.838], n: 689 },
      'radical-absent': { rate: 0.7646, ci95: [0.724, 0.805], n: 429 },
      'no-ids': { rate: 0.4545, ci95: [0.160, 0.749], n: 11 },
    },
    tierDifference: { z: 1.73, significant: false, note: '两层差异不显著，不可当置信度用' },
  },
  phoneticCandidate: {
    note: '声旁候选，规则为「IDS 构件中与整字拼音完全相同者」。'
      + '在《说文》「Y聲」真值上实测：精确率 68.22%、召回率 25.38%。'
      + '因此它只是一个候选，不是结论；未标出的字不代表没有声旁，只代表规则未命中。',
    measuredPrecision: 0.6822,
    measuredRecall: 0.2538,
  },
};

for (const [doc, s, fmt] of [[main, mm, 'diwen-l0-zh-meanings/12'], [ext, em, 'diwen-l0-zh-meanings-ext/4']]) {
  doc.format = fmt;
  doc.reliabilityLegend = LEGEND;
  doc.stats = {
    ...doc.stats,
    classEvidence: {
      'radical-in-components': s['radical-in-components'],
      'radical-absent': s['radical-absent'],
      'no-ids': s['no-ids'],
    },
    phoneticCandidates: s.phonetic,
  };
}
ext.note = (ext.note || '') + ' v4 起每字带 classEvidence（义类证据强度）与 phoneticCandidate（声旁候选）。';

fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log('\n=== 可靠性信号 ===');
for (const s of [mm, em]) {
  console.log(`[${s.label}] ${s.total} 字`);
  console.log(`  义类证据 在构件内: ${s['radical-in-components']}  部首不在构件内: ${s['radical-absent']}  无 IDS: ${s['no-ids']}`);
  console.log(`  声旁候选: ${s.phonetic} (${(s.phonetic / s.total * 100).toFixed(2)}%)`);
}
const extGap = ext.chars.filter(c => ['tier2b-structural', 'kangxi-pron-only'].includes(c.source));
console.log(`\n扩展区义阙 ${extGap.length} 字的证据分布:`);
const gd = {};
for (const c of extGap) gd[c.classEvidence] = (gd[c.classEvidence] || 0) + 1;
for (const [k, v] of Object.entries(gd)) console.log(`  ${k.padEnd(24)} ${v} (${(v / extGap.length * 100).toFixed(1)}%)`);
console.log('\n样例:');
let n = 0;
for (const c of extGap) {
  if (n >= 6) break;
  console.log(`  ${c.char} [${c.radicalZh}/${c.semanticClass?.class}] evidence=${c.classEvidence} 声旁=${c.phoneticCandidate?.char || '—'} ids=${c.ids?.primary}`);
  n++;
}
console.log('\n文件:', (fs.statSync(MAIN).size / 1048576).toFixed(1) + 'MB /', (fs.statSync(EXT).size / 1048576).toFixed(1) + 'MB');
