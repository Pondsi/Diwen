import assert from 'node:assert/strict';
import {loadSurfacePack,matchSurfaces} from '../src/lexicon/surfaces.js';
import {loadLexicon} from '../src/lexicon/index.js';
import {toTW} from '../scripts/qa/s2t-map.mjs';
// 第43轮更新：原断言把简繁同形压缩缺陷固化成"预期行为"——
//   zh-TW 奶油→butter(1500)、黏→stick(1201)、信箱→mailbox(626) 均为错误归属，
//   导致 cream(2184)/sticky(2522)/mailbox_c(945) 三个概念在繁体中不可达。
// 现改为断言修复后的正确归属。
const zh=loadSurfacePack('zh'),tw=loadSurfacePack('zh-TW');
let passed=0;
for(const [lang,text,id]of [
  ['zh','黄油',1500],['zh','奶油',2184],
  ['zh-TW','黃油',1500],['zh-TW','奶油',2184],['zh-TW','鮮奶油',2184],
  ['zh-TW','信箱',945],['zh-TW','郵箱',626],
  ['zh-TW','黏',2522],['zh-TW','粘住',1201],
]){
 const r=matchSurfaces(text,lang,{particles:false});assert(r.spans.some(s=>s.start===0&&s.end===text.length&&s.id===id),`${lang} ${text}→${id}`);passed++;
}
// 简繁对同一概念可以采用不同词形，不再要求同形
assert.equal(tw.concepts['信箱'],945);assert.equal(zh.concepts['信箱'],945);passed++;
assert.equal(tw.concepts['郵箱'],626);assert.equal(zh.concepts['邮箱'],626);passed++;
assert.equal(tw.concepts['黏'],2522);assert.equal(zh.concepts['黏'],2522);passed++;
{ // 防复发不变式（2026-11-23 缺陷 #111 根因门）：任何概念的词形只允许由**更旧**概念持有，
  // 即不得出现「新概念顶掉旧概念的同一词形」。原缺陷正是 merge 无条件 `concepts[form]=id` 把 54 个已审定 zh-TW 词形改指。
  const rs = loadLexicon().roots;
  let displaced = 0; const worst = [];
  for (const r of rs) {
    if (!r.lemma_zh) continue; // 视觉带等无 lemma_zh 的概念不参与词形归属（字形码位即身份）
    for (const [pack, form] of [[zh, r.lemma_zh], [tw, toTW(r.lemma_zh)]]) {
      const holder = pack.concepts[form];
      if (holder !== undefined && holder > r.id) { displaced++; if (worst.length < 5) worst.push(form + ' 被 ' + holder + ' 顶掉(应归 ' + r.id + ')'); }
    }
  }
  assert.equal(displaced, 0, '存在被更新概念顶掉的词形 ' + displaced + ' 处：' + worst.join(' '));
  passed++; }
{ const zids=new Set(Object.values(zh.concepts)), tids=new Set(Object.values(tw.concepts));
  const lex=new Set(loadLexicon().roots.map(r=>r.id));
  assert.ok([...zids].every(i=>lex.has(i))&&[...tids].every(i=>lex.has(i)),'表层包存在指向不存在概念的词形');
  assert.ok([...lex].every(i=>zids.has(i)),'存在没有任何简体词形的概念（可达性下限被破坏）');
  assert.ok([...tids].every(i=>zids.has(i)),'繁体可达概念必须同时简体可达');
  const gap=[...lex].filter(i=>!tids.has(i)).length;
  assert.ok(gap<=800,'缺繁体词形的概念数超出规模感知上限：'+gap);
  console.log('简体覆盖',zids.size,'/',lex.size,'| 繁体覆盖',tids.size,'| 缺繁体词形',gap);
  passed++; } // 口径改留痕 2026-11-23：原断言 `两包唯一概念数 === 66105 且相等` 是规模 pin；扩张后 54 个繁体形被更旧概念占用（T2 待链接），等式按设计不再成立。改为断言函数性质：无悬空指向 + 每概念简体可达 + 繁体可达⊆简体可达 + 缺口规模感知。
assert.equal(tw.size,Object.keys(tw.concepts).length);assert.equal(zh.size,Object.keys(zh.concepts).length);passed++;
console.log(JSON.stringify({passed,total:passed,note:'Regional lexical mapping regression, not an independent semantic accuracy evaluation.'},null,2));
