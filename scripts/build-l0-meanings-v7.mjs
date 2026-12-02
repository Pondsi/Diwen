// build-l0-meanings-v7.mjs —— 字义层 v7 增量升级
//
// v6 的输出保持可复现（v6 从 l0-zh-chars + 康熙包 + Unihan 从头重建）；
// v7 在其输出之上做两个增补阶段，不重跑全流水：
//   A. 康熙全集（samsonhoi/kangxi-dictionary, MIT）填补缺口里带真实训释的字
//   B. Unihan 异体字段把剩余缺口字接到已有真义的字上
//
// 诚实边界：康熙全集里 kind=pron-only 的字（原文只有反切、无释义）与全集未收录的字，
// 一律保持原兜底状态，不伪装成已覆盖。

import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const IN = CWD + '/data/l0-zh-meanings.json';
const KXFULL = CWD + '/data/kangxi-full-mit.json';
const UNI = CWD + '/tmp/mimo-p1-work/unihan';
const OUT = CWD + '/data/l0-zh-meanings.json';

const GAP_SOURCES = new Set(['tier2b-structural', 'kangxi-pron-only']);
const MAX_MEANING = 180;

// ── 载入 v6 输出与康熙全集 ──────────────────────────────────
const doc = JSON.parse(fs.readFileSync(IN, 'utf8'));
if (doc.format !== 'diwen-l0-zh-meanings/6') {
  throw new Error(`expected v6 input, got ${doc.format}`);
}
const kx = JSON.parse(fs.readFileSync(KXFULL, 'utf8'));
const kxMap = new Map(kx.entries.map(e => [e.char, e]));
console.log(`v6 输入: ${doc.chars.length} 字   康熙全集: ${kx.entries.length} 条`);

const cleanKangxi = (t) => String(t)
  .replace(/<hr\s*\/?>/gi, '；')
  .replace(/\s+/g, '')
  .replace(/^[；。]+/, '');

// ── 阶段 A：康熙全集带训释的字 ──────────────────────────────
let addedGloss = 0, addedCite = 0, stillPronOnly = 0, notInKx = 0;
const byChar = new Map(doc.chars.map(c => [c.char, c]));

for (const rec of doc.chars) {
  if (!GAP_SOURCES.has(rec.source)) continue;
  const e = kxMap.get(rec.char);
  if (!e || !e.text) { notInKx++; continue; }
  if (e.kind === 'pron-only' || e.kind === 'empty') { stillPronOnly++; continue; }

  let body = cleanKangxi(e.text);
  if (body.length > MAX_MEANING) body = body.slice(0, MAX_MEANING) + '…';
  rec.meaningZh = (e.kind === 'gloss' ? '康熙字典：' : '康熙字典（引证）：') + body;
  rec.source = e.kind === 'gloss' ? 'kangxi-full-mit' : 'kangxi-full-mit-cite';
  if (e.path) rec.kangxiPath = e.path;
  delete rec.variantOf;
  if (e.kind === 'gloss') addedGloss++; else addedCite++;
}
console.log(`阶段A 康熙全集: gloss +${addedGloss}  引证 +${addedCite}  仍仅注音 ${stillPronOnly}  未收录 ${notInKx}`);

// ── 阶段 B：Unihan 异体传递 ────────────────────────────────
const VAR_FIELDS = [
  'kSemanticVariant', 'kSpecializedSemanticVariant', 'kZVariant',
  'kTraditionalVariant', 'kSimplifiedVariant',
];
const variants = new Map();
for (const line of fs.readFileSync(UNI + '/Unihan_Variants.txt', 'utf8').split('\n')) {
  if (!line || line[0] === '#' || line[0] === '\ufeff') continue;
  const p = line.split('\t');
  if (p.length < 3 || !VAR_FIELDS.includes(p[1])) continue;
  if (!variants.has(p[0])) variants.set(p[0], {});
  variants.get(p[0])[p[1]] = p.slice(2).join('\t').trim();
}

const realNow = (r) => r && !GAP_SOURCES.has(r.source);
let propagated = 0;
const FIELD_ZH = {
  kSemanticVariant: '语义异体', kSpecializedSemanticVariant: '专门语义异体',
  kZVariant: '兼容异体', kTraditionalVariant: '繁体对应', kSimplifiedVariant: '简体对应',
};

for (const rec of doc.chars) {
  if (!GAP_SOURCES.has(rec.source)) continue;
  const v = variants.get(rec.cp);
  if (!v) continue;
  let done = false;
  for (const f of VAR_FIELDS) {
    if (done || !v[f]) continue;
    for (const tok of v[f].split(/\s+/)) {
      const tgtCp = tok.split('<')[0].trim();
      if (!tgtCp) continue;
      const tgt = byChar.get(String.fromCodePoint(parseInt(tgtCp.slice(2), 16)));
      if (!realNow(tgt)) continue;
      rec.meaningZh = tgt.meaningZh + `（经${FIELD_ZH[f]}「${tgt.char}」）`;
      rec.source = 'variant-propagated-unihan';
      rec.variantOf = tgt.char;
      rec.variantField = f;
      propagated++; done = true; break;
    }
  }
}
console.log(`阶段B Unihan 异体: +${propagated}`);

// ── 重新统计 ────────────────────────────────────────────────
const st = {};
for (const c of doc.chars) st[c.source] = (st[c.source] || 0) + 1;
const total = doc.chars.length;
const noMeaning = (st['tier2b-structural'] || 0) + (st['kangxi-pron-only'] || 0);
const real = total - noMeaning;

// 分层覆盖：商业化真正关心的是前两层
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

doc.format = 'diwen-l0-zh-meanings/7';
doc.sources = [
  ...(doc.sources || []),
  {
    name: '康熙字典數據集（康熙全集）',
    provider: 'github.com/samsonhoi/kangxi-dictionary (Sha256 ' + kx.sources[0].upstreamSha256.slice(0, 12) + '…)',
    license: 'MIT（原文 1716 已属公有领域）',
    records: kx.entries.length,
    usable: 'commercial',
    role: '缺口填补（gloss / 引证）',
  },
  {
    name: 'Unihan 18.0 异体字段',
    provider: 'Unicode',
    license: 'Unicode License (permissive)',
    records: propagated,
    usable: 'commercial',
    role: '异体传递（kSemanticVariant/kZVariant/kTraditional/kSimplified）',
  },
];
doc.note = 'L0 字义层 v7：v6 基础上增量接入康熙全集（MIT）与 Unihan 异体传递。'
  + '缺口里康熙原文只有读音、或康熙未收录的字，保持原兜底，不计入真实覆盖。';
doc.stats = {
  total, ...st,
  meaningBearing: real,
  coverageByMeaning: Number((real / total).toFixed(4)),
  tieredCoverage: tiered,
  variantPropagated: st['variant-propagated'] || 0,
  variantPropagatedUnihan: propagated,
  kangxiFullGloss: addedGloss,
  kangxiFullCite: addedCite,
  gapPronOnlyInKangxi: stillPronOnly,
  gapNotInKangxi: notInKx,
};

fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

// ── 报告 ────────────────────────────────────────────────────
console.log('\n=== 字义层 v7 ===');
console.log('总字数', total);
for (const [k, v] of Object.entries(st).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(26)} ${String(v).padStart(6)}  (${(100 * v / total).toFixed(1)}%)`);
}
console.log('真实字义覆盖:', (100 * real / total).toFixed(2) + '%');
console.log('分层覆盖:');
for (const [k, v] of Object.entries(tiered)) {
  console.log(`  ${k.padEnd(10)} ${v.covered}/${v.total} = ${(v.rate * 100).toFixed(2)}%`);
}
console.log('文件:', (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');
console.log('\n抽样:');
for (const ch of ['𠀼', '𠁷', '𠂆', '水', '一', '龘']) {
  const r = byChar.get(ch);
  if (r) console.log(`  ${ch} [${r.source}] ${String(r.meaningZh).slice(0, 76)}`);
}
