// derive-zh-primitives-v2.mjs — 中文原语实证推导（剥离定义元语言）
import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const VER = CWD + '/data/zh-sense-candidates-verified.json';
const L0 = CWD + '/data/l0-zh-chars.json';
const OUT = CWD + '/data/zh-primitives.json';

const ver = JSON.parse(fs.readFileSync(VER, 'utf8'));
const l0 = JSON.parse(fs.readFileSync(L0, 'utf8'));
const l0ByChar = new Map(l0.chars.map(c => [c.char, c]));

const HAN = (ch) => {
  const cp = ch.codePointAt(0);
  return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af);
};

// ── 1. 定义元语言（实证：定义开头的高频套式）─────────────────────
// 这些词是"用来写定义的词"，不是被定义的意义原子
const META_PHRASES = [
  '指的是', '指代', '指称', '表示', '意思是', '意即', '即', '就是', '乃是',
  '形容', '描述', '比喻', '喻指', '借指', '泛指', '特指', '专指', '统称', '合称',
  '用来', '用于', '用于指', '称为', '称作', '叫做', '名为', '名为',
  '一种', '一类', '某种', '某种', '某', '等等', '等', '的样子', '的状态',
  '行为', '动作', '过程', '方式', '方法', '情况', '情形', '事物', '东西'
];
// 单字元语言（定义套式中的高频功能字，不作为原语）
const META_CHARS = new Set('指表示意即就乃是形容述喻借泛特专统合称作用为叫名某等样子状态情况事物东西种般谓'.split(''));

// ── 2. 解析定义 ────────────────────────────────────────────────
const defs = [];
let total = 0;
for (const e of ver.entries) {
  for (const s of e.senses || []) {
    if (s.concept == null) continue;
    let d = (s.definitionZh || '').trim();
    if (!d) continue;
    total++;
    // 剥离元语言前缀
    let stripped = d;
    for (const mp of META_PHRASES) {
      if (stripped.startsWith(mp)) { stripped = stripped.slice(mp.length).replace(/^[，、：:的]/, ''); }
    }
    const chars = new Set();
    for (const ch of stripped) if (HAN(ch)) chars.add(ch);
    if (chars.size === 0) continue;
    // 词头字（被定义词的主语素）
    const headChars = new Set([...(e.surface || '')].filter(HAN));
    defs.push({ surface: e.surface, head: headChars, chars });
  }
}
console.log('定义总数:', total, '| 有效剥离后:', defs.length);

// ── 3. 双频统计 ────────────────────────────────────────────────
// definer[c]：字 c 作为"定义成分"出现的定义数（定义力）
// defined[c]：字 c 作为"被定义词主素"出现的定义数（被定义度）
const definer = new Map(), defined = new Map();
for (const { head, chars } of defs) {
  for (const c of chars) if (!META_CHARS.has(c)) definer.set(c, (definer.get(c) || 0) + 1);
  for (const c of head) defined.set(c, (defined.get(c) || 0) + 1);
}
console.log('定义力字种:', definer.size, '| 被定义字种:', defined.size);

// ── 4. 定义力比 R(c) = definer / (defined + 1) ─────────────────
// R 高 = 主要用来定义别人，很少被定义 = 原语候选
const cand = [];
for (const [ch, dfq] of definer) {
  const meta = l0ByChar.get(ch);
  const dd = defined.get(ch) || 0;
  const R = dfq / (dd + 1);
  const strokes = meta?.totalStrokes || 30;
  // 综合分：定义力对数 + 比值对数 - 笔画惩罚
  const score = Math.log(1 + dfq) / Math.log(1 + 20000)
              + 0.5 * Math.log(1 + R) / Math.log(1 + 500)
              + 0.15 * (1 - Math.min(strokes, 30) / 30);
  cand.push({
    ch, definer: dfq, defined: dd, ratio: Number(R.toFixed(3)), strokes,
    score: Number(score.toFixed(6)),
    hasL0: !!meta, radical: meta?.radicalZh || null, pinyin: meta?.pinyin || null
  });
}
cand.sort((a, b) => b.score - a.score);

// ── 5. 分类：语法助词 vs 内容原语 ──────────────────────────────
const GRAMMAR = new Set('的了是在和与或也都就还又很太没有一个这那什么之其所以但是如果虽然而并且则于以被把给让使得从到向对于关于按照通过不为过们'.split(''));
const content = cand.filter(c => !GRAMMAR.has(c.ch));
const grammar = cand.filter(c => GRAMMAR.has(c.ch));

// ── 6. 取 48 内容 + 17 语法（规模对齐 NSM 65，但完全中文实证）──
const PRIM_N = 48, GRAM_N = 17;
const primitives = content.slice(0, PRIM_N);
const particles = grammar.slice(0, GRAM_N);

const result = {
  format: 'diwen-zh-primitives/1',
  language: 'zh',
  method: 'empirical-derivation-v2',
  source: 'zh-sense-candidates-verified.json',
  algorithm: '剥离定义元语言 → definer/defined 双频 → 定义力比 R(c) 排序',
  stats: {
    definitionsParsed: total,
    definitionsUsable: defs.length,
    definerChars: definer.size,
    definedChars: defined.size,
    metaPhrases: META_PHRASES.length,
    metaChars: META_CHARS.size
  },
  primitives: primitives.map(p => ({ ...p, role: 'content' })),
  particles: particles.map(p => ({ ...p, role: 'grammatical' })),
  top100: content.slice(0, 100)
};

fs.writeFileSync(OUT, JSON.stringify(result, null, 1), 'utf8');

console.log('\n=== 中文内容原语 (48) ===');
console.log(primitives.map(p => p.ch).join(' '));
console.log('\n=== 中文语法助词 (17) ===');
console.log(particles.map(p => p.ch).join(' '));
console.log('\n=== 前 20 明细 ===');
console.log('字  定义力  被定义  比值   笔画  部首  拼音');
for (const p of primitives.slice(0, 20)) {
  console.log(`${p.ch}   ${String(p.definer).padStart(5)}   ${String(p.defined).padStart(5)}   ${String(p.ratio).padStart(6)}   ${String(p.strokes).padStart(3)}   ${p.radical || '-'}     ${p.pinyin || '-'}`);
}
console.log('\n输出:', OUT);
