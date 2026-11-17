import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { verifyZhSourceManifest } from '../scripts/qa/verify-zh-source-manifest.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const shadow=JSON.parse(fs.readFileSync(new URL('../data/zh-senses-shadow.json',import.meta.url),'utf8'));
const manifest=JSON.parse(fs.readFileSync(new URL('../data/zh-source-manifest.json',import.meta.url),'utf8'));
const check=(s=shadow,m=manifest)=>verifyZhSourceManifest(s,m,root);
assert(check().valid);assert.equal(check().sameOriginGroups,1);assert.equal(check().semanticApproval,false);
assert.equal(shadow.records.length,3);assert.equal(new Set(manifest.bindings.map(b=>b.sentenceIndex)).size,2);
for(const mutate of [m=>m.snapshot.sha256='0'.repeat(64),m=>m.snapshot.path='../outside',m=>m.bindings[0].sentenceIndex=25,m=>m.bindings[0].sentId='wrong',m=>m.bindings.pop(),m=>m.independentGold=true,m=>m.bindings[0].sourceId='missing',m=>m.bindings[0].sameOriginGroup='fake-independent-source',m=>m.bindings.push(null)]){
 const m=structuredClone(manifest);mutate(m);assert.equal(check(shadow,m).valid,false);
}
for(const mutate of [s=>s.records[0].sources[0].quote='伪造原句',s=>s.records[0].status='pending-review',s=>s.records[0].definitionZh='新增未审定义']){
 const s=structuredClone(shadow);mutate(s);assert.equal(check(s).valid,false);
}
console.log('中文原句draft：SHA256/原句/句ID/跨度/同源归组及伪批准反例通过；3候选不等于3审定义项');
