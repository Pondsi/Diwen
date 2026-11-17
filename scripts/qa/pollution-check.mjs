// 语法词包 / 表层包 交叉污染回归检查
// 用法：node scripts/qa/pollution-check.mjs
//
// 断言：
//   1) A 方向：没有任何粒子词与本语言表层包里的「实义概念」同形
//      （实义 = 非代词/量化/时间/方位/数词字段，且 BFO 类别为 Process/Object/Site…）
//   2) B 方向：没有任何带标签的键剥出的裸形会撞上本语言粒子词
//   3) 包契约：size 与实际条目数一致、role 均已定义、无死键
//   4) 行为：英文 the / before / all 解析为语法词，不产生概念 id
import { readFileSync, readdirSync } from 'node:fs';
import { matchSurfaces } from '../../src/lexicon/surfaces.js';

const TAGS = new Set(['v','n','t','q','c','m','o','r','h','a','p','x','w','g','b','s','l','f','e','in','out','up','off','on','no','for','at','same']);
function surfaceBase(s) {
  const i = s.lastIndexOf('_');
  if (i < 1) return null;
  const b = s.slice(0, i), t = s.slice(i + 1);
  return TAGS.has(t) && b ? b : null;
}

const roots = JSON.parse(readFileSync('data/roots.json', 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));
const FUNC_FIELD = /^(corePron|quantity|time\d?|time3|space\d?|number)/;
const CONTENT_BFO = new Set(['Process', 'Object', 'ObjectAggregate', 'Site', 'TemporalRegion', 'SpatialRegion', 'Role']);

const langs = readdirSync('data/particles').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('✗ ' + msg); };

let aCount = 0, bCount = 0, contract = 0;
for (const lang of langs) {
  const pPack = JSON.parse(readFileSync('data/particles/' + lang + '.json', 'utf8'));
  const sPack = JSON.parse(readFileSync('data/surfaces/' + lang + '.json', 'utf8'));
  const particles = pPack.particles;
  const concepts = sPack.concepts;

  // 包契约
  if (pPack.size !== Object.keys(particles).length) { contract += 1; fail(`${lang} particles.size=${pPack.size} 实际=${Object.keys(particles).length}`); }
  if (sPack.size !== Object.keys(concepts).length) { contract += 1; fail(`${lang} surfaces.size=${sPack.size} 实际=${Object.keys(concepts).length}`); }
  for (const [w, role] of Object.entries(particles)) {
    if (!pPack.roles[role]) { contract += 1; fail(`${lang} 粒子 ${w} 的 role ${role} 未定义`); }
    if (/^[~-]/.test(w)) { contract += 1; fail(`${lang} 死键 ${w}`); }
  }

  // A 方向
  for (const [w, role] of Object.entries(particles)) {
    const lw = w.toLowerCase();
    for (const [k, id] of Object.entries(concepts)) {
      if (k.startsWith('#')) continue;
      const lk = k.toLowerCase();
      if (lk !== lw && surfaceBase(lk) !== lw) continue;
      const r = byId.get(id);
      if (r && !FUNC_FIELD.test(r.field) && CONTENT_BFO.has(r.bfo_type)) {
        aCount += 1;
        fail(`A ${lang} 粒子 ${w}(${role}) 与实义概念 ${id}:${r.lemma_en} 同形`);
      }
    }
  }

  // B 方向
  const pLowers = new Set(Object.keys(particles).map((w) => w.toLowerCase()));
  for (const k of Object.keys(concepts)) {
    if (k.startsWith('#')) continue;
    const b = surfaceBase(k);
    if (b && pLowers.has(b.toLowerCase())) {
      bCount += 1;
      fail(`B ${lang} 标签键 ${k} 剥出 ${b} 撞上粒子位`);
    }
  }
}

// 行为断言
const probes = [
  ['en', 'the'], ['en', 'before'], ['en', 'all'],
];
for (const [lang, text] of probes) {
  const m = matchSurfaces(text, lang);
  if (m.ids.length !== 0) fail(`行为 ${lang} "${text}" 不应产生概念 id，实际 ${m.ids.join(',')}`);
}
const en = matchSurfaces('The cat and the dog', 'en');
if (en.ids.includes(9)) fail('行为 en "The cat and the dog" 不应含概念 9（the 泄漏）');

console.log('');
console.log(`语言 ${langs.length} | A 违规 ${aCount} | B 违规 ${bCount} | 契约违规 ${contract} | 合计失败 ${failures}`);
console.log(failures === 0 ? 'POLLUTION CHECK OK' : 'POLLUTION CHECK FAILED');
process.exitCode = failures === 0 ? 0 : 1;
