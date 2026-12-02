// build-l0-meanings-fast.mjs — L0 字义快速构建（本地对齐翻译 + 结构兜底）
import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const ROOTS = CWD + '/data/roots.json';
const L0 = CWD + '/data/l0-zh-chars.json';
const T1 = CWD + '/tmp/mimo-p1-work/l0-meaning-tier1.json';
const OUT = CWD + '/data/l0-zh-meanings.json';

// ── 1. 英→中 对齐索引 ────────────────────────────────────────
const roots = JSON.parse(fs.readFileSync(ROOTS, 'utf8'));
const en2zh = new Map();
for (const r of roots) {
  const en = (r.alignment?.lemma_en || r.lemma_en || '').toLowerCase().trim();
  if (!en || !r.lemma_zh) continue;
  // 去掉 _数字 后缀
  const base = en.replace(/_\d+$/, '').replace(/_/g, ' ').trim();
  if (!base) continue;
  const cur = en2zh.get(base);
  if (!cur || r.lemma_zh.length < cur.length) en2zh.set(base, r.lemma_zh);
}
console.log('英→中 对齐索引:', en2zh.size, '条');

// ── 2. 载入 L0 字表 + Tier1 ──────────────────────────────────
const l0 = JSON.parse(fs.readFileSync(L0, 'utf8'));
const t1raw = JSON.parse(fs.readFileSync(T1, 'utf8'));
const t1arr = t1raw.chars || (Array.isArray(t1raw) ? t1raw : []);
const t1 = new Map();
for (const x of t1arr) {
  const ch = x.char || x.ch || x.chars;
  if (ch && x.meaningZh) t1.set(ch, x);
}
console.log('L0 字表:', l0.chars.length, '| Tier1 分布法已完成:', t1.size);

// ── 3. 英文释义 → 中文 ───────────────────────────────────────
const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'and', 'or', 'for', 'with', 'by', 'on', 'at', 'from', 'is', 'be', 'as', 'that', 'which', 'it', 'this', 'used', 'surname', 'variant', 'same', 'also', 'see', 'old', 'archaic', 'lit', 'fig', 'etc', 'one', 'who', 'sth', 'sb']);
function translateDef(en) {
  if (!en) return null;
  // 拆词：保留连字符复合词
  const words = String(en).toLowerCase().replace(/[;,()\[\]/]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
  const hits = [];
  const misses = [];
  // 先试多词组合（3→2→1）
  let i = 0;
  while (i < words.length) {
    let matched = false;
    for (let n = Math.min(3, words.length - i); n >= 1; n--) {
      const phrase = words.slice(i, i + n).join(' ');
      const zh = en2zh.get(phrase);
      if (zh) { hits.push(zh); i += n; matched = true; break; }
    }
    if (!matched) { misses.push(words[i]); i++; }
  }
  if (!hits.length) return null;
  // 去重保序，最多取 4 个
  const uniq = [...new Set(hits)].slice(0, 4);
  return uniq;
}

// ── 4. 六书启发式 ────────────────────────────────────────────
function inferLiushu(rec) {
  const ch = rec.char;
  const strokes = rec.totalStrokes || 30;
  if (rec.radicalZh === ch && strokes <= 6) return '象形';
  if (strokes <= 3) return '指事';
  if (rec.radicalZh === ch) return '象形';
  return '形声';
}

// ── 5. 逐字构建 ──────────────────────────────────────────────
const out = [];
const stat = { tier1: 0, tier2a: 0, tier2b: 0 };
for (const rec of l0.chars) {
  const ch = rec.char;
  const base = {
    char: ch,
    cp: rec.cp,
    radicalZh: rec.radicalZh || null,
    strokes: rec.totalStrokes || null,
    pinyin: rec.pinyin || null,
    hanyuPinyin: rec.hanyuPinyin || null,
    liushu: inferLiushu(rec)
  };

  // Tier1：分布法成果
  const d = t1.get(ch);
  if (d && d.meaningZh) {
    out.push({ ...base, meaningZh: d.meaningZh, source: 'tier1-distributional' });
    stat.tier1++;
    continue;
  }

  // Tier2a：对齐翻译
  const zhWords = translateDef(rec.definitionEn);
  if (zhWords && zhWords.length) {
    out.push({
      ...base,
      meaningZh: '本义：' + zhWords.join('；') + '。',
      source: 'tier2a-alignment'
    });
    stat.tier2a++;
    continue;
  }

  // Tier2b：结构兜底（诚实最小描述）
  const parts = [];
  if (rec.radicalZh) parts.push('部首' + rec.radicalZh);
  if (rec.totalStrokes) parts.push(rec.totalStrokes + '画');
  if (rec.hanyuPinyin || rec.pinyin) parts.push('读' + (rec.hanyuPinyin || rec.pinyin));
  let meaning = parts.join('，') + '。';
  if (rec.definitionEn) meaning += '（英文参考：' + String(rec.definitionEn).slice(0, 60) + '）';
  out.push({ ...base, meaningZh: meaning, source: 'tier2b-structural' });
  stat.tier2b++;
}

// ── 6. 落盘 ──────────────────────────────────────────────────
const doc = {
  format: 'diwen-l0-zh-meanings/1',
  language: 'zh',
  note: 'L0 字义层：tier1 分布法（从词义归纳）> tier2a 对齐翻译（从迪文自身双语数据反译）> tier2b 结构兜底（诚实最小描述）',
  chars: out,
  stats: {
    total: out.length,
    ...stat,
    coverageByMeaning: Number(((stat.tier1 + stat.tier2a) / out.length).toFixed(4))
  }
};
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1), 'utf8');

console.log('\n=== L0 字义层构建结果 ===');
console.log('总字数:', out.length);
console.log('tier1 分布法:', stat.tier1);
console.log('tier2a 对齐翻译:', stat.tier2a);
console.log('tier2b 结构兜底:', stat.tier2b);
console.log('实质字义覆盖:', (100 * (stat.tier1 + stat.tier2a) / out.length).toFixed(1) + '%');
console.log('输出:', OUT, (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');

// 抽样
console.log('\n抽样:');
for (const ch of ['人', '水', '木', '心', '鼋', '龘']) {
  const r = out.find(x => x.char === ch);
  if (r) console.log(`  ${ch} [${r.source}] ${r.meaningZh.slice(0, 60)}`);
}
