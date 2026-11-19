// 草案拼音 Unihan 交叉验证（零模型）。比对 1-D 策展拼音 vs Unihan kMandarin/kHanyuPinyin 权威读音。
// 用法：node scripts/qa/fullcoverage/verify-drafts.mjs
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readingsPath = new URL('tmp/research-20261116/round98-pinyin-data-shadow-guard/unihan/Unihan_Readings.txt', D);
const charReadings = new Map();
for (const line of fs.readFileSync(readingsPath, 'utf8').split('\n')) {
  if (line.startsWith('#') || !line.trim()) continue;
  const [cp, field, val] = line.split('\t');
  if (!cp || !cp.startsWith('U+')) continue;
  const ch = String.fromCodePoint(parseInt(cp.slice(2), 16));
  if (!charReadings.has(ch)) charReadings.set(ch, new Set());
  const set = charReadings.get(ch);
  if (field === 'kMandarin') { for (const r of val.split(/\s+/)) if (r) set.add(r.toLowerCase()); }
  else if (field === 'kHanyuPinyin') { for (const part of val.split(/\s+/)) { const r = part.split(':').pop(); if (r) set.add(r.toLowerCase()); } }
}
// 声调数字→标记 归一（kHanyuPinyin 用数字调如 yi1）
const toneMap = { a: ['ā', 'á', 'ǎ', 'à', 'a'], e: ['ē', 'é', 'ě', 'è', 'e'], i: ['ī', 'í', 'ǐ', 'ì', 'i'], o: ['ō', 'ó', 'ǒ', 'ò', 'o'], u: ['ū', 'ú', 'ǔ', 'ù', 'u'], ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ', 'ü'] };
function numToMark(syl) {
  const m = syl.match(/^([a-zü]+)([1-5])$/); if (!m) return syl;
  let base = m[1]; const tone = parseInt(m[2], 10);
  if (tone === 5) return base;
  // 标调规则：a/o/e 优先，其次 i/u 并列标后
  let idx = -1;
  for (const v of ['a', 'o', 'e']) { const i = base.indexOf(v); if (i >= 0) { idx = i; break; } }
  if (idx < 0) { const iu = base.indexOf('iu'); if (iu >= 0) idx = iu + 1; else { for (let i = base.length - 1; i >= 0; i--) if ('iuü'.includes(base[i])) { idx = i; break; } } }
  if (idx < 0) return base;
  const ch = base[idx]; const marked = (toneMap[ch] || [ch])[tone - 1] || ch;
  return base.slice(0, idx) + marked + base.slice(idx + 1);
}
const normSet = new Map();
for (const [ch, set] of charReadings) { const ns = new Set(); for (const r of set) { ns.add(r); ns.add(numToMark(r)); } normSet.set(ch, ns); }
// 读草案
const fcDir = new URL('tmp/fullcoverage/', D);
let checked = 0, match = 0, mismatch = 0, noData = 0;
const mismatches = [];
for (const f of fs.readdirSync(fcDir).filter((x) => /^drafts-shard-\d+\.json$/.test(x))) {
  const j = JSON.parse(fs.readFileSync(new URL(f, fcDir), 'utf8'));
  for (const d of Object.values(j.results || {})) {
    if (d.type !== 'content') continue;
    for (const s of d.senses || []) {
      const py = Array.isArray(s.pinyin) ? s.pinyin : [];
      const chars = [...(s.lemma_zh || d.word)];
      for (let i = 0; i < py.length && i < chars.length; i++) {
        checked++;
        const rs = normSet.get(chars[i]);
        if (!rs || rs.size === 0) { noData++; continue; }
        if (rs.has(py[i].toLowerCase())) match++;
        else { mismatch++; if (mismatches.length < 30) mismatches.push({ word: d.word, lemma: s.lemma_zh, char: chars[i], model: py[i], unihan: [...rs].slice(0, 6) }); }
      }
    }
  }
}
console.log(JSON.stringify({ checked, match, mismatch, noData, matchRate: checked ? +(match / (match + mismatch || 1)).toFixed(4) : 0, mismatches }, null, 1));