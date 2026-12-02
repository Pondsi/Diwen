// build-l0-meanings-v5.mjs — 字义层 v5：增加异体关系与注音层，最大化诚实覆盖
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

const kx1Arr = JSON.parse(fs.readFileSync(KX1, 'utf8')).data;
const kx1Map = new Map();
for (const r of kx1Arr) if (r['字']) kx1Map.set(r['字'], r);

const kxText2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/kangxi-text.json.gz')).toString());
const kxDefs2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/defs.json.gz')).toString());
const kxStruct2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/struct.json.gz')).toString());
const zdict = (await import('file:///' + M.replace(/\\/g, '/') + '/@xiee/zdict/js/zdict.js')).default;
const zdictChars = zdict.chars || {};

const HAN = (ch) => { const cp = ch.codePointAt(0); return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af); };
const BAD_PAT = /^(康熙|筆画|部外|〔|【|·|𠀤|\d)/;
const isPron = (s) => /切[，,。]?\s*(音|同|又)?/.test(s) && s.replace(/[切音同又\s，,。]/g, '').length < 12;
const looksLikeDef = (s) => {
  if (!s || s.length > 140) return false;
  if (BAD_PAT.test(s) || isPron(s) || /^[·\d]/.test(s)) return false;
  if (!HAN(s[0])) return false;
  if (/[也曰謂貌為]$/.test(s) && s.length >= 2) return true;
  return s.length >= 6;
};
function pickShuowen(t) {
  if (!t) return null;
  const m = String(t).match(/[【《]說文(?:解字)?[】》]([^【〔《]+)/);
  if (!m) return null;
  const s = m[1].trim().replace(/^[〇\s]+/, '').split(/[【〔《]/)[0].trim();
  return s.length >= 2 && s.length <= 150 ? s : null;
}
const PRI = /[【《](玉篇|爾雅|廣雅|釋名|廣韻|集韻|方言|說文)[】》]([^【〔《]{2,100})/;
function pickPriority(t) {
  if (!t) return null;
  const m = String(t).match(PRI);
  if (!m) return null;
  const s = m[2].replace(/〔[^〕]*〕/g, '').replace(/[𠀤𢍜]/g, '').trim().split(/[。]/)[0].trim();
  return looksLikeDef(s) ? s : null;
}
function pickFirst(t) {
  if (!t) return null;
  const body = String(t).replace(/[《][^》]*切[^》]*[》]/g, '').replace(/〔[^〕]*〕/g, '').replace(/[𠀤𢍜]/g, '');
  for (const seg of body.split(/[。]/).map(x => x.replace(/^[\s\S]*?[】》]/, '').trim())) if (looksLikeDef(seg)) return seg;
  return null;
}
// 异体/古字关系（注意语义方向：X古作Y ⇒ Y 是 X 的古字，目标取 X）
const VARIANT_RES = [
  /([\u4e00-\u9fff\u3400-\u4dbf])古作/u,
  /(?:同|本作|正作|或作|亦作|俗作|即)\s*([\u4e00-\u9fff\u3400-\u4dbf\u{20000}-\u{323af}])/u,
  /([\u4e00-\u9fff\u3400-\u4dbf])\s*字?\s*(?:之)?\s*(?:譌|訛|異體|古字|本字)/u,
  /俗\s*([\u4e00-\u9fff\u3400-\u4dbf])\s*字/u
];
function pickVariant(t, self) {
  if (!t) return null;
  const s = String(t);
  for (const re of VARIANT_RES) {
    const m = s.match(re);
    if (m && m[1] && m[1] !== self) return m[1];
  }
  return null;
}
function pickPron(t) {
  if (!t) return null;
  const m = String(t).match(/音([\u4e00-\u9fff])/);
  if (!m) return null;
  const src = String(t).match(/《([^》]{1,8})》/);
  return { 音: m[1], 出處: src ? src[1] : null };
}
function zdictMeaning(ch) {
  const e = zdictChars[ch];
  if (!e) return null;
  for (const [, senses] of Object.entries(e)) {
    if (!Array.isArray(senses)) continue;
    const o = senses.slice(0, 3).map(s => String(s).replace(/～/g, ch).trim()).filter(t => t.length >= 3);
    if (o.length) return o;
  }
  return null;
}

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

function liushu(rec, k1) {
  const ids = k1?.['字結構'] || '';
  const compound = /[⿰-⿻]/.test(ids);
  const strokes = rec.totalStrokes || 30;
  if (ids && !compound) return strokes <= 3 ? '指事' : '象形';
  if (ids && compound) return '形声';
  const st = kxStruct2[rec.char];
  if (st === '独体') return strokes <= 3 ? '指事' : '象形';
  if (st === '合体') return '形声';
  if (rec.radicalZh === rec.char && strokes <= 6) return '象形';
  if (strokes <= 3) return '指事';
  return '形声';
}

const out = [];
const stat = {};
const bump = k => { stat[k] = (stat[k] || 0) + 1; };
const provenance = {};
const variantLinks = [];  // 供后续传递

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

  const sw = pickShuowen(kxText);
  if (sw) { out.push({ ...base, meaningZh: '本义：' + sw + '（说文解字）', source: 'kangxi-shuowen' }); bump('kangxi-shuowen'); continue; }
  const pr = pickPriority(kxText);
  if (pr) { out.push({ ...base, meaningZh: '康熙字典：' + pr, source: 'kangxi-classic' }); bump('kangxi-classic'); continue; }
  const f1 = pickFirst(kxText);
  if (f1) { out.push({ ...base, meaningZh: '康熙字典：' + f1, source: 'kangxi-text' }); bump('kangxi-text'); continue; }
  const zd = zdictMeaning(ch);
  if (zd) { out.push({ ...base, meaningZh: zd.join('；'), source: 'zdict-han-dian' }); bump('zdict-han-dian'); continue; }
  const kd = kxDefs2[ch];
  if (kd) {
    const f = String(kd).split('；').map(x => x.trim()).filter(x => x.length >= 3).slice(0, 3);
    if (f.length) { out.push({ ...base, meaningZh: f.join('；'), source: 'kangxi-pkg-defs' }); bump('kangxi-pkg-defs'); continue; }
  }
  if (t1.has(ch)) { out.push({ ...base, meaningZh: t1.get(ch), source: 'tier1-distributional' }); bump('tier1-distributional'); continue; }
  // P7 异体/古字关系（新增）
  const vt = pickVariant(kxText, ch);
  if (vt) {
    out.push({ ...base, meaningZh: '「' + vt + '」的异体/古字（康熙字典）', source: 'kangxi-variant-ref', variantOf: vt });
    variantLinks.push({ ch, target: vt });
    bump('kangxi-variant-ref'); continue;
  }
  const tr = translateEn(rec.definitionEn);
  if (tr) { out.push({ ...base, meaningZh: '本义：' + tr.join('；') + '。', source: 'tier2a-alignment' }); bump('tier2a-alignment'); continue; }
  // P9 注音层（新增，诚实但信息量低）
  const pn = pickPron(kxText);
  if (pn) {
    out.push({
      ...base,
      meaningZh: '康熙字典仅注音：音' + pn.音 + (pn.出處 ? '（《' + pn.出處 + '》）' : '') + '；义阙',
      source: 'kangxi-pron-only'
    });
    bump('kangxi-pron-only'); continue;
  }
  // P10 结构兜底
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

// ── 异体目标传递：把目标字的释义传给引用字 ───────────────────
const byChar = new Map(out.map(c => [c.char, c]));
let prop = 0;
for (const { ch, target } of variantLinks) {
  const t = byChar.get(target);
  const me = byChar.get(ch);
  if (!t || !me) continue;
  if (t.source === 'tier2b-structural' || t.source === 'kangxi-pron-only') continue;
  me.meaningZh = t.meaningZh + '（经异体「' + target + '」）';
  me.source = 'tier3-variant';
  prop++;
}

const real = out.length - (stat['tier2b-structural'] || 0) - (stat['kangxi-pron-only'] || 0);
const st2 = {};
for (const c of out) st2[c.source] = (st2[c.source] || 0) + 1;

const doc = {
  format: 'diwen-l0-zh-meanings/5',
  language: 'zh',
  note: 'L0 字义层 v5：康熙说文 > 康熙字书 > 康熙原文 > 汉典 > 康熙包 > 分布式 > 异体引用 > 对齐 > 注音层 > 结构兜底',
  sources: [
    { name: 'Kangxi-Dictionary-V1.0', provider: 'cnshD (HuggingFace)', records: kx1Map.size, license: 'CC BY-NC 4.0（非商业）', fields: '古釋義/字結構/讀音' },
    { name: 'shunshi-kangxi-core', provider: 'npm', records: Object.keys(kxText2).length },
    { name: '@xiee/zdict', provider: 'npm', records: Object.keys(zdictChars).length },
    { name: 'Unihan 18.0', provider: 'Unicode', note: '字级元数据 + 页码索引' }
  ],
  licenseNotice: 'kangxi-* 来源字义源自 Kangxi-Dictionary-V1.0（CC BY-NC 4.0，仅限学术与非商业）。商业使用需剔除该来源或另行授权。',
  chars: out,
  stats: {
    total: out.length,
    ...st2,
    meaningBearing: out.length - (st2['tier2b-structural'] || 0) - (st2['kangxi-pron-only'] || 0),
    coverageByMeaning: Number((real / out.length).toFixed(4)),
    variantPropagated: prop
  }
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

fs.writeFileSync(CWD + '/data/hanyu-dazidian-index.json', JSON.stringify({
  format: 'diwen-hanyu-dazidian-index/1',
  note: 'Unihan kIRGHanyuDaZidian 页码 + kKangXi 页码；仅索引不含释文（汉语大字典受版权保护，经 hf-mirror/ModelScope/npm 多源检索确认无开源结构化释文）',
  count: Object.keys(provenance).length,
  index: provenance
}, null, 1), 'utf8');

console.log('=== 字义层 v5 ===');
console.log('总字数:', out.length);
for (const [k, v] of Object.entries(st2).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(22)} ${String(v).padStart(6)}  (${(100 * v / out.length).toFixed(1)}%)`);
}
console.log('异体传递:', prop);
console.log('有真实字义覆盖:', (100 * real / out.length).toFixed(2) + '%');
console.log('（含注音层）信息覆盖:', (100 * (out.length - (st2['tier2b-structural'] || 0)) / out.length).toFixed(2) + '%');
console.log('文件:', (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');
console.log('\n抽样:');
for (const ch of ['人','水','顧','龘','𠀃','𠀓','龍']) {
  const r = out.find(x => x.char === ch);
  if (r) console.log(`  ${ch} [${r.source}] ${r.meaningZh.slice(0, 64)}`);
}
