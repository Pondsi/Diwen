// build-l0-meanings-v9.mjs —— 主表 / 扩展区参考档拆分
//
// v9 把 v8 输出的 55,000 字按 Unicode 区段拆成两个独立制品：
//   主表   data/l0-zh-meanings.json      基本区 + 扩展A（U+3400–U+9FFF），现代汉语实际用字
//   参考档 data/l0-zh-meanings-ext.json  扩展B 及以后（U+20000+），生僻异体字
//
// 为什么拆：55,000 字的单一覆盖率会被扩展区拖到 79%，让人误判「还有两成普通中文没覆盖」。
// 拆开后主表口径直接反映商用实际需求，扩展区单独如实体现在自己的覆盖率与「不可得」定性上。
// 两者各自保留完整 stats，互不稀释。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const IN = CWD + '/data/l0-zh-meanings.json';
const OUT_MAIN = CWD + '/data/l0-zh-meanings.json';
const OUT_EXT = CWD + '/data/l0-zh-meanings-ext.json';

const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);

const doc = JSON.parse(fs.readFileSync(IN, 'utf8'));
if (doc.format !== 'diwen-l0-zh-meanings/8') {
  throw new Error(`expected v8 input, got ${doc.format}`);
}

const cpOf = c => parseInt(c.cp.slice(2), 16);
// 扩展区 = U+20000 及以后（ExtB+）。其余（含 U+F900–FAFF 兼容汉字）归主表。
const ext = doc.chars.filter(c => cpOf(c) >= 0x20000);
const main = doc.chars.filter(c => cpOf(c) < 0x20000);
const compat = main.filter(c => { const v = cpOf(c); return v >= 0xf900 && v <= 0xfaff; });
console.log(`v8 输入 ${doc.chars.length} 字 -> 主表 ${main.length}（含兼容汉字 ${compat.length}）/ 扩展 ${ext.length}`);
if (compat.length) console.log('  兼容汉字:', compat.map(c => `${c.char}(${c.cp})`).join(' '));
if (main.length + ext.length !== doc.chars.length) throw new Error('分区有遗漏');

function statsFor(chars) {
  const st = {};
  for (const c of chars) st[c.source] = (st[c.source] || 0) + 1;
  const total = chars.length;
  const noMeaning = (st['tier2b-structural'] || 0) + (st['kangxi-pron-only'] || 0);
  return {
    st, total,
    meaningBearing: total - noMeaning,
    coverage: Number(((total - noMeaning) / total).toFixed(4)),
    noMeaning,
  };
}

const m = statsFor(main);
const e = statsFor(ext);

// ── 主表 ──
const mainDoc = {
  ...doc,
  format: 'diwen-l0-zh-meanings/9',
  scope: 'BMP+ExtA',
  scopeNote: '本表只收基本区与扩展A（U+3400–U+9FFF），即现代汉语实际用字范围。'
    + '扩展B及以后的生僻字另见 l0-zh-meanings-ext.json，两者合并才等于此前的 55,000 字全表。',
  extension: {
    file: 'l0-zh-meanings-ext.json',
    format: 'diwen-l0-zh-meanings-ext/1',
    chars: e.total,
    meaningBearing: e.meaningBearing,
    coverageByMeaning: e.coverage,
    scope: 'ExtB+',
  },
  chars: main,
  stats: {
    total: m.total,
    ...m.st,
    meaningBearing: m.meaningBearing,
    coverageByMeaning: m.coverage,
    remainderNoMeaning: m.noMeaning,
    tieredCoverage: doc.stats.tieredCoverage,
    p3Gloss: doc.stats.p3Gloss,
    p3Cite: doc.stats.p3Cite,
    variantPropagated: doc.stats.variantPropagated,
    variantPropagatedUnihan: doc.stats.variantPropagatedUnihan,
  },
};
mainDoc.note = (doc.note || '') + ' v9 起本文件为主表（BMP+扩展A），扩展区已拆至 l0-zh-meanings-ext.json。';

// ── 扩展区参考档 ──
const extDoc = {
  format: 'diwen-l0-zh-meanings-ext/1',
  language: 'zh',
  license: 'ALL-COMMERCIAL-SAFE',
  scope: 'ExtB+',
  scopeNote: '扩展B及以后（U+20000+）生僻异体字参考档。这些字多为仅在一两本古籍中出现过的异体俗字，'
    + '《康熙字典》《集韻》《龍龕手鑑》原文多只记读音不记释义，故覆盖率天然偏低。'
    + '未覆盖的字保留字形档（部首/笔画/读音/康熙与汉语大字典页码引用），绝不虚构释义。',
  parentFile: 'l0-zh-meanings.json',
  sources: doc.sources,
  excluded: doc.excluded,
  note: '扩展区参考档。与主表同 schema，可独立消费；grounding 层会把两表合并成同一 meaningMap。',
  chars: ext,
  stats: {
    total: e.total,
    ...e.st,
    meaningBearing: e.meaningBearing,
    coverageByMeaning: e.coverage,
    remainderNoMeaning: e.noMeaning,
    notInKangxiFull: doc.stats.gapNotInKangxi,
    pronOnlyInKangxi: doc.stats.gapPronOnlyInKangxi,
  },
};

fs.writeFileSync(OUT_MAIN, JSON.stringify(mainDoc, null, 1), 'utf8');
fs.writeFileSync(OUT_EXT, JSON.stringify(extDoc, null, 1), 'utf8');

console.log('\n=== 主表（BMP+ExtA）===');
console.log(`  ${m.total} 字   真实字义 ${m.meaningBearing} = ${(m.coverage * 100).toFixed(2)}%   无义兜底 ${m.noMeaning}`);
for (const [k, v] of Object.entries(m.st).sort((a, b) => b[1] - a[1])) {
  console.log(`    ${k.padEnd(26)} ${String(v).padStart(6)}  (${(100 * v / m.total).toFixed(1)}%)`);
}
console.log('\n=== 扩展区参考档（ExtB+）===');
console.log(`  ${e.total} 字   真实字义 ${e.meaningBearing} = ${(e.coverage * 100).toFixed(2)}%   无义兜底 ${e.noMeaning}`);
for (const [k, v] of Object.entries(e.st).sort((a, b) => b[1] - a[1]).slice(0, 8)) {
  console.log(`    ${k.padEnd(26)} ${String(v).padStart(6)}  (${(100 * v / e.total).toFixed(1)}%)`);
}
console.log(`\n校验 ${m.total} + ${e.total} = ${m.total + e.total}`);
console.log('主表:', (fs.statSync(OUT_MAIN).size / 1024 / 1024).toFixed(1) + 'MB');
console.log('参考档:', (fs.statSync(OUT_EXT).size / 1024 / 1024).toFixed(1) + 'MB');
