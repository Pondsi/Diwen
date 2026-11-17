import fs from 'node:fs';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
const base=new URL('../src/mapping/index.js',import.meta.url);
export async function instrument(source,label){
 const relocated=source.replace(/(from\s*['"])(\.\.?\/[^'"]+)(['"])/g,(_,a,p,b)=>a+new URL(p,base).href+b).replaceAll('import.meta.url',JSON.stringify(base.href));
 return import('data:text/javascript;base64,'+Buffer.from(relocated+'\nexport function __cacheKeys(lex){return [...(_matcherCache.get(lex)?.keys()??[])];}\n//# sourceURL='+label).toString('base64'));
}
const make=()=>({roots:[{lemma_zh:'甲',s3a:1,s3b:1,bfo_type:'Object',place:[{role:'C',type:'Object'}]}]});
const aliases=i=>({entries:{['别名'+i]:'甲'}});const key=(i,mode='zh')=>JSON.stringify([mode,Object.entries(aliases(i).entries)]);
export function checkCapacity(api,enforce=true){
 const lex=make(),opts={lang:'zh',segmentZh:false};let maxSize=0,comparisons=0;
 for(let i=0;i<100;i++){const actual=api.matchSpans('别名'+i,lex,aliases(i),opts),fresh=api.matchSpans('别名'+i,structuredClone(lex),aliases(i),opts);assert.deepStrictEqual(actual,fresh);assert.equal(actual[0].lemma,'别名'+i);maxSize=Math.max(maxSize,api.__cacheKeys(lex).length);comparisons++;}
 if(enforce){assert.equal(maxSize,8);assert.deepStrictEqual(api.__cacheKeys(lex),Array.from({length:8},(_,i)=>key(92+i)));}
 // 已淘汰签名重新访问，仍按当前词表重建。
 lex.roots[0].s3b=2;assert.deepStrictEqual(api.matchSpans('别名0',lex,aliases(0),opts),api.matchSpans('别名0',structuredClone(lex),aliases(0),opts));comparisons++;
 const lru=make();for(let i=0;i<8;i++)api.matchSpans('别名'+i,lru,aliases(i),opts);
 api.matchSpans('别名0',lru,aliases(0),opts);api.matchSpans('别名8',lru,aliases(8),opts);
 const keys=api.__cacheKeys(lru);const touchedRetained=keys.includes(key(0)),oldestEvicted=!keys.includes(key(1));if(enforce){assert(touchedRetained);assert(oldestEvicted);assert.equal(keys.length,8);}
 const rebuilt=make();for(let i=0;i<8;i++)api.matchSpans('别名'+i,rebuilt,aliases(i),opts);
 rebuilt.roots[0].lemma_zh='乙';
 assert.deepStrictEqual(api.matchSpans('乙',rebuilt,aliases(0),opts),api.matchSpans('乙',structuredClone(rebuilt),aliases(0),opts));
 const rebuildMovedNewest=api.__cacheKeys(rebuilt).at(-1)===key(0);
 api.matchSpans('乙',rebuilt,aliases(8),opts);
 const rebuildRetained=api.__cacheKeys(rebuilt).includes(key(0));
 if(enforce){assert(rebuildMovedNewest);assert(rebuildRetained);assert(!api.__cacheKeys(rebuilt).includes(key(1)));assert.equal(api.__cacheKeys(rebuilt).length,8);}
 const modes=make();for(let i=0;i<20;i++){const lang=i%2?'zh':'legacy';api.matchSpans('别名'+i,modes,aliases(i),{lang,segmentZh:false});}
 const modeSize=api.__cacheKeys(modes).length;if(enforce)assert.equal(modeSize,8);
 modes.roots[0].lemma_zh='丙丁';for(const lang of ['zh','legacy'])assert.deepStrictEqual(api.matchSpans('丙丁戊',modes,aliases(19),{lang,segmentZh:false}),api.matchSpans('丙丁戊',structuredClone(modes),aliases(19),{lang,segmentZh:false}));
 const beforeKeys=api.__cacheKeys(modes);api.matchSpans('甲',modes,{entries:{测试:['甲']}},opts);assert.deepStrictEqual(api.__cacheKeys(modes),beforeKeys);
 return {maxSize,finalSize:api.__cacheKeys(lex).length,comparisons,touchedRetained,oldestEvicted,rebuildMovedNewest,rebuildRetained,modeSize,nonStringBypass:true,scope:'只读研究探针观察项数；非字节内存/GC证明'};
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){const api=await instrument(fs.readFileSync(base,'utf8'),'capacity-final');console.log(JSON.stringify(checkCapacity(api)));}
