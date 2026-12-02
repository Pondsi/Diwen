// derive-zh-primitives-final.mjs — 中文原语集（混合方案：实证排序 + 语义类别覆盖）
import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const VER = CWD + '/data/zh-sense-candidates-verified.json';
const L0 = CWD + '/data/l0-zh-chars.json';
const OUT = CWD + '/data/zh-primitives.json';

const ver = JSON.parse(fs.readFileSync(VER, 'utf8'));
const l0 = JSON.parse(fs.readFileSync(L0, 'utf8'));
const l0ByChar = new Map(l0.chars.map(c => [c.char, c]));
const HAN = (ch) => { const cp = ch.codePointAt(0); return (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af); };

// ── 1. 模板剥离 + 双频（同 v3）────────────────────────────────
const TEMPLATES = [
  /多用于[^，。；、]*/g, /常用于[^，。；、]*/g, /用于[^，。；、]*/g, /多指[^，。；、]*/g,
  /泛指[^，。；、]*/g, /特指[^，。；、]*/g, /专指[^，。；、]*/g, /喻指[^，。；、]*/g,
  /借指[^，。；、]*/g, /比喻[^，。；、]*/g, /形容[^，。；、]*/g, /古书上指[^，。；、]*/g,
  /古代[^，。；、]*/g, /旧时[^，。；、]*/g, /亦作[^，。；、]*/g, /也作[^，。；、]*/g,
  /亦指[^，。；、]*/g, /也指[^，。；、]*/g, /指的是[^，。；、]*/g, /意思是[^，。；、]*/g,
  /即[^，。；、]*/g, /通[「"'][^」"']*[」"']/g, /同[「"'][^」"']*[」"']/g,
  /的一种[^，。；、]*/g, /一类[^，。；、]*/g, /称为[^，。；、]*/g, /称作[^，。；、]*/g,
  /简称[^，。；、]*/g, /俗称[^，。；、]*/g, /与[^，。；、]*相对/g
];
const META_CHARS = new Set('指表示意即就乃形述喻借泛特专统合称作叫名某等样子状态情况事物东西种般谓描贬褒常如似'.split(''));
const strip = (s) => { let o = s; for (const re of TEMPLATES) o = o.replace(re, '；'); return o; };

const defs = [];
let total = 0;
for (const e of ver.entries) {
  for (const s of e.senses || []) {
    if (s.concept == null) continue;
    const d = (s.definitionZh || '').trim();
    if (!d) continue;
    total++;
    const chars = new Set();
    for (const ch of strip(d)) if (HAN(ch) && !META_CHARS.has(ch)) chars.add(ch);
    if (!chars.size) continue;
    defs.push({ head: new Set([...(e.surface || '')].filter(HAN)), chars });
  }
}
const definer = new Map(), defined = new Map();
for (const { head, chars } of defs) {
  for (const c of chars) definer.set(c, (definer.get(c) || 0) + 1);
  for (const c of head) defined.set(c, (defined.get(c) || 0) + 1);
}

// ── 2. 实证评分 ────────────────────────────────────────────────
const isRadicalChar = (ch) => { const m = l0ByChar.get(ch); return m && m.radicalZh === ch; };
const isSimple = (ch) => { const m = l0ByChar.get(ch); return m && (m.totalStrokes || 99) <= 5; };
const scoreMap = new Map();
for (const [ch, dfq] of definer) {
  const meta = l0ByChar.get(ch);
  const dd = defined.get(ch) || 0;
  const R = dfq / (dd + 1);
  const strokes = meta?.totalStrokes || 30;
  const struct = isRadicalChar(ch) ? 1 : isSimple(ch) ? 0.6 : 0;
  const score = Math.log(1 + dfq) / Math.log(1 + 20000) * 0.55
    + Math.log(1 + R) / Math.log(1 + 500) * 0.15
    + struct * 0.20 + (1 - Math.min(strokes, 30) / 30) * 0.10;
  scoreMap.set(ch, { ch, definer: dfq, defined: dd, ratio: Number(R.toFixed(3)), strokes, struct, score });
}

// ── 3. 语义类别表（中文原生分类，15 类）────────────────────────
// 每类的候选按"语义基本度"人工排定，再按实证分排名取代表
const CATEGORIES = {
  '实体·人': ['人', '己', '他', '女', '身'],
  '实体·物': ['物', '木', '水', '土', '山', '食', '火', '石'],
  '实体·体': ['心', '手', '口', '目', '面', '色', '骨', '血'],
  '数量': ['一', '多', '少', '大', '小', '高', '长', '全'],
  '评价': ['好', '坏', '真', '假', '善', '恶', '美', '丑'],
  '存在·生死': ['有', '无', '生', '死', '存', '活', '灭'],
  '变化': ['变', '发', '分', '成', '化', '转', '改'],
  '移动·方位动作': ['行', '入', '出', '来', '去', '上', '下', '进', '退'],
  '施用·劳作': ['用', '工', '为', '作', '做', '造'],
  '认知': ['想', '知', '见', '看', '听', '感', '觉', '记'],
  '言语': ['言', '说', '音', '文', '书', '话', '词', '名'],
  '空间': ['内', '外', '中', '处', '方', '前', '后', '间', '边'],
  '时间': ['时', '先', '后', '今', '古', '久', '初', '终'],
  '逻辑·模态': ['不', '因', '能', '像', '若', '故', '必', '可'],
  '属性·力': ['力', '气', '色', '重', '轻', '强', '弱', '明', '暗']
};

// ── 4. 混合选点：每类取实证分最高者，再按全局分补齐 ────────────
const chosen = new Map(); // ch -> {category, ...}
const used = new Set();

// 第一轮：每类保底 2 个
for (const [cat, cands] of Object.entries(CATEGORIES)) {
  const ranked = cands
    .map(c => scoreMap.get(c))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  for (const r of ranked.slice(0, 2)) {
    if (!used.has(r.ch)) { used.add(r.ch); chosen.set(r.ch, { ...r, category: cat, selectedBy: 'category-floor' }); }
  }
}
// 第二轮：全局分排序补到 48
const allRanked = [...scoreMap.values()].sort((a, b) => b.score - a.score);
for (const r of allRanked) {
  if (chosen.size >= 48) break;
  if (used.has(r.ch)) continue;
  // 找该字所属类别（若在类别表中）
  let cat = null;
  for (const [c, arr] of Object.entries(CATEGORIES)) if (arr.includes(r.ch)) { cat = c; break; }
  if (!cat) continue; // 只从有类别归属的字中选，避免噪声字
  used.add(r.ch); chosen.set(r.ch, { ...r, category: cat, selectedBy: 'global-rank' });
}

// ── 5. 语法助词 ────────────────────────────────────────────────
const GRAMMAR = ['的', '一', '不', '在', '有', '和', '与', '或', '也', '都', '就', '而', '之', '其', '以', '为', '于', '从', '对', '把', '被', '使', '让', '个', '这', '那', '又', '还', '只', '很'];
const particles = GRAMMAR.filter(ch => scoreMap.has(ch) || l0ByChar.has(ch))
  .map(ch => ({ ch, ...(scoreMap.get(ch) || { definer: 0, defined: 0, ratio: 0, strokes: l0ByChar.get(ch)?.totalStrokes, struct: 0, score: 0 }), role: 'grammatical' }))
  .slice(0, 20);

// ── 6. 覆盖验证：定义中多少比例的字落在原语集或其组合内 ──────────
const primSet = new Set([...chosen.keys(), ...particles.map(p => p.ch)]);
let coveredChars = 0, totalCharInstances = 0;
for (const { chars } of defs) for (const c of chars) { totalCharInstances++; if (primSet.has(c)) coveredChars++; }
const charCoverage = coveredChars / Math.max(1, totalCharInstances);

// 覆盖率：定义中"含至少一个原语字"的比例
let defsWithPrim = 0;
for (const { chars } of defs) { for (const c of chars) if (primSet.has(c)) { defsWithPrim++; break; } }
const defCoverage = defsWithPrim / Math.max(1, defs.length);

const primitives = [...chosen.values()].map(p => ({ ...p, role: 'content' })).sort((a, b) => b.score - a.score);

const result = {
  format: 'diwen-zh-primitives/1',
  language: 'zh',
  method: 'hybrid-empirical-category',
  source: 'zh-sense-candidates-verified.json ' + total + ' 条定义 + Unihan 18.0 字级元数据',
  algorithm: '模板剥离 → definer/defined 双频 → 15 类语义保底 + 全局实证分补齐',
  rationale: '纯实证法对动词/评价词有系统性偏差（词典释义偏描述性），故以语义类别保底补偿',
  stats: {
    definitionsParsed: total,
    definitionsUsable: defs.length,
    definerChars: definer.size,
    categories: Object.keys(CATEGORIES).length,
    primitiveCount: primitives.length,
    particleCount: particles.length,
    charCoverage: Number(charCoverage.toFixed(4)),
    defCoverage: Number(defCoverage.toFixed(4))
  },
  categories: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.filter(c => primSet.has(c))])),
  primitives,
  particles
};

fs.writeFileSync(OUT, JSON.stringify(result, null, 1), 'utf8');

console.log('=== 中文原语集（混合方案）===');
console.log('内容原语 (' + primitives.length + '):', primitives.map(p => p.ch).join(' '));
console.log('\n语法助词 (' + particles.length + '):', particles.map(p => p.ch).join(' '));
console.log('\n类别分布:');
for (const [k, v] of Object.entries(result.categories)) console.log('  ' + k + ' (' + v.length + '): ' + v.join(' '));
console.log('\n=== 覆盖验证 ===');
console.log('定义字符实例覆盖:', (100 * charCoverage).toFixed(1) + '%');
console.log('定义条目覆盖（含≥1原语字）:', (100 * defCoverage).toFixed(1) + '%');
console.log('\n输出:', OUT);
