// derive-zh-primitives-v3.mjs — 中文原语实证推导（激进模板剥离 + 结构校验）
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

// ── 1. 定义模板（整段剥离，含其后内容直到标点）────────────────
// 这些是"词典写作套式"，不是语义
const TEMPLATES = [
  /多用于[^，。；、]*/g,
  /常用于[^，。；、]*/g,
  /用于[^，。；、]*/g,
  /多指[^，。；、]*/g,
  /泛指[^，。；、]*/g,
  /特指[^，。；、]*/g,
  /专指[^，。；、]*/g,
  /喻指[^，。；、]*/g,
  /借指[^，。；、]*/g,
  /比喻[^，。；、]*/g,
  /形容[^，。；、]*/g,
  /古书上指[^，。；、]*/g,
  /古代[^，。；、]*/g,
  /旧时[^，。；、]*/g,
  /亦作[^，。；、]*/g,
  /也作[^，。；、]*/g,
  /亦指[^，。；、]*/g,
  /也指[^，。；、]*/g,
  /指的是[^，。；、]*/g,
  /意思是[^，。；、]*/g,
  /即[^，。；、]*/g,
  /通[「"'][^」"']*[」"']/g,
  /同[「"'][^」"']*[」"']/g,
  /的一种[^，。；、]*/g,
  /一类[^，。；、]*/g,
  /称为[^，。；、]*/g,
  /称作[^，。；、]*/g,
  /简称[^，。；、]*/g,
  /俗称[^，。；、]*/g,
  /与[^，。；、]*相对/g,
];

// 定义元语言字符黑名单（纯格式字，非语义）
const META_CHARS = new Set('指表示意即就乃形述喻借泛特专统合称作叫名某等样子状态情况事物东西种般谓描贬褒常如似等'.split(''));

function stripTemplates(s) {
  let out = s;
  for (const re of TEMPLATES) out = out.replace(re, '；');
  return out;
}

// ── 2. 解析定义 ────────────────────────────────────────────────
const defs = [];
let total = 0;
for (const e of ver.entries) {
  for (const s of e.senses || []) {
    if (s.concept == null) continue;
    const d = (s.definitionZh || '').trim();
    if (!d) continue;
    total++;
    const stripped = stripTemplates(d);
    const chars = new Set();
    for (const ch of stripped) if (HAN(ch) && !META_CHARS.has(ch)) chars.add(ch);
    if (!chars.size) continue;
    const head = new Set([...(e.surface || '')].filter(HAN));
    defs.push({ surface: e.surface, head, chars });
  }
}
console.log('定义总数:', total, '| 剥离模板后有效:', defs.length);

// ── 3. 双频 ────────────────────────────────────────────────────
const definer = new Map(), defined = new Map();
for (const { head, chars } of defs) {
  for (const c of chars) definer.set(c, (definer.get(c) || 0) + 1);
  for (const c of head) defined.set(c, (defined.get(c) || 0) + 1);
}
console.log('定义力字种:', definer.size, '| 被定义字种:', defined.size);

// ── 4. 结构原语判定：部首即字 / 独体（无人可拆）────────────────
// 部首字 = radical === char（如 人 大 小 口 木）
// 独体近似 = 笔画 ≤ 5
const isRadicalChar = (ch) => {
  const m = l0ByChar.get(ch);
  return m && m.radicalZh === ch;
};
const isSimple = (ch) => {
  const m = l0ByChar.get(ch);
  return m && (m.totalStrokes || 99) <= 5;
};

// ── 5. 评分 ────────────────────────────────────────────────────
const cand = [];
for (const [ch, dfq] of definer) {
  const meta = l0ByChar.get(ch);
  const dd = defined.get(ch) || 0;
  const R = dfq / (dd + 1);
  const strokes = meta?.totalStrokes || 30;
  const struct = isRadicalChar(ch) ? 1 : isSimple(ch) ? 0.6 : 0;
  const score = Math.log(1 + dfq) / Math.log(1 + 20000) * 0.55
              + Math.log(1 + R) / Math.log(1 + 500) * 0.15
              + struct * 0.20
              + (1 - Math.min(strokes, 30) / 30) * 0.10;
  cand.push({
    ch, definer: dfq, defined: dd, ratio: Number(R.toFixed(3)), strokes,
    isRadicalChar: isRadicalChar(ch), isSimple: isSimple(ch), struct: Number(struct.toFixed(2)),
    radical: meta?.radicalZh || null, pinyin: meta?.pinyin || null,
    score: Number(score.toFixed(6))
  });
}
cand.sort((a, b) => b.score - a.score);

// ── 6. 分类 ────────────────────────────────────────────────────
const GRAMMAR = new Set('的了是在和与或也都就还又很太没有一个这那什么之其所以但是如果虽然而并且则于以被把给让使得从到向对于关于按照通过不为过们着'.split(''));
const content = cand.filter(c => !GRAMMAR.has(c.ch));
const grammar = cand.filter(c => GRAMMAR.has(c.ch));

const PRIM_N = 48, GRAM_N = 17;
const primitives = content.slice(0, PRIM_N);
const particles = grammar.slice(0, GRAM_N);

const result = {
  format: 'diwen-zh-primitives/1',
  language: 'zh',
  method: 'empirical-derivation-v3',
  source: 'zh-sense-candidates-verified.json ' + total + ' 条定义',
  algorithm: '整段剥离词典模板 → definer/defined 双频 → 定义力比 R(c) → 结构原语（部首字/独体）加权',
  stats: {
    definitionsParsed: total,
    definitionsUsable: defs.length,
    definerChars: definer.size,
    definedChars: defined.size,
    templatesCount: TEMPLATES.length,
    metaCharsCount: META_CHARS.size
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
console.log('\n=== 前 24 明细 ===');
console.log('字  定义力 被定义  比值  笔画 部首字 独体 部首');
for (const p of primitives.slice(0, 24)) {
  console.log(`${p.ch}  ${String(p.definer).padStart(5)} ${String(p.defined).padStart(5)} ${String(p.ratio).padStart(6)} ${String(p.strokes).padStart(3)}   ${p.isRadicalChar ? '✓' : ' '}     ${p.isSimple ? '✓' : ' '}   ${p.radical || '-'}`);
}
console.log('\n输出:', OUT);
