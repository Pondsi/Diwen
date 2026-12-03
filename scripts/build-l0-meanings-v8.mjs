// build-l0-meanings-v8.mjs —— 字义层 v8 增量升级
//
// v8 在 v7 输出之上接入 P3 成果：《集韻》《龍龕手鑑》（四庫全書本，公有領域古籍
// + Wikisource CC BY-SA 转录）中对 v7 缺口仍有增量的字。
//
// 诚实边界同 v7：来源里只有反切读音的（kind=pron-only）不收；本书无字义的保持兜底。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const IN = CWD + '/data/l0-zh-meanings.json';
const P3 = CWD + '/data/p3-classic-glosses.json';
const OUT = CWD + '/data/l0-zh-meanings.json';

const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);
const MAX_MEANING = 180;

const doc = JSON.parse(fs.readFileSync(IN, 'utf8'));
if (doc.format !== 'diwen-l0-zh-meanings/7') {
  throw new Error(`expected v7 input, got ${doc.format}`);
}
const p3 = JSON.parse(fs.readFileSync(P3, 'utf8'));
console.log(`v7 输入: ${doc.chars.length} 字   P3 条目: ${p3.stats.entries}（gloss ${p3.stats.gloss} / 引证 ${p3.stats.textOnly}）`);

const BOOK_ZH = { jiyun: '集韻', longkan: '龍龕手鑑' };

let addedGloss = 0, addedCite = 0, skipped = 0;
for (const rec of doc.chars) {
  if (!GAP_SOURCES.has(rec.source)) continue;
  const e = p3.entries[rec.char];
  if (!e) { skipped++; continue; }

  let body = String(e.gloss).replace(/｜/g, '；').replace(/\s+/g, '');
  if (body.length > MAX_MEANING) body = body.slice(0, MAX_MEANING) + '…';
  const label = BOOK_ZH[e.book] || e.book;
  const VIA_ZH = {
    direct: '',
    variant: '（重文）',
    reverse: '（反查）',
    'reverse-variant': '（异体）',
  };
  const viaNote = VIA_ZH[e.via] ?? '';
  rec.meaningZh = (e.kind === 'gloss' ? `${label}${viaNote}：` : `${label}${viaNote}（引证）：`) + body;
  rec.source = e.kind === 'gloss'
    ? `p3-${e.book}-gloss`
    : `p3-${e.book}-cite`;
  rec.classicBook = label;
  rec.classicVia = e.via;
  if (e.kind === 'gloss') addedGloss++; else addedCite++;
}

const st = {};
for (const c of doc.chars) st[c.source] = (st[c.source] || 0) + 1;
const total = doc.chars.length;
const noMeaning = (st['tier2b-structural'] || 0) + (st['kangxi-pron-only'] || 0);
const real = total - noMeaning;

const cpOf = c => parseInt(c.cp.slice(2), 16);
const tiers = {
  bmp: c => cpOf(c) >= 0x4e00 && cpOf(c) <= 0x9fff,
  bmpExtA: c => cpOf(c) >= 0x3400 && cpOf(c) <= 0x9fff,
  extBplus: c => cpOf(c) >= 0x20000,
};
const tiered = {};
for (const [k, f] of Object.entries(tiers)) {
  const set = doc.chars.filter(f);
  const cov = set.filter(c => !GAP_SOURCES.has(c.source)).length;
  tiered[k] = { covered: cov, total: set.length, rate: Number((cov / set.length).toFixed(4)) };
}

doc.format = 'diwen-l0-zh-meanings/8';
doc.sources = [
  ...(doc.sources || []),
  ...p3.sources.map(s => ({
    name: s.name,
    provider: `${s.provider}（${s.volumes} 卷 / ${s.hanChars} 汉字 / ${s.headwords} 正字头 + ${s.variantHeadwords} 重文）`,
    license: s.license,
    records: Object.values(p3.entries).filter(e => e.book === s.name.includes('集韻') ? 'jiyun' : 'longkan').length,
    usable: 'commercial',
    role: '缺口填补（古韵书训释）',
  })),
];
doc.note = 'L0 字义层 v8：v7 基础上增量接入《集韻》《龍龕手鑑》四庫全書本（公有領域古籍 + Wikisource CC BY-SA 转录）。'
  + '只收含训释或引证的字；三源（康熙全集/Unihan异体/古韵书）合并后仍无释义的字，保持原兜底，不计入真实覆盖。';
doc.stats = {
  total, ...st,
  meaningBearing: real,
  coverageByMeaning: Number((real / total).toFixed(4)),
  tieredCoverage: tiered,
  p3Gloss: addedGloss,
  p3Cite: addedCite,
  p3Skipped: skipped,
  remainderNoMeaning: noMeaning,
};

fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

console.log('\n=== 字义层 v8 ===');
console.log('总字数', total);
for (const [k, v] of Object.entries(st).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(26)} ${String(v).padStart(6)}  (${(100 * v / total).toFixed(1)}%)`);
}
console.log(`P3 新增: 训释 +${addedGloss}  引证 +${addedCite}`);
console.log('真实字义覆盖:', (100 * real / total).toFixed(2) + '%');
console.log('分层覆盖:');
for (const [k, v] of Object.entries(tiered)) {
  console.log(`  ${k.padEnd(10)} ${v.covered}/${v.total} = ${(v.rate * 100).toFixed(2)}%`);
}
console.log('文件:', (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');
console.log('\n抽样:');
const byChar = new Map(doc.chars.map(c => [c.char, c]));
for (const ch of ['𠛑', '𠘂', '𠊾', '𠐀', '𠀼', '水', '一']) {
  const r = byChar.get(ch);
  if (r) console.log(`  ${ch} [${r.source}] ${String(r.meaningZh).slice(0, 74)}`);
}
