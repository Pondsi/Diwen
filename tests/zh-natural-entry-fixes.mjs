import assert from 'node:assert/strict';
import {loadSurfacePack,matchSurfaces} from '../src/lexicon/surfaces.js';
// 第43轮更新：原断言把"死 tag 条目 + 自然词形缺失"当作正确状态固化了（如要求 泥 必须不存在、
// 掌聲_v 必须可命中）。这些是简繁同形压缩缺陷的症状，已修复。此处改为断言修复后的正确行为。
const pack=loadSurfacePack('zh-TW');let passed=0;
for(const [text,id]of [['鼓掌',2778],['掌聲',1952],['泥',1135],['土',537],['勺子',506],['湯匙',2748],['鮮奶油',2184],['線上',221],['網路',233],['文檔',467],['文件',312]]){
 const r=matchSurfaces(text,'zh-TW',{pack,particles:false});assert(r.spans.some(s=>s.start===0&&s.end===text.length&&s.id===id),text);passed++;
}
const r=matchSurfaces('觀眾鼓掌，掌聲響起。','zh-TW',{pack,particles:false});
assert(r.spans.some(s=>s.surface==='鼓掌'&&s.id===2778));passed++;
assert(r.spans.some(s=>s.surface==='掌聲'&&s.id===1952));passed++;
assert.equal(new Set(Object.values(pack.concepts)).size,3257);passed++; // round181 T3 batch5-8：3167→3257唯一概念全覆盖（zh.size3371，补松树1150）
assert.equal(pack.size,Object.keys(pack.concepts).length);passed++;
// 修复后不再有带词性 tag 的死条目（其基形归属已纠正）
assert.equal(Object.keys(pack.concepts).filter(k=>/_[nvatm]$/.test(k)).length,0);passed++;
// 已被纠正的误归属：掌聲 属 applause(1952) 而不是 applaud(2778)
assert.equal(pack.concepts['掌聲'],1952);passed++;
assert.equal(pack.concepts['鼓掌'],2778);passed++;
console.log(JSON.stringify({passed,total:passed,role:'development regression, not independent semantic gold'},null,2));
