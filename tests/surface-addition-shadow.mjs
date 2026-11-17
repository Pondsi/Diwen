import assert from 'node:assert/strict';import{evaluateSurfaceAddition}from '../scripts/qa/surface-addition-shadow.mjs';
const pack={lang:'zh-TW',script:'han',concepts:{'土':1}},addition={word:'泥',id:2};
const c=(id,text,expectation)=>({id,text,expectation,span:[text.indexOf('泥'),text.indexOf('泥')+1],provenance:'synthetic development fixture'});let passed=0;
const input={pack,addition,cases:[c('mud','有泥','expected'),c('food','芋泥','forbidden'),c('idiom','拘泥','forbidden')]};const r=evaluateSurfaceAddition(input);
for(const[name,ok]of [['blocked',!r.mechanicallyClear],['forbidden count',r.summary.forbiddenNewMatches===2],['no lost',r.summary.lostSpans===0],['three added',r.summary.newSpans===3],['no production',!r.productionApproval&&r.productionWrites===0],['no semantic accuracy',!r.semanticAccuracyClaim],['input unchanged',pack.concepts['泥']===undefined],['expected matched',r.rows[0].targetAdded],['denominator',r.rows.every(x=>x.contentChars===2)],['delta',r.rows.every(x=>x.matchedCharacterDelta===1)]]){assert(ok,name);passed++;}
assert(evaluateSurfaceAddition({...input,cases:[c('ok','有泥','expected')]}).mechanicallyClear);passed++;
assert(!evaluateSurfaceAddition({...input,cases:[c('pending','有泥','unreviewed')]}).mechanicallyClear);passed++;
assert.throws(()=>evaluateSurfaceAddition({...input,pack:{...pack,concepts:{'泥':1}}}),/overwrite/);passed++;
assert.throws(()=>evaluateSurfaceAddition({...input,cases:[]}),/Nonempty/);passed++;
assert.throws(()=>evaluateSurfaceAddition({...input,cases:[c('dup','有泥','expected'),c('dup','有泥','expected')]}),/Unique/);passed++;
assert.throws(()=>evaluateSurfaceAddition({...input,cases:[{...c('x','有泥','expected'),span:[0,1]}]}),/exact span/);passed++;
const displaced=evaluateSurfaceAddition({pack:{lang:'zh',script:'han',concepts:{'泥':1}},addition:{word:'泥巴',id:2},cases:[{id:'replace',text:'泥巴',span:[0,2],expectation:'expected'}]});assert(displaced.blockers.some(x=>x.code==='EXISTING_SPAN_DISPLACED'));passed++;
assert.deepEqual(evaluateSurfaceAddition(input),r);passed++;
console.log(JSON.stringify({passed,total:passed,fixtureOnly:true,semanticApproval:false},null,2));
