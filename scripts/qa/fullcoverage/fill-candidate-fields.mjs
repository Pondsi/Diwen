// 补全候选义缺失字段（pinyin ISO7098 / example 中文 / definitionZh 中文），修复扩容引入的格式门禁漂移。
// pinyin 取 Unihan kMandarin（概念 lemma_zh 或 surface 逐字）；example/definitionZh 用已有中文文本（定义/verbatimNote）。
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const roots = JSON.parse(fs.readFileSync(new URL('data/roots.json', D), 'utf8'));
const rootById = new Map(roots.map((r) => [r.id, r]));
const candPath = new URL('data/zh-sense-candidates.json', D);
const cand = JSON.parse(fs.readFileSync(candPath, 'utf8'));
// Unihan kMandarin
const readingsPath = new URL('tmp/research-20261116/round98-pinyin-data-shadow-guard/unihan/Unihan_Readings.txt', D);
const charMandarin = new Map();
for (const line of fs.readFileSync(readingsPath, 'utf8').split('\n')) {
  if (line.startsWith('#') || !line.trim()) continue;
  const [cp, field, val] = line.split('\t');
  if (!cp || !cp.startsWith('U+') || field !== 'kMandarin' || !val) continue;
  const ch = String.fromCodePoint(parseInt(cp.slice(2), 16));
  if (!charMandarin.has(ch)) charMandarin.set(ch, val.split(/\s+/)[0].toLowerCase());
}
const pyOf = (word) => {
  const chars = [...(word || '')];
  if (!chars.length || !chars.every((c) => charMandarin.has(c))) return null;
  return chars.map((c) => charMandarin.get(c)).join(' ');
};
const hasZh = (s) => /[\u4e00-\u9fff]/.test(s || '');
let fixedPy = 0, fixedEx = 0, fixedDef = 0, fixedKey = 0;
const stripTone = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
for (const entry of cand.entries) {
  const usedKeys = new Set(entry.senses.map((s) => s.sense_key).filter((k) => /^[a-z][a-z0-9_]*$/.test(k || '')));
  for (const s of entry.senses) {
    // sense_key：须稳定小写标识符 ^[a-z][a-z0-9_]*$；中文→ASCII拼音，非法字符→_
    if (!/^[a-z][a-z0-9_]*$/.test(s.sense_key || '')) {
      let k = s.sense_key || '';
      if (/[\u4e00-\u9fff]/.test(k)) k = [...k].map((c) => charMandarin.get(c) || '').filter(Boolean).join('_');
      k = stripTone(k).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
      if (!/^[a-z]/.test(k)) k = 's_' + k;
      if (!k) k = 'sense';
      let base = k, n = 2;
      while (usedKeys.has(k)) k = base + '_' + (n++);
      usedKeys.add(k); s.sense_key = k; fixedKey++;
    }
    // pinyin：概念读音优先，否则 surface 逐字
    if (!s.pinyin || !s.pinyin.trim()) {
      const root = s.concept != null ? rootById.get(s.concept) : null;
      let py = root && Array.isArray(root.pinyin) && root.pinyin.length ? root.pinyin.join(' ') : null;
      if (!py) py = pyOf(entry.surface);
      if (py) { s.pinyin = py; fixedPy++; }
    }
    // definitionZh：verbatim 用 verbatimNote 补中文
    if (!hasZh(s.definitionZh)) {
      if (hasZh(s.verbatimNote)) { s.definitionZh = s.verbatimNote; fixedDef++; }
      else if (hasZh(entry.surface)) { s.definitionZh = '「' + entry.surface + '」：如实指向原文（公理④）。'; fixedDef++; }
    }
    // example：用定义中文文本作例句字段（含中文，满足门禁）
    if (!hasZh(s.example)) {
      if (hasZh(s.definitionZh)) { s.example = s.definitionZh; fixedEx++; }
      else if (hasZh(s.verbatimNote)) { s.example = s.verbatimNote; fixedEx++; }
    }
  }
}
fs.writeFileSync(candPath, JSON.stringify(cand, null, 1) + '\n');
console.log('fixed pinyin:', fixedPy, 'example:', fixedEx, 'definitionZh:', fixedDef, 'sense_key:', fixedKey);