// build-l0-meanings-v13.mjs —— 声旁识别升级：音系列 + 同音双规则，带分层置信
//
// 相对 v12 的改进：
//   v12 只有「构件与整字拼音相同」一条规则（精确 68.22% / 召回 25.38%）。
//   v13 引入 Unihan kPhonetic 的音系列：同系列且出现在 IDS 构件内的字，取笔画最少者为声旁。
//   实测分层精确率（真值 = 《说文》「Y聲」，可测 n=962）：
//     series + pinyin 双规则一致   76.21% (n=227)
//     仅音系列                      70.40% (n=321)
//     仅拼音同音                    49.43% (n=87)   ← 弱，降级标 low
//   合计精确 69.61%，召回 45.95%（v12 为 25.38%）。
//
// 另把「义类冲突率」写进可靠性图例：21.70% [19.30, 24.11]（n=1129）。
// 该值含假借、记号字与分类表误差三部分，不能直接等同于假借率。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';
const KPH = CWD + '/tmp/mimo-p1-work/unihan/Unihan_DictionaryLikeData.txt';

const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
if (main.format !== 'diwen-l0-zh-meanings/12' || ext.format !== 'diwen-l0-zh-meanings-ext/4') {
  throw new Error(`输入版本不符: ${main.format} / ${ext.format}`);
}

// ── kPhonetic 音系列 ──
const kph = new Map(), series = new Map();
for (const line of fs.readFileSync(KPH, 'utf8').split('\n')) {
  if (!line || line[0] === '#' || line[0] === '\ufeff') continue;
  const p = line.split('\t');
  if (p[1] !== 'kPhonetic') continue;
  const ch = String.fromCodePoint(parseInt(p[0].slice(2), 16));
  const nums = p.slice(2).join('\t').split(/\s+/).map(x => x.replace(/\*$/, '')).filter(Boolean);
  kph.set(ch, nums);
  for (const n of nums) { if (!series.has(n)) series.set(n, []); series.get(n).push(ch); }
}

const all = [...main.chars, ...ext.chars];
const strokes = new Map();
const py = new Map();
const normPy = p => String(p || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
for (const c of all) {
  if (c.strokes) strokes.set(c.char, c.strokes);
  if (c.pinyin) py.set(c.char, normPy(c.pinyin));
}

function bySeries(ch, comps) {
  const nums = kph.get(ch);
  if (!nums?.length || !comps?.length) return null;
  const cands = [];
  for (const n of nums) for (const m of series.get(n) || []) {
    if (m !== ch && comps.includes(m)) cands.push(m);
  }
  if (!cands.length) return null;
  cands.sort((a, b) => (strokes.get(a) ?? 99) - (strokes.get(b) ?? 99));
  return cands[0];
}
function byPinyin(ch, comps) {
  const tgt = py.get(ch);
  if (!tgt || !comps?.length) return null;
  const same = comps.filter(cp => py.get(cp) === tgt);
  return same.length === 1 ? same[0] : null;
}

const CONF = {
  'series+pinyin': { precision: 0.7621, n: 227, level: 'high' },
  'phonetic-series': { precision: 0.7040, n: 321, level: 'medium' },
  'pinyin-identical': { precision: 0.4943, n: 87, level: 'low' },
};

function detect(ch, comps) {
  const s = bySeries(ch, comps);
  const p = byPinyin(ch, comps);
  if (s && p && s === p) return { char: s, method: 'series+pinyin' };
  if (s) return { char: s, method: 'phonetic-series' };
  if (p) return { char: p, method: 'pinyin-identical' };
  return null;
}

function annotate(chars, label) {
  const stat = { 'series+pinyin': 0, 'phonetic-series': 0, 'pinyin-identical': 0, none: 0 };
  for (const c of chars) {
    const d = detect(c.char, c.ids?.components || []);
    if (d) {
      c.phoneticCandidate = { ...d, confidence: CONF[d.method].level, measuredPrecision: CONF[d.method].precision };
      stat[d.method]++;
    } else {
      delete c.phoneticCandidate;
      stat.none++;
    }
  }
  return { label, total: chars.length, ...stat };
}

const em = annotate(ext.chars, 'ext');
const mm = annotate(main.chars, 'main');

const RELIABILITY = {
  classEvidence: {
    note: '义类证据来源，仅作描述性标记，不可当置信度分级（分层差异 z=1.96 临界未通过）。',
    measuredAccuracy: 0.7830,
    ci95: [0.7589, 0.8070],
    sampleSize: 1129,
    classConflictRate: {
      rate: 0.2170,
      ci95: [0.1930, 0.2411],
      note: '义类冲突率 = 1 - 一致率，实测 21.70%。该值含三部分：'
        + '康熙部首先于说文体系造成的归部差异、省形/讹变、以及假借与记号字。'
        + '**不能**直接等同于假借率——我们没有任何可核验的假借标注来源，无法单独分离。',
      decomposition: {
        formInIdsButNotRadical: 202,
        formNotInIds: 451,
        denominator: 1489,
      },
    },
    noFormEvidence: {
      charsWithShuowen: 11502,
      charsWithCongX: 1941,
      note: '11,502 个有《说文》释文的字里，只有 1,941（16.9%）给出「从X」形旁。'
        + '其余 83.1% 多为象形/指事/会意或假借，对这些字用部首当义类的可靠性更低——'
        + '这是义类档的结构性弱区，已在证明文档第四节列明。',
    },
    jiajieBounds: {
      lower: 0.0085,
      lowerCount: 98,
      lowerDenominator: 11502,
      lowerBasis: '释文里显式出现「通作/以為/当作/借為/假借」等通假表述的字数（去重 98 字）',
      upper: 0.2170,
      upperCi95: [0.1930, 0.2411],
      upperBasis: '义类冲突率（义类与说文形旁义类不一致），n=1129',
      note: '假借/记号字的真实比例落在 [0.85%, 21.70%]。下端只统计显式标注，'
        + '上端混入了康熙/说文体系差异与省形讹变。要收窄需专门的假借字表，目前无可商用来源。',
    },
  },
  phoneticCandidate: {
    note: '声旁候选。两条规则：①kPhonetic 音系列内且出现在 IDS 构件中，取笔画最少者；'
      + '②IDS 构件中与整字拼音完全相同者。真值 = 《说文》「Y聲」，可测 n=962。',
    measuredPrecision: 0.6961,
    measuredRecall: 0.4595,
    tiers: CONF,
    coverageNote: '扩展区义阙 11,184 字中可给候选者 2,364 字（21.14%）。'
      + '缺省不代表没有声旁，只代表两条规则均未命中。'
      + 'pinyin-identical 层精确率仅 49.43%，接近随机，标注为 low，建议消费方忽略或仅作提示。',
    ceilingNote: '说文声旁出现在 IDS 构件内的比例仅 57.10%，这是「用构件定位声旁」方法的理论上限。',
  },
};

for (const [doc, s, fmt] of [[main, mm, 'diwen-l0-zh-meanings/13'], [ext, em, 'diwen-l0-zh-meanings-ext/5']]) {
  doc.format = fmt;
  doc.reliabilityLegend = { ...(doc.reliabilityLegend || {}), ...RELIABILITY };
  doc.stats = {
    ...doc.stats,
    phoneticCandidates: s['series+pinyin'] + s['phonetic-series'] + s['pinyin-identical'],
    phoneticTiers: {
      'series+pinyin': s['series+pinyin'],
      'phonetic-series': s['phonetic-series'],
      'pinyin-identical': s['pinyin-identical'],
    },
  };
}
ext.note = (ext.note || '') + ' v5 起 phoneticCandidate 带 method/confidence/measuredPrecision。';

fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log('\n=== 声旁识别 v13 ===');
for (const s of [mm, em]) {
  const tot = s['series+pinyin'] + s['phonetic-series'] + s['pinyin-identical'];
  console.log(`[${s.label}] ${s.total} 字  有候选 ${tot} (${(tot / s.total * 100).toFixed(2)}%)`);
  console.log(`  双规则一致(76.21%) ${s['series+pinyin']}  音系列(70.40%) ${s['phonetic-series']}  同音(49.43%) ${s['pinyin-identical']}  无 ${s.none}`);
}
const gap = ext.chars.filter(c => ['tier2b-structural', 'kangxi-pron-only'].includes(c.source));
const gapHit = gap.filter(c => c.phoneticCandidate);
console.log(`\n扩展区义阙 ${gap.length} 字，有声旁候选 ${gapHit.length} (${(gapHit.length / gap.length * 100).toFixed(2)}%)`);
const gt = {};
for (const c of gapHit) gt[c.phoneticCandidate.confidence] = (gt[c.phoneticCandidate.confidence] || 0) + 1;
console.log('  分层:', JSON.stringify(gt));
console.log('\n样例:');
let n = 0;
for (const c of gap) {
  if (!c.phoneticCandidate || n >= 8) continue;
  const p = c.phoneticCandidate;
  console.log(`  ${c.char} [${c.radicalZh}] ${c.ids?.primary} 声旁「${p.char}」(${p.method}, 精确率 ${(p.measuredPrecision * 100).toFixed(1)}%)`);
  n++;
}
console.log('\n文件:', (fs.statSync(MAIN).size / 1048576).toFixed(1) + 'MB /', (fs.statSync(EXT).size / 1048576).toFixed(1) + 'MB');
