import assert from 'node:assert/strict';
import { mapText, matchRoots } from '../src/index.js';
import { matchSpans, validateLexiconAliases } from '../src/mapping/index.js';
// 决策⑥迁移（2026-11-16）：默认=zh；legacy 为显式回退。
// 决策③适配：夹具词形全部改为双字（降级态禁单字为已批准副作用，单字夹具不再代表匹配语义）。
const zh={lang:'zh',segmentZh:false};          // 降级态（隔离 jieba）
const zhProd={lang:'zh'};                      // 生产态（分词可用）
for(const word of ['给予','水','给予水']) {
 assert(mapText(word,undefined,zhProd).roots.length>0);
 assert.deepEqual(mapText(word,undefined,zhProd).roots,mapText(word).roots); // 默认=zh 可证伪断言
}
for(const word of ['give','water']) {
 assert(mapText(word,undefined,{lang:'legacy'}).roots.length>0);
 for(let i=0;i<3;i++) {
  assert.equal(mapText(word,undefined,zh).status,'REJECT');
  assert(mapText(word,undefined,{lang:'legacy'}).roots.length>0);
 }
}
// 降级态（segmentZh:false）：'水' 单字被③抑制 → REJECT；生产态/legacy 各自钉住
assert.equal(mapText('水 water',undefined,zh).status,'REJECT');
assert.equal(mapText('水 water',undefined,zhProd).status,'FALLBACK_TEXT');
assert.equal(mapText('水 water',undefined,{lang:'legacy'}).status,'STRUCTURED');
assert.equal(mapText('水 water').status,'FALLBACK_TEXT'); // 默认=zh
for(const lang of ['en','fr','ja','',null,'ZH',123]) assert.throws(()=>mapText('水',undefined,{lang}),RangeError);
// 降级态根因③：单字命中被抑制，'give 水' 等 roots 为空；生产态仍 ['36:0']
for(const text of ['give 水','水 give','水 water']) {
 assert.deepEqual(mapText(text,undefined,zh).roots,[]);
 assert.deepEqual(mapText(text,undefined,zhProd).roots,[965]); // round181 result.roots 用 id（水=965）
}
for(const text of ['给予水','give','水 water']) {
 assert.deepEqual(mapText(text),mapText(text,undefined,{lang:'zh'}));
 assert.deepEqual(mapText(text),mapText(text,undefined,{}));
 assert.deepEqual(mapText(text),mapText(text,undefined,{lang:undefined}));
}
assert.notDeepEqual(mapText('water'),mapText('water',undefined,{lang:'legacy'})); // 默认≠legacy 可证伪断言
assert.equal(mapText('水 water',undefined,{...zhProd,minCoverage:0.1}).status,'STRUCTURED');
assert.equal(matchRoots('water',undefined,undefined,zh).roots.length,0);
const root=(lemma_zh,id)=>({lemma_zh,s3a:0,s3b:id});
const lex={roots:[root('甲甲',1)]};
const aliases={entries:{'中文别名':'甲甲',latin:'甲甲','中文latin':'甲甲'}};
assert.equal(matchSpans('中文别名',lex,aliases,zh).length,1);
assert.equal(matchSpans('latin',lex,aliases,zh).length,0);
assert.equal(matchSpans('中文latin',lex,aliases,zh).length,0);
assert.equal(matchSpans('latin',lex,aliases,{lang:'legacy',segmentZh:false}).length,1); // legacy 显式注册拉丁别名
const collisionLex={roots:[root('乙乙|丙丙=丁丁',1),root('乙乙',2),root('丁丁',3)]};
const a={entries:{'甲甲':'乙乙|丙丙=丁丁'}},b={entries:{'甲甲':'乙乙','丙丙':'丁丁'}};
assert(validateLexiconAliases(a,collisionLex).valid && validateLexiconAliases(b,collisionLex).valid);
assert.equal(matchSpans('甲甲',collisionLex,a,zh)[0].root.s3b,1);
assert.equal(matchSpans('甲甲',collisionLex,b,zh)[0].root.s3b,2);
const typeLex={roots:[root('乙乙',2)]};
assert.equal(matchSpans('甲甲',typeLex,{entries:{'甲甲':'乙乙'}},zh).length,1);
assert.equal(matchSpans('甲甲',typeLex,{entries:{'甲甲':['乙乙']}},zh).length,0);
console.log('显式中文入口、默认=zh、显式legacy、别名隔离、缓存签名/类型反例全部通过');
