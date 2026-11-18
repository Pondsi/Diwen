import assert from 'node:assert/strict';
import {loadSurfacePack,matchSurfaces} from '../src/lexicon/surfaces.js';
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
assert.equal(new Set(Object.values(tw.concepts)).size,3257);assert.equal(new Set(Object.values(zh.concepts)).size,3257);passed++; // round181 T3 batch5-8：3167→3257唯一概念全覆盖（简繁同步，zh.size3371/tw.size3355）
assert.equal(tw.size,Object.keys(tw.concepts).length);assert.equal(zh.size,Object.keys(zh.concepts).length);passed++;
console.log(JSON.stringify({passed,total:passed,note:'Regional lexical mapping regression, not an independent semantic accuracy evaluation.'},null,2));
