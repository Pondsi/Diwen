// build-l0-meanings-v10.mjs —— 义类档：为每个字补可推导的语义锚点
//
// 背景：扩展区 11,184 字无释义，但 99% 有部首，214 个部首在主表全部有真义。
// 部首在形声/会意字中是形旁，天然承载义类。于是给每个字补：
//   semanticClass = { class, radical, radicalMeaning, radicalSource }
// 这样「有没有释义」之外，多了一条 100% 可推导、可核验的语义锚点，
// 而不是把义阙硬编成释义。
//
// 本步骤只增字段，不改动任何既有 meaningZh / source。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const MAIN = CWD + '/data/l0-zh-meanings.json';
const EXT = CWD + '/data/l0-zh-meanings-ext.json';
const RSC = CWD + '/data/radical-semantic-class.json';

const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

const main = JSON.parse(fs.readFileSync(MAIN, 'utf8'));
const ext = JSON.parse(fs.readFileSync(EXT, 'utf8'));
const rsc = JSON.parse(fs.readFileSync(RSC, 'utf8'));

if (main.format !== 'diwen-l0-zh-meanings/9' || ext.format !== 'diwen-l0-zh-meanings-ext/1') {
  throw new Error(`输入版本不符: ${main.format} / ${ext.format}`);
}

const table = rsc.radicals;
const missingRadical = [];

// ── 部首补全：从 Unihan kRSUnicode 反推 ──
// 少数生僻字 L0 里没有 radicalZh，但 Unihan 的 kRSUnicode（部首编号.剩余笔画）有。
// 「部首编号 → 部首字」的映射不硬编码，而是用本库内同时有两种信息的字反推得出。
const KRS = CWD + '/tmp/mimo-p1-work/unihan/Unihan_IRGSources.txt';
const krs = new Map();
for (const line of fs.readFileSync(KRS, 'utf8').split('\n')) {
  if (!line || line[0] === '#' || line[0] === '\ufeff') continue;
  const p = line.split('\t');
  if (p[1] === 'kRSUnicode') krs.set(p[0], p.slice(2).join('\t').trim());
}
const numVotes = new Map();
for (const c of [...main.chars, ...ext.chars]) {
  const v = krs.get(c.cp);
  if (!v || !c.radicalZh) continue;
  const m = /^(\d+)'?\./.exec(v);
  if (!m) continue;
  const n = parseInt(m[1], 10);
  if (!numVotes.has(n)) numVotes.set(n, new Map());
  const mm = numVotes.get(n);
  mm.set(c.radicalZh, (mm.get(c.radicalZh) || 0) + 1);
}
const num2rad = new Map();
let ambiguous = 0;
for (const [n, mm] of numVotes) {
  const sorted = [...mm.entries()].sort((a, b) => b[1] - a[1]);
  num2rad.set(n, sorted[0][0]);
  if (sorted.length > 1) ambiguous++;
}
let radicalFilled = 0;
for (const c of [...main.chars, ...ext.chars]) {
  if (c.radicalZh) continue;
  const m = /^(\d+)'?\./.exec(krs.get(c.cp) || '');
  if (!m) continue;
  const r = num2rad.get(parseInt(m[1], 10));
  if (!r) continue;
  c.radicalZh = r;
  c.radicalSource = 'derived-from-kRSUnicode';
  radicalFilled++;
}
console.log(`部首编号映射: ${num2rad.size} 个（歧义 ${ambiguous}），从 kRSUnicode 补全部首 ${radicalFilled} 字`);

function annotate(chars, label) {
  let withClass = 0, withMeaning = 0, anchored = 0, noRadical = 0, noRadicalWithMeaning = 0;
  const clsDist = {};
  for (const c of chars) {
    const hasMeaning = !GAP_SOURCES.has(c.source);
    if (hasMeaning) withMeaning++;
    const r = c.radicalZh;
    if (!r) {
      noRadical++;
      if (hasMeaning) noRadicalWithMeaning++;
      if (hasMeaning) anchored++;
      continue;
    }
    const t = table[r];
    if (!t) { missingRadical.push(`${label}:${c.char}(${r})`); continue; }
    c.semanticClass = {
      class: t.class,
      radical: r,
      radicalMeaning: t.radicalMeaning,
      radicalSource: t.radicalSource,
    };
    withClass++;
    clsDist[t.class] = (clsDist[t.class] || 0) + 1;
    if (hasMeaning || t.class !== '未归类') anchored++;
  }
  return { label, total: chars.length, withClass, withMeaning, anchored, noRadical, noRadicalWithMeaning, clsDist };
}

const em = annotate(ext.chars, 'ext');
const mm = annotate(main.chars, 'main');

if (missingRadical.length) {
  console.log('未映射部首:', missingRadical.slice(0, 10).join(' '));
  throw new Error(`有 ${missingRadical.length} 个字的部首不在义类表内`);
}

// ── 统计 ──
const anchorRate = (s) => Number((s.anchored / s.total).toFixed(4));
const rate = (s) => Number((s.withMeaning / s.total).toFixed(4));

main.format = 'diwen-l0-zh-meanings/10';
main.sources = [
  ...(main.sources || []),
  {
    name: '康熙部首义类表',
    provider: '项目自建（传统小学部首语义归并）',
    license: 'CC0-1.0',
    records: Object.keys(table).length,
    usable: 'commercial',
    role: '语义锚点（形旁→义类），供无释义生僻字使用',
  },
];
main.semanticClassLegend = {
  source: 'data/radical-semantic-class.json',
  classes: rsc.stats.classes,
  radicals: rsc.stats.radicals,
  note: '部首在形声/会意字中为形旁，承载义类。义类是可推导的语义锚点，不等同于释义；'
    + '义阙字仍标义阙，只是多一条可核验的类属线索。',
};
main.stats = {
  ...main.stats,
  semanticClass: {
    withClass: mm.withClass,
    noRadical: mm.noRadical,
    anchored: mm.anchored,
    anchorRate: anchorRate(mm),
  },
};

ext.format = 'diwen-l0-zh-meanings-ext/2';
ext.sources = main.sources;
ext.semanticClassLegend = main.semanticClassLegend;
ext.stats = {
  ...ext.stats,
  semanticClass: {
    withClass: em.withClass,
    noRadical: em.noRadical,
    anchored: em.anchored,
    anchorRate: anchorRate(em),
  },
};
ext.note = (ext.note || '') + ' v2 起每字带 semanticClass（部首义类），使无释义字也有可推导的语义锚点。';
ext.scopeNote = '扩展B及以后（U+20000+）生僻异体字参考档。释义覆盖见 stats.coverageByMeaning；'
  + '语义锚点覆盖见 stats.semanticClass.anchorRate —— 后者对无释义字给出可核验的义类归属，不虚构释义。';

fs.writeFileSync(MAIN, JSON.stringify(main, null, 1), 'utf8');
fs.writeFileSync(EXT, JSON.stringify(ext, null, 1), 'utf8');

console.log('\n=== 义类档 ===');
for (const s of [mm, em]) {
  console.log(`[${s.label}] ${s.total} 字`);
  console.log(`  有义类: ${s.withClass} (${(s.withClass / s.total * 100).toFixed(2)}%)  无部首: ${s.noRadical}`);
  console.log(`  有释义: ${s.withMeaning} (${(rate(s) * 100).toFixed(2)}%)`);
  console.log(`  语义锚点覆盖(释义或义类): ${s.anchored} (${(anchorRate(s) * 100).toFixed(2)}%)`);
}
console.log('\n扩展区义类分布:');
for (const [k, v] of Object.entries(em.clsDist).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(5)}  (${(v / em.total * 100).toFixed(1)}%)`);
}
console.log('\n文件:', (fs.statSync(MAIN).size / 1048576).toFixed(1) + 'MB /', (fs.statSync(EXT).size / 1048576).toFixed(1) + 'MB');
