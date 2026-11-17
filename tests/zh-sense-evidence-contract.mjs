import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateZhSenses } from '../scripts/qa/validate-zh-senses.mjs';
const base={format:'diwen-zh-senses/1',sourceLanguage:'zh',independentGold:false,records:[]};
assert(validateZhSenses(base).valid);
assert(validateZhSenses(JSON.parse(fs.readFileSync(new URL('../data/zh-senses-shadow.json',import.meta.url),'utf8'))).valid);
// 以下只是合成程序夹具，不是语言来源、金标或审定词义。
const record={localId:'zh:sense:000001',lemma:'测试词',definitionZh:'程序夹具定义',usageBoundary:'仅供测试',status:'pending-review',sources:[{id:'synthetic',lang:'zh',kind:'corpus',locator:'synthetic:test-only',quote:'这是测试词。'}],examples:[{text:'这是测试词。',start:2,end:5,surface:'测试词',sourceId:'synthetic'}],legacyLinks:[],mergeStatus:'not-proposed'};
const valid={...base,records:[record]};assert(validateZhSenses(valid).valid);
const mutations=[
 x=>x.independentGold=true,
 x=>x.sourceLanguage='en',
 x=>x.records[0].status='approved',
 x=>x.records[0].mergeStatus='merged',
 x=>x.records[0].legacyLinks=[{coordinate:'0:1',relation:'equivalent'}],
 x=>x.records[0].examples[0].end=4,
 x=>x.records[0].examples[0].sourceId='missing',
 x=>x.records[0].sources[0].quote='不含例句',
 x=>x.records[0].sources=[],
 x=>x.records[0].definitionZh='foreign only',
 x=>x.records.push(structuredClone(x.records[0])),
 x=>x.records[0].lemma_en='test',
 x=>x.records[0].localId='0:1',
 x=>x.records[0].sources[0].lang='en'
];
for(const mutate of mutations){const x=structuredClone(valid);mutate(x);assert.equal(validateZhSenses(x).valid,false);}
assert.equal(JSON.stringify(JSON.parse(JSON.stringify(valid))),JSON.stringify(valid));
const unicode=structuredClone(valid);
unicode.records[0].sources[0].quote='𠀀测试';
unicode.records[0].examples[0]={text:'𠀀测试',start:0,end:2,surface:'𠀀',sourceId:'synthetic'};
assert(validateZhSenses(unicode).valid);
unicode.records[0].examples[0].end=1;
unicode.records[0].examples[0].surface='𠀀'.slice(0,1);
assert.equal(validateZhSenses(unicode).valid,false);
for(const input of [null,{}, { ...base,records:null }])assert.equal(validateZhSenses(input).valid,false);
const flags=validateZhSenses(valid);
assert.equal(flags.semanticApproval,false);assert.equal(flags.independentGold,false);assert.equal(flags.requiresHumanReview,true);
const linked=structuredClone(valid);linked.records[0].legacyLinks=[{coordinate:'0:1',relation:'unreviewed-reference'}];
assert.deepEqual(validateZhSenses(linked),validateZhSenses(valid));
console.log('中文义项影子合同：14类基础反例、代理对边界、空输入及不批准/追溯隔离门禁通过；无语义批准');
