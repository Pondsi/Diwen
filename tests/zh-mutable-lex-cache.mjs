import assert from 'node:assert/strict';
import {mapText} from '../src/index.js';
import {pathToFileURL} from 'node:url';
// 决策③适配（2026-11-16）：夹具词形改双字（降级态禁单字为已批准副作用）。
// 决策⑥迁移：模式交替用显式 'zh' / 'legacy'（默认已为 zh，不再用省略 lang 表示 legacy）。
const root=(zh,id)=>({id,lemma_zh:zh,lemma_en:'fixture'+id,s3a:1,s3b:id,bfo_type:'Object',place:[{role:'C',type:'Object'}]});
export function exerciseMutableLex(fn,enforce=true){
 const cases=[
  ['改词形',l=>{l.roots[0].lemma_zh='丙丙';},'甲甲丙丙'],
  ['增加词根',l=>l.roots.push(root('丙丙',3)),'丙丙'],
  ['删除词根',l=>l.roots.splice(0,1),'甲甲'],
  ['替换同词形对象',l=>{l.roots[0]=root('甲甲',4);},'甲甲'],
  ['重排重复词形',l=>{l.roots.reverse();},'甲甲',true],
  ['替换数组内容',l=>{l.roots=[root('丙丙',3)];},'甲甲丙丙'],
  ['原地改其他字段',l=>{l.roots[0].s3b=9;l.roots[0].place=[{role:'T',type:'Object'}];},'甲甲'],
  ['等价新数组',l=>{l.roots=[...l.roots];},'甲甲'],
 ];const results=[];
 for(const[name,mutate,text,duplicate]of cases){
  const lex={roots:[root('甲甲',1),root(duplicate?'甲甲':'乙乙',2)]};
  const opts={lang:'zh',segmentZh:false};
  fn('甲甲乙乙',lex,opts);mutate(lex);
  const cloned=structuredClone(lex);assert.notEqual(cloned,lex);assert.notEqual(cloned.roots,lex.roots);
  for(let j=0;j<lex.roots.length;j++){assert.notEqual(cloned.roots[j],lex.roots[j]);assert.notEqual(cloned.roots[j].place,lex.roots[j].place);}
  const actual=fn(text,lex,opts),fresh=fn(text,cloned,opts);
  const expected={ '改词形':[[1],['丙丙']], '增加词根':[[3],['丙丙']], '删除词根':[[],[]], '替换同词形对象':[[4],['甲甲']], '重排重复词形':[[2],['甲甲']], '替换数组内容':[[3],['丙丙']], '原地改其他字段':[[1],['甲甲']], '等价新数组':[[1],['甲甲']] }[name]; // round181 result.roots 用 id（身份）
  if(enforce){assert.deepStrictEqual(actual.roots,expected[0]);assert.deepStrictEqual(actual.spans.map(s=>s.lemma),expected[1]);}

  let equal=true;try{assert.deepStrictEqual(actual,fresh);}catch(e){equal=false;if(enforce)throw e;}
  results.push({name,equal,actualRoots:actual.roots,freshRoots:fresh.roots});
 }
 const lex={roots:[root('甲甲',1)]};
 fn('甲甲',lex,{lang:'zh',segmentZh:false});fn('甲甲',lex,{lang:'legacy',segmentZh:false});lex.roots[0].lemma_zh='乙乙';
 for(const lang of ['zh','legacy']){let equal=true;try{assert.deepStrictEqual(fn('甲甲乙乙',lex,{lang,segmentZh:false}),fn('甲甲乙乙',structuredClone(lex),{lang,segmentZh:false}));}catch(e){equal=false;if(enforce)throw e;}results.push({name:'模式交替-'+lang,equal});}
 for(const [lang,field,text]of [['zh','lemma_zh','丙丙'],['legacy','lemma_en','activated']]){
  const lex={roots:[root('',1)]};lex.roots[0][field]='';fn(text,lex,{lang,segmentZh:false});lex.roots[0][field]=text;
  const actual=fn(text,lex,{lang,segmentZh:false}),fresh=fn(text,structuredClone(lex),{lang,segmentZh:false});
  let equal=true;try{assert.deepStrictEqual(actual,fresh);assert.deepStrictEqual(actual.roots,[1]);assert.deepStrictEqual(actual.spans.map(s=>s.lemma),[text]);}catch(e){equal=false;if(enforce)throw e;}
  results.push({name:'空词形激活-'+lang,equal,actualRoots:actual.roots,freshRoots:fresh.roots});
 }
 return results;
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){console.log(JSON.stringify({checks:exerciseMutableLex(mapText),modeAlternation:true,scope:'普通JSON词表；完整返回值比较，不承诺root独立引用'}));}
