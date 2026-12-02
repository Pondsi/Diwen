// build-l0-meanings-v3.mjs — 字义层 v3：修正康熙抽取质量 + 恢复对齐翻译兜底
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const M = CWD + '/tmp/mimo-p1-work/node_modules';
const L0 = CWD + '/data/l0-zh-chars.json';
const T1 = CWD + '/tmp/mimo-p1-work/l0-meaning-tier1.json';
const UNI = CWD + '/tmp/mimo-p1-work/unihan';
const OUT = CWD + '/data/l0-zh-meanings.json';

const kangxiText = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/kangxi-text.json.gz')).toString());
const kangxiDefs = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/defs.json.gz')).toString());
const kangxiStruct = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/struct.json.gz')).toString());
const zdict = (await import('file:///' + M.replace(/\\/g, '/') + '/@xiee/zdict/js/zdict.js')).default;
const zdictChars = zdict.chars || {};

const HAN = (ch) => { const cp = ch.codePointAt(0); return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af); };

// ── 康熙提取（严格质量过滤）──────────────────────────────────
const BAD_PAT = /^(康熙|筆画|部外|〔|【|·|𠀤|\d)/;
const isPronunciation = (s) => /切[，,。]?\s*(音|同|又)?/.test(s) && s.replace(/[切音同又\s，,。]/g, '').length < 12;
const looksLikeDef = (s) => {
  if (!s || s.length > 120) return false;
  if (BAD_PAT.test(s)) return false;
  if (isPronunciation(s)) return false;
  if (/^[·\d]/.test(s)) return false;
  if (!HAN(s[0])) return false;
  // 古典释义典型结尾：也/曰/謂/貌/為/名
  if (/[也曰謂貌為]$/.test(s) && s.length >= 2) return true;
  return s.length >= 6;
};

function extractShuowen(text) {
  if (!text) return null;
  const m = String(text).match(/【說文(?:解字)?】([^【〔]+)/);
  if (!m) return null;
  let s = m[1].trim().replace(/^[〇\s]+/, '');
  if (!s || s.length < 2) return null;
  const cut = s.split(/[【〔]/)[0].trim();
  return cut.length >= 2 && cut.length <= 150 ? cut : null;
}

// 康熙原文：优先源引用（玉篇/爾雅/廣雅/釋名/廣韻），再退到首个像释义的句子
const PRIORITY_SRC = /【(玉篇|爾雅|廣雅|釋名|廣韻|集韻|說文|方言|急就篇)】([^【〔]{2,80})/;
function firstKangxiSense(text) {
  if (!text) return null;
  const str = String(text);
  // 优先采信字书释义
  const pm = str.match(PRIORITY_SRC);
  if (pm) {
    let s = pm[2].replace(/〔[^〕]*〕/g, '').replace(/[𠀤𢍜]/g, '').trim();
    // 只取到第一个句号
    s = s.split(/[。]/)[0].trim();
    if (looksLikeDef(s)) return s;
  }
  // 退路：跳过头部与反切，找首个像释义的句子
  let body = str.replace(/^【[^】]*】【[^】]*】./, '').replace(/〔[^〕]*〕/g, '');
  const segs = body.split(/[。]/).map(x => x.replace(/^[\s\S]*?】/, '').replace(/[𠀤𢍜]/g, '').trim());
  for (const seg of segs) {
    if (looksLikeDef(seg)) return seg;
  }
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

// ── 英→中 对齐索引（兜底层）────────────────────────────────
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
  const words = String(en).toLowerCase().replace(/[;,()[\]/]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
  const hits = []; let i = 0;
  while (i < words.length) {
    let ok = false;
    for (let n = Math.min(3, words.length - i); n >= 1; n--) {
      const zh = en2zh.get(words.slice(i, i + n).join(' '));
      if (zh) { hits.push(zh); i += n; ok = true; break; }
    }
    if (!ok) i++;
  }
  const uniq = [...new Set(hits)].slice(0, 4);
  return uniq.length ? uniq : null;
}

// ── 汉语大字典页码索引 ──────────────────────────────────────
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

const liushu = (rec) => {
  const st = kangxiStruct[rec.char];
  const strokes = rec.totalStrokes || 30;
  if (st === '独体') return strokes <= 3 ? '指事' : '象形';
  if (st === '合体') return '形声';
  if (rec.radicalZh === rec.char && strokes <= 6) return '象形';
  if (strokes <= 3) return '指事';
  return '形声';
};

const out = [];
const stat = {};
const bump = k => { stat[k] = (stat[k] || 0) + 1; };
const provenance = {};

for (const rec of l0.chars) {
  const ch = rec.char;
  const base = {
    char: ch, cp: rec.cp,
    radicalZh: rec.radicalZh || null,
    strokes: rec.totalStrokes || null,
    pinyin: rec.pinyin || null,
    hanyuPinyin: rec.hanyuPinyin || null,
    liushu: liushu(rec)
  };
  const idx = hdzIndex.get(ch);
  if (idx) {
    provenance[ch] = idx;
    if (idx.hanyuDazidian) base.hanyuDazidianRef = idx.hanyuDazidian;
    if (idx.kangxi) base.kangxiRef = idx.kangxi;
  }

  // P1 康熙【說文】本义
  const kw = extractShuowen(kangxiText[ch]);
  if (kw) { out.push({ ...base, meaningZh: '本义：' + kw + '（说文解字）', source: 'kangxi-shuowen' }); bump('kangxi-shuowen'); continue; }
  // P2 汉典多义项
  const zd = zdictMeaning(ch);
  if (zd) { out.push({ ...base, meaningZh: zd.join('；'), source: 'zdict-han-dian' }); bump('zdict-han-dian'); continue; }
  // P3 康熙原文首个真释义
  const ks = firstKangxiSense(kangxiText[ch]);
  if (ks) { out.push({ ...base, meaningZh: '康熙字典：' + ks, source: 'kangxi-text' }); bump('kangxi-text'); continue; }
  // P4 康熙包释义
  const kd = kangxiDefs[ch];
  if (kd) {
    const first = String(kd).split('；').map(x => x.trim()).filter(x => x.length >= 3).slice(0, 3);
    if (first.length) { out.push({ ...base, meaningZh: first.join('；'), source: 'kangxi-pkg-defs' }); bump('kangxi-pkg-defs'); continue; }
  }
  // P5 分布式归纳
  if (t1.has(ch)) { out.push({ ...base, meaningZh: t1.get(ch), source: 'tier1-distributional' }); bump('tier1-distributional'); continue; }
  // P6 对齐翻译
  const tr = translateEn(rec.definitionEn);
  if (tr) { out.push({ ...base, meaningZh: '本义：' + tr.join('；') + '。', source: 'tier2a-alignment' }); bump('tier2a-alignment'); continue; }
  // P7 结构兜底
  const parts = [];
  if (rec.radicalZh) parts.push('部首' + rec.radicalZh);
  if (rec.totalStrokes) parts.push(rec.totalStrokes + '画');
  if (rec.hanyuPinyin || rec.pinyin) parts.push('读' + (rec.hanyuPinyin || rec.pinyin));
  let meaning = parts.join('，') + '。';
  if (rec.definitionEn) meaning += '（英文参考：' + String(rec.definitionEn).slice(0, 60) + '）';
  out.push({ ...base, meaningZh: meaning, source: 'tier2b-structural' });
  bump('tier2b-structural');
}

const real = out.length - (stat['tier2b-structural'] || 0);
const doc = {
  format: 'diwen-l0-zh-meanings/3',
  language: 'zh',
  note: 'L0 字义层 v3：康熙说文 > 汉典 > 康熙原文 > 康熙包释义 > 分布式归纳 > 对齐翻译 > 结构兜底。康熙抽取加质量门（剔除反切/笔画元数据）',
  sources: ['Unihan 18.0', 'shunshi-kangxi-core', '@xiee/zdict'],
  chars: out,
  stats: { total: out.length, ...stat, coverageByMeaning: Number((real / out.length).toFixed(4)) }
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

const provDoc = {
  format: 'diwen-hanyu-dazidian-index/1',
  note: 'Unihan kIRGHanyuDaZidian（汉语大字典页码）+ kKangXi 索引；仅页码，不含释文',
  count: Object.keys(provenance).length,
  index: provenance
};
fs.writeFileSync(CWD + '/data/hanyu-dazidian-index.json', JSON.stringify(provDoc, null, 1), 'utf8');

console.log('=== 字义层 v3 ===');
console.log('总字数:', out.length);
for (const [k, v] of Object.entries(stat).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(22)} ${String(v).padStart(6)}  (${(100 * v / out.length).toFixed(1)}%)`);
}
console.log('实质字义覆盖:', (100 * real / out.length).toFixed(2) + '%');
console.log('\n抽样:');
for (const ch of ['人','水','木','心','顧','龘','鼋','一']) {
  const r = out.find(x => x.char === ch);
  if (r) console.log(`  ${ch} [${r.source}] ${r.meaningZh.slice(0, 64)}`);
}
