// derive-zh-primitives.mjs — 从 215K 定义实证推导中文原语集
// 方法：定义文档频率 (DF) + 定义依赖图 + SCC 循环检测 + 最小源点集
import fs from 'node:fs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const VER = CWD + '/data/zh-sense-candidates-verified.json';
const L0 = CWD + '/data/l0-zh-chars.json';
const OUT = CWD + '/data/zh-primitives.json';

const ver = JSON.parse(fs.readFileSync(VER, 'utf8'));
const l0 = JSON.parse(fs.readFileSync(L0, 'utf8'));
const l0ByChar = new Map(l0.chars.map(c => [c.char, c]));

// 1. 收集所有定义
const defs = [];        // {surface, senseKey, def, chars:Set}
const singleCharDef = new Map(); // char -> [defs]
let total = 0;
for (const e of ver.entries) {
  for (const s of e.senses || []) {
    if (s.concept == null) continue;
    const d = (s.definitionZh || '').trim();
    if (!d) continue;
    total++;
    const chars = new Set();
    for (const ch of d) {
      const cp = ch.codePointAt(0);
      // 只取汉字（含扩展区）
      if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af)) chars.add(ch);
    }
    defs.push({ surface: e.surface, def: d, chars });
    if (e.surface && e.surface.length === 1) {
      if (!singleCharDef.has(e.surface)) singleCharDef.set(e.surface, []);
      singleCharDef.get(e.surface).push(d);
    }
  }
}
console.log('定义总数:', total, '| 单字概念定义:', singleCharDef.size);

// 2. 文档频率 DF（一个汉字出现在多少条定义中）
const df = new Map();
const dfSurfaceRatio = new Map(); // 该字作为词头出现的定义中，含它的比例（自指检测）
for (const { chars } of defs) {
  for (const c of chars) df.set(c, (df.get(c) || 0) + 1);
}
console.log('参与定义的不同汉字:', df.size);

// 3. 定义依赖图：字 c -> 五行同字定义中出现的高频字
//    对每个有单字定义的字 c，其定义为 D(c)，边 c -> 每个 D(c) 中的字
const edges = new Map(); // c -> Set<chars>
for (const [ch, defList] of singleCharDef) {
  const set = new Set();
  for (const d of defList) {
    for (const x of d) {
      const cp = x.codePointAt(0);
      if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x323af)) {
        if (x !== ch) set.add(x);
      }
    }
  }
  edges.set(ch, set);
}
console.log('定义依赖图节点:', edges.size);

// 4. SCC（Tarjan）检测循环定义
let idx = 0;
const stack = [], onStack = new Set(), index = new Map(), low = new Map();
const sccs = [];
function strongconnect(v) {
  index.set(v, idx); low.set(v, idx); idx++;
  stack.push(v); onStack.add(v);
  for (const w of (edges.get(v) || [])) {
    if (!edges.has(w)) continue;
    if (!index.has(w)) { strongconnect(w); low.set(v, Math.min(low.get(v), low.get(w))); }
    else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
  }
  if (low.get(v) === index.get(v)) {
    const comp = [];
    let w;
    do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== v);
    sccs.push(comp);
  }
}
for (const v of edges.keys()) if (!index.has(v)) strongconnect(v);
const nontrivialSCC = sccs.filter(c => c.length > 1);
console.log('SCC 总数:', sccs.length, '| 非平凡（循环定义）:', nontrivialSCC.length);
if (nontrivialSCC.length) {
  console.log('循环样例:', nontrivialSCC.slice(0, 5).map(c => c.join('→')).join(' | '));
}

// 5. 最小源点集：在 SCC 凝聚图上，入度为 0 的分量
const sccOf = new Map();
sccs.forEach((comp, i) => comp.forEach(c => sccOf.set(c, i)));
const indeg = new Array(sccs.length).fill(0);
for (const [v, ws] of edges) {
  for (const w of ws) {
    if (!sccOf.has(w)) continue;
    const a = sccOf.get(v), b = sccOf.get(w);
    if (a !== b) indeg[b]++;
  }
}
const sourceComps = [];
sccs.forEach((comp, i) => { if (indeg[i] === 0) sourceComps.push(comp); });
const sourceChars = sourceComps.flat();
console.log('源点分量数:', sourceComps.length, '| 源点字数:', sourceChars.length);

// 6. 综合排序：DF 高 + 是源点/浅层 + 笔画少 + 有 L0 数据
const scored = [];
for (const [ch, freq] of df) {
  const meta = l0ByChar.get(ch);
  if (!meta) continue;
  const strokes = meta.totalStrokes || 30;
  const isSource = sourceChars.includes(ch);
  const isSingleDef = singleCharDef.has(ch);
  // 评分：DF 权 0.6，源点加成 0.2，笔画简洁 0.2
  const dfNorm = freq / Math.max(1, df.get('的') || df.get('是') || 10000);
  const strokeScore = 1 - Math.min(strokes, 30) / 30;
  const score = 0.6 * Math.log(1 + freq) / Math.log(1 + 200000)
              + 0.2 * (isSource ? 1 : 0)
              + 0.2 * strokeScore;
  scored.push({ ch, df: freq, strokes, isSource, isSingleDef, score: Number(score.toFixed(6)) });
}
scored.sort((a, b) => b.score - a.score);

// 7. 分层：语法助词 / 内容原语
const GRAMMATICAL = new Set('的了是在和与或也都就还又很太不没有一个这那什么我你他她它们之其所以因为但是如果虽然而并且则于以被把给让使得从到向对于关于按照通过'.split(''));
const contentPrimitives = scored.filter(s => !GRAMMATICAL.has(s.ch));
const grammaticalParticles = scored.filter(s => GRAMMATICAL.has(s.ch));

// 8. 取前 48 内容原语 + 前 17 语法助词 = 65（与 NSM 规模对齐但完全是中文实证推导）
const PRIMITIVE_N = 48;
const GRAMMAR_N = 17;
const primitives = contentPrimitives.slice(0, PRIMITIVE_N);
const particles = grammaticalParticles.slice(0, GRAMMAR_N);

// 9. 过滤：纯数字/标点噪声
const clean = (arr) => arr.filter(x => /[\u4e00-\u9fff\u3400-\u4dbf]/.test(x.ch));

const result = {
  format: 'diwen-zh-primitives/1',
  language: 'zh',
  method: 'empirical-derivation',
  source: 'zh-sense-candidates-verified.json 215067 条定义',
  algorithm: 'DF ranking + definition dependency graph + Tarjan SCC + source-component extraction',
  stats: {
    definitionsParsed: total,
    distinctChars: df.size,
    singleCharDefs: singleCharDef.size,
    sccTotal: sccs.length,
    nontrivialSCC: nontrivialSCC.length,
    sourceComps: sourceComps.length,
    sourceChars: sourceChars.length
  },
  primitives: clean(primitives).map(p => ({ ...p, role: 'content' })),
  particles: clean(particles).map(p => ({ ...p, role: 'grammatical' })),
  // 完整候选池供审计
  top100: clean(scored).slice(0, 100)
};

fs.writeFileSync(OUT, JSON.stringify(result, null, 1), 'utf8');

console.log('\n=== 中文原语集（实证推导）===');
console.log('内容原语 (48):', result.primitives.map(p => p.ch).join(' '));
console.log('\n语法助词 (17):', result.particles.map(p => p.ch).join(' '));
console.log('\n循环定义检测:', nontrivialSCC.length ? '⚠️ 存在 ' + nontrivialSCC.length + ' 个循环' : '✅ 无循环');
console.log('输出:', OUT);
