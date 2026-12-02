// build-l0-meanings-v4.mjs — 字义层 v4：康熙字典 V1.0（46,981 条古释文）为主源
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const M = CWD + '/tmp/mimo-p1-work/node_modules';
const L0 = CWD + '/data/l0-zh-chars.json';
const KX1 = CWD + '/tmp/mimo-p1-work/kangxi-v1-clean.json';
const T1 = CWD + '/tmp/mimo-p1-work/l0-meaning-tier1.json';
const UNI = CWD + '/tmp/mimo-p1-work/unihan';
const OUT = CWD + '/data/l0-zh-meanings.json';

// ── 源 1：康熙字典 V1.0（46,981 条，CC BY-NC 4.0）────────────
const kx1 = JSON.parse(fs.readFileSync(KX1, 'utf8')).data;
const kx1Map = new Map();
for (const r of kx1) if (r['字']) kx1Map.set(r['字'], r);
console.log('康熙V1:', kx1Map.size);

// ── 源 2：shunshi-kangxi-core（补充）────────────────────────
const kxText2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/kangxi-text.json.gz')).toString());
const kxDefs2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/defs.json.gz')).toString());
const kxStruct2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/struct.json.gz')).toString());
console.log('康熙包:', Object.keys(kxText2).length);

// ── 源 3：汉典 ───────────────────────────────────────────────
const zdict = (await import('file:///' + M.replace(/\\/g, '/') + '/@xiee/zdict/js/zdict.js')).default;
const zdictChars = zdict.chars || {};
console.log('汉典:', Object.keys(zdictChars).length);

const HAN = (ch) => { const cp = ch.codePointAt(0); return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af); };

// ── 抽取器 ───────────────────────────────────────────────────
const BAD_PAT = /^(康熙|筆画|部外|〔|【|·|𠀤|\d)/;
const isPron = (s) => /切[，,。]?\s*(音|同|又)?/.test(s) && s.replace(/[切音同又\s，,。]/g, '').length < 12;
const looksLikeDef = (s) => {
  if (!s || s.length > 140) return false;
  if (BAD_PAT.test(s) || isPron(s) || /^[·\d]/.test(s)) return false;
  if (!HAN(s[0])) return false;
  if (/[也曰謂貌為]$/.test(s) && s.length >= 2) return true;
  return s.length >= 6;
};

function pickShuowen(text) {
  if (!text) return null;
  const m = String(text).match(/[【《]說文(?:解字)?[】》]([^【〔《]+)/);
  if (!m) return null;
  let s = m[1].trim().replace(/^[〇\s]+/, '');
  s = s.split(/[【〔《]/)[0].trim();
  return s.length >= 2 && s.length <= 150 ? s : null;
}
const PRIORITY_SRC = /[【《](玉篇|爾雅|廣雅|釋名|廣韻|集韻|方言|說文)[】》]([^【〔《]{2,100})/;
function pickPriority(text) {
  if (!text) return null;
  const m = String(text).match(PRIORITY_SRC);
  if (!m) return null;
  let s = m[2].replace(/〔[^〕]*〕/g, '').replace(/[𠀤𢍜]/g, '').trim().split(/[。]/)[0].trim();
  return looksLikeDef(s) ? s : null;
}
function pickFirst(text) {
  if (!text) return null;
  let body = String(text)
    .replace(/[《][^》]*切[^》]*[》]/g, '')     // 去反切句
    .replace(/〔[^〕]*〕/g, '')
    .replace(/[𠀤𢍜]/g, '');
  const segs = body.split(/[。]/).map(x => x.replace(/^[\s\S]*?[】》]/, '').trim());
  for (const seg of segs) if (looksLikeDef(seg)) return seg;
  return null;
}
function zdictMeaning(ch) {
  const e = zdictChars[ch];
  if (!e) return null;
  for (const [, senses] of Object.entries(e)) {
    if (!Array.isArray(senses)) continue;
    const out = senses.slice(0, 3).map(s => String(s).replace(/～/g, ch).trim()).filter(t => t.length >= 3);
    if (out.length) return out;
  }
  return null;
}

// ── 英→中兜底索引 ──────────────────────────────────────────
const en2zh = new Map();
{
  const roots = JSON.parse(fs.readFileSync(CWD + '/data/roots.json', 'utf8'));
  for (const r of roots) {
    const en = String(r.alignment?.lemma_en || r.lemma_en || '').toLowerCase().trim().replace(/_\d+$/, '').replace(/_/g, ' ');
    if (!en || !r.lemma_zh) continue;
    const cur = en2zh.get(en);
    if (!cur || r.lemma_zh.length < cur.length) en2zh.set(en, r.lemma_zh);
  }
}
const STOP = new Set(['a','an','the','to','of','in','and','or','for','with','by','on','at','from','is','be','as','that','which','it','this','used','surname','variant','same','also','see','old','archaic','lit','fig','etc','one','who','sth','sb']);
function translateEn(en) {
  if (!en) return null;
  const ws = String(en).toLowerCase().replace(/[;,()[\]/]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
  const hits = []; let i = 0;
  while (i < ws.length) {
    let ok = false;
    for (let n = Math.min(3, ws.length - i); n >= 1; n--) {
      const zh = en2zh.get(ws.slice(i, i + n).join(' '));
      if (zh) { hits.push(zh); i += n; ok = true; break; }
    }
    if (!ok) i++;
  }
  const u = [...new Set(hits)].slice(0, 4);
  return u.length ? u : null;
}

// ── 汉语大字典页码索引 ─────────────────────────────────────
const hdzIndex = new Map();
{
  const rl = readline.createInterface({ input: fs.createReadStream(UNI + '/Unihan_DictionaryIndices.txt', 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || line.startsWith('#')) continue;
    const [cp, field, val] = line.split('\t');
    if (field !== 'kIRGHanyuDaZidian' && field !== 'kKangXi') continue;
    let ch; try { ch = String.fromCodePoint(parseInt(cp.replace('U+', ''), 16)); } catch { continue; }
    if (!hdzIndex.has(ch)) hdzIndex.set(ch, {});
    const rec = hdzIndex.get(ch);
    if (field === 'kIRGHanyuDaZidian') rec.hanyuDazidian = val.trim(); else rec.kangxi = val.trim();
  }
}

const l0 = JSON.parse(fs.readFileSync(L0, 'utf8'));
const t1raw = JSON.parse(fs.readFileSync(T1, 'utf8'));
const t1 = new Map();
for (const x of (t1raw.chars || t1raw)) { const ch = x.char || x.ch || x.chars; if (ch && x.meaningZh) t1.set(ch, x.meaningZh); }

// ── 六书 ───────────────────────────────────────────────────
function liushu(rec, k1) {
  // 优先用 IDS：单一原子（无 ⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻）→ 独体
  const ids = k1?.['字結構'] || '';
  const isCompound = /[⿰-⿻]/.test(ids);
  const strokes = rec.totalStrokes || 30;
  if (ids && !isCompound) return strokes <= 3 ? '指事' : '象形';
  if (ids && isCompound) return '形声';
  const st = kxStruct2[rec.char];
  if (st === '独体') return strokes <= 3 ? '指事' : '象形';
  if (st === '合体') return '形声';
  if (rec.radicalZh === rec.char && strokes <= 6) return '象形';
  if (strokes <= 3) return '指事';
  return '形声';
}

// ── 逐字合成 ───────────────────────────────────────────────
const out = [];
const stat = {};
const bump = k => { stat[k] = (stat[k] || 0) + 1; };
const provenance = {};

for (const rec of l0.chars) {
  const ch = rec.char;
  const k1 = kx1Map.get(ch);
  const base = {
    char: ch, cp: rec.cp,
    radicalZh: rec.radicalZh || null,
    strokes: rec.totalStrokes || null,
    pinyin: rec.pinyin || null,
    hanyuPinyin: rec.hanyuPinyin || null,
    liushu: liushu(rec, k1)
  };
  if (k1?.['字結構']) base.ids = k1['字結構'];
  const idx = hdzIndex.get(ch);
  if (idx) {
    provenance[ch] = idx;
    if (idx.hanyuDazidian) base.hanyuDazidianRef = idx.hanyuDazidian;
    if (idx.kangxi) base.kangxiRef = idx.kangxi;
  }

  const kxText = k1?.['古釋義'] || kxText2[ch] || '';

  // P1 说文解字本义
  const sw = pickShuowen(kxText);
  if (sw) { out.push({ ...base, meaningZh: '本义：' + sw + '（说文解字）', source: 'kangxi-shuowen' }); bump('kangxi-shuowen'); continue; }
  // P2 字书优先释义
  const pr = pickPriority(kxText);
  if (pr) { out.push({ ...base, meaningZh: '康熙字典：' + pr, source: 'kangxi-classic' }); bump('kangxi-classic'); continue; }
  // P3 康熙首个释义
  const fs1 = pickFirst(kxText);
  if (fs1) { out.push({ ...base, meaningZh: '康熙字典：' + fs1, source: 'kangxi-text' }); bump('kangxi-text'); continue; }
  // P4 汉典
  const zd = zdictMeaning(ch);
  if (zd) { out.push({ ...base, meaningZh: zd.join('；'), source: 'zdict-han-dian' }); bump('zdict-han-dian'); continue; }
  // P5 康熙包释义
  const kd = kxDefs2[ch];
  if (kd) {
    const f = String(kd).split('；').map(x => x.trim()).filter(x => x.length >= 3).slice(0, 3);
    if (f.length) { out.push({ ...base, meaningZh: f.join('；'), source: 'kangxi-pkg-defs' }); bump('kangxi-pkg-defs'); continue; }
  }
  // P6 分布式归纳
  if (t1.has(ch)) { out.push({ ...base, meaningZh: t1.get(ch), source: 'tier1-distributional' }); bump('tier1-distributional'); continue; }
  // P7 对齐翻译
  const tr = translateEn(rec.definitionEn);
  if (tr) { out.push({ ...base, meaningZh: '本义：' + tr.join('；') + '。', source: 'tier2a-alignment' }); bump('tier2a-alignment'); continue; }
  // P8 结构兜底
  const parts = [];
  if (rec.radicalZh) parts.push('部首' + rec.radicalZh);
  if (rec.totalStrokes) parts.push(rec.totalStrokes + '画');
  if (rec.hanyuPinyin || rec.pinyin) parts.push('读' + (rec.hanyuPinyin || rec.pinyin));
  let meaning = parts.join('，') + '。';
  if (base.hanyuDazidianRef || base.kangxiRef) {
    const refs = [];
    if (base.hanyuDazidianRef) refs.push('汉语大字典 ' + base.hanyuDazidianRef);
    if (base.kangxiRef) refs.push('康熙 ' + base.kangxiRef);
    meaning += '（见' + refs.join('；') + '）';
  } else if (rec.definitionEn) {
    meaning += '（英文参考：' + String(rec.definitionEn).slice(0, 60) + '）';
  }
  out.push({ ...base, meaningZh: meaning, source: 'tier2b-structural' });
  bump('tier2b-structural');
}

const real = out.length - (stat['tier2b-structural'] || 0);
const doc = {
  format: 'diwen-l0-zh-meanings/4',
  language: 'zh',
  note: 'L0 字义层 v4：康熙字典 V1.0（古释文）> 汉典 > 康熙包 > 分布式 > 对齐 > 结构兜底',
  sources: [
    { name: 'Kangxi-Dictionary-V1.0', provider: 'cnshD (HuggingFace)', records: kx1Map.size, license: 'CC BY-NC 4.0（仅限非商业）', fields: '古釋義/字結構(IDS)/讀音' },
    { name: 'shunshi-kangxi-core', provider: 'npm', records: Object.keys(kxText2).length, note: '康熙原文补充' },
    { name: '@xiee/zdict', provider: 'npm', records: Object.keys(zdictChars).length, note: '汉典结构化释义' },
    { name: 'Unihan 18.0', provider: 'Unicode', note: '字级元数据 + kIRGHanyuDaZidian/kKangXi 页码' }
  ],
  licenseNotice: '本文件的 kangxi-* 来源字义源自 Kangxi-Dictionary-V1.0，采用 CC BY-NC 4.0（仅限学术研究与非商业使用）。商业使用需另行获取授权或剔除这些字段。',
  chars: out,
  stats: { total: out.length, ...stat, coverageByMeaning: Number((real / out.length).toFixed(4)) }
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

const provDoc = {
  format: 'diwen-hanyu-dazidian-index/1',
  note: 'Unihan kIRGHanyuDaZidian（汉语大字典页码）+ kKangXi 索引；仅页码，不含释文（汉语大字典受版权保护，无开源结构化数据）',
  count: Object.keys(provenance).length,
  index: provenance
};
fs.writeFileSync(CWD + '/data/hanyu-dazidian-index.json', JSON.stringify(provDoc, null, 1), 'utf8');

console.log('\n=== 字义层 v4 ===');
console.log('总字数:', out.length);
for (const [k, v] of Object.entries(stat).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(22)} ${String(v).padStart(6)}  (${(100 * v / out.length).toFixed(1)}%)`);
}
console.log('实质字义覆盖:', (100 * real / out.length).toFixed(2) + '%');
console.log('文件:', (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');

console.log('\n抽样:');
for (const ch of ['人','水','木','心','顧','龘','鼋','一','龍','風','𠀃']) {
  const r = out.find(x => x.char === ch);
  if (r) console.log(`  ${ch} [${r.source}] ${r.meaningZh.slice(0, 66)}`);
}
