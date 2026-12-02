// build-l0-meanings-v2.mjs — 字义层 v2：康熙/汉典/Unihan 多源合一
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const M = CWD + '/tmp/mimo-p1-work/node_modules';
const L0 = CWD + '/data/l0-zh-chars.json';
const T1 = CWD + '/tmp/mimo-p1-work/l0-meaning-tier1.json';
const UNI = CWD + '/tmp/mimo-p1-work/unihan';
const OUT = CWD + '/data/l0-zh-meanings.json';
const PROV = CWD + '/data/hanyu-dazidian-index.json';

// ── 1. 康熙原文 ──────────────────────────────────────────────
const kangxiText = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/kangxi-text.json.gz')).toString());
const kangxiDefs = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/defs.json.gz')).toString());
const kangxiStruct = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/struct.json.gz')).toString());
console.log('康熙原文:', Object.keys(kangxiText).length, '| 康熙包释义:', Object.keys(kangxiDefs).length, '| 结构:', Object.keys(kangxiStruct).length);

// ── 2. 汉典（zdict）──────────────────────────────────────────
const zdict = (await import('file:///' + M.replace(/\\/g, '/') + '/@xiee/zdict/js/zdict.js')).default;
const zdictChars = zdict.chars || {};
console.log('汉典字数:', Object.keys(zdictChars).length);

// ── 3. 从康熙原文提取说文/本义 ──────────────────────────────
function extractShuowen(text) {
  if (!text) return null;
  // 【說文】XXX【... 或 【說文解字】...
  const m = text.match(/【說文(?:解字)?】([^【]+)/);
  if (m) return m[1].trim();
  return null;
}
function firstKangxiSense(text) {
  if (!text) return null;
  // 去掉头部标记，取第一个释义段
  let s = text.replace(/^【[^】]*】【[^】]*】\s*\S+\s*/, '').trim();
  s = s.replace(/〔[^〕]*〕/g, '');      // 去〔古文〕
  s = s.replace(/【[^】]*】/g, '；');     // 韵书标记转分隔
  s = s.replace(/[𠀤𢍜]/g, '');
  const parts = s.split(/[。；]/).map(x => x.trim()).filter(x => x.length >= 4);
  return parts.length ? parts[0] : null;
}

// ── 4. 汉典释义合并 ─────────────────────────────────────────
function zdictMeaning(ch) {
  const e = zdictChars[ch];
  if (!e) return null;
  const out = [];
  for (const [py, senses] of Object.entries(e)) {
    if (!Array.isArray(senses)) continue;
    for (const s of senses.slice(0, 3)) {
      const t = String(s).replace(/[～]/g, ch).trim();
      if (t && t.length >= 3) out.push(t);
    }
    break; // 只取第一个读音的义项
  }
  return out.length ? out : null;
}

// ── 5. Unihan 汉语大字典页码索引（provenance）───────────────
const hdzIndex = new Map(); // char -> {page, kangxi}
{
  const rl = readline.createInterface({ input: fs.createReadStream(UNI + '/Unihan_DictionaryIndices.txt', 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || line.startsWith('#')) continue;
    const [cp, field, val] = line.split('\t');
    if (field !== 'kIRGHanyuDaZidian' && field !== 'kKangXi') continue;
    let ch; try { ch = String.fromCodePoint(parseInt(cp.replace('U+', ''), 16)); } catch { continue; }
    if (!hdzIndex.has(ch)) hdzIndex.set(ch, {});
    const rec = hdzIndex.get(ch);
    if (field === 'kIRGHanyuDaZidian') rec.hanyuDazidian = val.trim();
    else rec.kangxi = val.trim();
  }
}
console.log('汉语大字典页码索引:', hdzIndex.size);

// ── 6. 载入 L0 + tier1 ──────────────────────────────────────
const l0 = JSON.parse(fs.readFileSync(L0, 'utf8'));
const t1raw = JSON.parse(fs.readFileSync(T1, 'utf8'));
const t1 = new Map();
for (const x of (t1raw.chars || t1raw)) {
  const ch = x.char || x.ch || x.chars;
  if (ch && x.meaningZh) t1.set(ch, x.meaningZh);
}

// ── 7. 六书（康熙结构优先）──────────────────────────────────
function liushu(rec) {
  const st = kangxiStruct[rec.char];
  const strokes = rec.totalStrokes || 30;
  if (st === '独体') {
    if (strokes <= 3) return '指事';
    return '象形';
  }
  if (st === '合体') return '形声';
  if (rec.radicalZh === rec.char && strokes <= 6) return '象形';
  if (strokes <= 3) return '指事';
  return '形声';
}

// ── 8. 逐字合成 ─────────────────────────────────────────────
const out = [];
const stat = {};
const bump = (k) => { stat[k] = (stat[k] || 0) + 1; };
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
    base.hanyuDazidianRef = idx.hanyuDazidian || null;
    base.kangxiRef = idx.kangxi || null;
  }

  // P1: 康熙【說文】本义
  const kw = extractShuowen(kangxiText[ch]);
  if (kw && kw.length >= 2 && kw.length <= 200) {
    out.push({ ...base, meaningZh: '本义：' + kw + '（说文解字）', source: 'kangxi-shuowen' });
    bump('kangxi-shuowen'); continue;
  }
  // P2: 汉典多义项（质量高，现代释义）
  const zd = zdictMeaning(ch);
  if (zd) {
    out.push({ ...base, meaningZh: zd.slice(0, 3).join('；'), source: 'zdict-han-dian' });
    bump('zdict-han-dian'); continue;
  }
  // P3: 康熙原文首义
  const ks = firstKangxiSense(kangxiText[ch]);
  if (ks) {
    out.push({ ...base, meaningZh: '本义（康熙字典）：' + ks, source: 'kangxi-text' });
    bump('kangxi-text'); continue;
  }
  // P4: 康熙包释义
  const kd = kangxiDefs[ch];
  if (kd && String(kd).length >= 4) {
    const first = String(kd).split('；').filter(x => x.trim().length >= 3).slice(0, 3);
    if (first.length) {
      out.push({ ...base, meaningZh: first.join('；'), source: 'kangxi-pkg-defs' });
      bump('kangxi-pkg-defs'); continue;
    }
  }
  // P5: 分布式归纳（已有）
  if (t1.has(ch)) {
    out.push({ ...base, meaningZh: t1.get(ch), source: 'tier1-distributional' });
    bump('tier1-distributional'); continue;
  }
  // P6: 结构兜底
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
  format: 'diwen-l0-zh-meanings/2',
  language: 'zh',
  note: 'L0 字义层 v2：康熙说文 > 汉典 > 康熙原文 > 康熙包释义 > 分布式归纳 > 结构兜底',
  sources: ['Unihan 18.0', 'shunshi-kangxi-core (康熙字典原文)', '@xiee/zdict (汉典)'],
  chars: out,
  stats: {
    total: out.length,
    ...stat,
    coverageByMeaning: Number((real / out.length).toFixed(4))
  }
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

const provDoc = {
  format: 'diwen-hanyu-dazidian-index/1',
  note: 'Unihan kIRGHanyuDaZidian（汉语大字典页码）与 kKangXi（康熙字典页码）索引。仅页码引用，不含释文（汉语大字典受版权保护，无开源结构化数据）',
  count: Object.keys(provenance).length,
  index: provenance
};
fs.writeFileSync(PROV, JSON.stringify(provDoc, null, 1), 'utf8');

console.log('\n=== 字义层 v2 结果 ===');
console.log('总字数:', out.length);
for (const [k, v] of Object.entries(stat).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(22)} ${String(v).padStart(6)}  (${(100 * v / out.length).toFixed(1)}%)`);
}
console.log('实质字义覆盖:', (100 * real / out.length).toFixed(2) + '%');
console.log('输出:', OUT, (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');
console.log('汉语大字典索引:', PROV, (fs.statSync(PROV).size / 1024).toFixed(0) + 'KB');

console.log('\n抽样:');
for (const ch of ['人', '水', '木', '心', '顧', '龘', '鼋']) {
  const r = out.find(x => x.char === ch);
  if (r) console.log(`  ${ch} [${r.source}] ${r.meaningZh.slice(0, 70)}`);
}
