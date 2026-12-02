// build-l0-meanings-v6.mjs — 字义层 v6：纯可商用源（Wikisource 康熙 PD + 康熙包 MIT + Unihan）
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const M = CWD + '/tmp/mimo-p1-work/node_modules';
const L0 = CWD + '/data/l0-zh-chars.json';
const KXWS = CWD + '/data/kangxi-gutenberg.json';
const UNI = CWD + '/tmp/mimo-p1-work/unihan';
const OUT = CWD + '/data/l0-zh-meanings.json';

// ── 源 1：自建康熙（公有领域）─────────────────────────────
const kws = JSON.parse(fs.readFileSync(KXWS, 'utf8'));
const kwsMap = new Map(kws.chars.map(c => [c.char, c]));
console.log('自建康熙(PD):', kwsMap.size);

// ── 源 2：shunshi-kangxi-core（MIT 可商用）─────────────────
const kxText2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/kangxi-text.json.gz')).toString());
const kxDefs2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/defs.json.gz')).toString());
const kxStruct2 = JSON.parse(zlib.gunzipSync(fs.readFileSync(M + '/shunshi-kangxi-core/data/struct.json.gz')).toString());
console.log('康熙包(MIT):', Object.keys(kxText2).length);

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
const PRI = /[【《](玉篇|爾雅|廣雅|釋名|廣韻|集韻|方言|說文|六書)[】》]([^【〔《]{2,100})/;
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
  for (const seg of body.split(/[。]/).map(x => x.replace(/^[\s\S]*?[】》]/, '').replace(/^[：:\s]+/, '').trim())) if (looksLikeDef(seg)) return seg;
  return null;
}
const VARIANT_RES = [
  /([\u4e00-\u9fff\u3400-\u4dbf])古作/u,
  /(?:同|本作|正作|或作|亦作|俗作|卽|即)\s*([\u4e00-\u9fff\u3400-\u4dbf\u{20000}-\u{323af}])/u,
  /([\u4e00-\u9fff\u3400-\u4dbf])\s*字?\s*(?:之)?\s*(?:譌|訛|異體|古字|本字)/u,
  /俗\s*([\u4e00-\u9fff\u3400-\u4dbf])\s*字/u
];
function pickVariant(t, self) {
  if (!t) return null;
  for (const re of VARIANT_RES) { const m = String(t).match(re); if (m && m[1] && m[1] !== self) return m[1]; }
  return null;
}
function pickPron(t) {
  if (!t) return null;
  const m = String(t).match(/音([\u4e00-\u9fff])/);
  if (!m) return null;
  const src = String(t).match(/《([^》]{1,8})》/);
  return { 音: m[1], 出處: src ? src[1] : null };
}

// 英→中 对齐（Unihan 英文 → 迪文自身中文）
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

function liushu(rec) {
  const strokes = rec.totalStrokes || 30;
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
const variantLinks = [];

for (const rec of l0.chars) {
  const ch = rec.char;
  const kw = kwsMap.get(ch);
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
    if (idx.hanyuDazidian) base.hanyuDazidianRef = idx.hanyuDazidian;
    if (idx.kangxi) base.kangxiRef = idx.kangxi;
  }

  // 康熙文本：优先自建 PD 版权威，其次 MIT 包
  const textA = kw?.text || '';
  const textB = kxText2[ch] || '';
  const kxText = textA.length >= textB.length ? textA : textB;
  const srcTag = textA.length >= textB.length ? 'ws' : 'pkg';

  const sw = pickShuowen(kxText);
  if (sw) { out.push({ ...base, meaningZh: '本义：' + sw + '（说文解字）', source: 'kangxi-shuowen-' + srcTag }); bump('kangxi-shuowen-' + srcTag); continue; }
  const pr = pickPriority(kxText);
  if (pr) { out.push({ ...base, meaningZh: '康熙字典：' + pr, source: 'kangxi-classic-' + srcTag }); bump('kangxi-classic-' + srcTag); continue; }
  const f1 = pickFirst(kxText);
  if (f1) { out.push({ ...base, meaningZh: '康熙字典：' + f1, source: 'kangxi-text-' + srcTag }); bump('kangxi-text-' + srcTag); continue; }
  const kd = kxDefs2[ch];
  if (kd) {
    const f = String(kd).split('；').map(x => x.trim()).filter(x => x.length >= 3).slice(0, 3);
    if (f.length) { out.push({ ...base, meaningZh: f.join('；'), source: 'kangxi-pkg-defs' }); bump('kangxi-pkg-defs'); continue; }
  }
  const vt = pickVariant(kxText, ch);
  if (vt) {
    out.push({ ...base, meaningZh: '「' + vt + '」的异体/古字（康熙字典）', source: 'kangxi-variant-ref', variantOf: vt });
    variantLinks.push({ ch, target: vt });
    bump('kangxi-variant-ref'); continue;
  }
  const tr = translateEn(rec.definitionEn);
  if (tr) { out.push({ ...base, meaningZh: '本义：' + tr.join('；') + '。', source: 'unihan-alignment' }); bump('unihan-alignment'); continue; }
  const pn = pickPron(kxText);
  if (pn) {
    out.push({ ...base, meaningZh: '康熙字典仅注音：音' + pn.音 + (pn.出處 ? '（《' + pn.出處 + '》）' : '') + '；义阙', source: 'kangxi-pron-only' });
    bump('kangxi-pron-only'); continue;
  }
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

// 异体传递
const byChar = new Map(out.map(c => [c.char, c]));
let prop = 0;
for (const { ch, target } of variantLinks) {
  const t = byChar.get(target), me = byChar.get(ch);
  if (!t || !me) continue;
  if (t.source === 'tier2b-structural' || t.source === 'kangxi-pron-only') continue;
  me.meaningZh = t.meaningZh + '（经异体「' + target + '」）';
  me.source = 'variant-propagated';
  prop++;
}

const st2 = {};
for (const c of out) st2[c.source] = (st2[c.source] || 0) + 1;
const real = out.length - (st2['tier2b-structural'] || 0) - (st2['kangxi-pron-only'] || 0);

const doc = {
  format: 'diwen-l0-zh-meanings/6',
  language: 'zh',
  license: 'ALL-COMMERCIAL-SAFE',
  sources: [
    { name: 'Wikisource 康熙字典', provider: 'zh.wikisource.org (3,224页)', license: '公有领域 + CC BY-SA 4.0', records: kwsMap.size, usable: 'commercial' },
    { name: 'shunshi-kangxi-core', provider: 'npm v0.1.1', license: 'MIT', records: Object.keys(kxText2).length, usable: 'commercial' },
    { name: 'Unihan 18.0', provider: 'Unicode', license: 'Unicode License (permissive)', usable: 'commercial' }
  ],
  excluded: [
    { name: 'Kangxi-Dictionary-V1.0', reason: 'CC BY-NC 4.0 非商业' },
    { name: '@xiee/zdict (汉典)', reason: '数据源自 zdic.net，商用许可不明确' }
  ],
  note: 'L0 字义层 v6：纯可商用源。自建康熙（公有领域）为主，康熙包（MIT）补充，Unihan 对齐兜底',
  chars: out,
  stats: {
    total: out.length, ...st2,
    meaningBearing: out.length - (st2['tier2b-structural'] || 0) - (st2['kangxi-pron-only'] || 0),
    coverageByMeaning: Number((real / out.length).toFixed(4)),
    variantPropagated: prop
  }
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

console.log('\n=== 字义层 v6（纯可商用）===');
console.log('总字数:', out.length);
for (const [k, v] of Object.entries(st2).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${k.padEnd(24)} ${String(v).padStart(6)}  (${(100 * v / out.length).toFixed(1)}%)`);
}
console.log('异体传递:', prop);
console.log('真实字义覆盖:', (100 * real / out.length).toFixed(2) + '%');
console.log('（含注音）信息覆盖:', (100 * (out.length - (st2['tier2b-structural'] || 0)) / out.length).toFixed(2) + '%');
console.log('文件:', (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');
console.log('\n抽样:');
for (const ch of ['人','水','顧','龘','𠀃','龍','一']) {
  const r = out.find(x => x.char === ch);
  if (r) console.log(`  ${ch} [${r.source}] ${r.meaningZh.slice(0, 62)}`);
}
