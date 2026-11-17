// 只读审计正式数据；报告写入 tmp/research-20261115，不改词典/引擎。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { encodeRootCode, decodeRootCode, rootCodeDistance, ROOT_SPACE } from '../../src/core/rootcode.js';
import { S3A_MAX, S3B_MAX, NSM_PRIMITIVES } from '../../src/core/constants.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root,'tmp/research-20261115');
fs.mkdirSync(out,{recursive:true});
const load=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const roots=load('data/roots.json');
const snap={at:new Date().toISOString(),roots:roots.length,rootSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'data/roots.json'))).digest('hex'),v7AddressSpace:ROOT_SPACE,v1DeclaredPairs:(S3A_MAX+1)*(S3B_MAX+1),highestUsedS3a:Math.max(...roots.map(r=>r.s3a)),uniqueIds:new Set(roots.map(r=>r.id)).size,nsmVocabulary:NSM_PRIMITIVES.length,nsmUsed:new Set(roots.flatMap(r=>r.nsm??[])).size};
const byId=new Map(roots.map(r=>[r.id,r]));
const usedPairs=new Set(roots.map(r=>r.s3a+','+r.s3b));
snap.v1UnusedDeclaredPairs=snap.v1DeclaredPairs-usedPairs.size;
const zh=load('data/surfaces/zh.json').concepts;
const tw=load('data/surfaces/zh-TW.json').concepts;
const chineseIds=[...new Set([...Object.values(zh),...Object.values(tw)])].filter(id=>byId.has(id));
snap.chineseDistinctConceptCandidates=chineseIds.length;
snap.readableCandidateLimit=Math.min(10000,chineseIds.length);
snap.readableUnusedIfAllCandidatesEligible=10000-snap.readableCandidateLimit;
snap.frequencyRankingVerified=false;
snap.note='候选数不是频率排名、常用词总量或人类可读性验收结果。简繁按ID去重；具体义项仍待核对。';
const first=encodeRootCode(0);
const checks=[];
for(let bit=0;bit<20;bit++){
 const id=2**bit,code=encodeRootCode(id);
 assert.equal(decodeRootCode(code.s3a,code.s3b).id,id);
 assert.equal(rootCodeDistance(first,code),bit<8?8:12);
 checks.push({bit,distance:rootCodeDistance(first,code)});
}
assert.equal(ROOT_SPACE,1048576);
const corrupt=(section,count)=>{
 const c=encodeRootCode(0);
 for(let i=0;i<count;i++)c[section][0][i]=1;
 const d=decodeRootCode(c.s3a,c.s3b);
 return {section,count,decodedId:d.id,ok:d.ok,uncertainBits:d.uncertainBits};
};
const errors=[corrupt('s3a',5),corrupt('s3a',6),corrupt('s3a',7),corrupt('s3b',3),corrupt('s3b',4),corrupt('s3b',5)];
assert.equal(errors[0].decodedId,0);
assert.equal(errors[1].ok,false);
assert.notEqual(errors[2].decodedId,0);
assert.equal(errors[3].decodedId,0);
assert.equal(errors[4].ok,false);
assert.notEqual(errors[5].decodedId,0);
const report={snapshot:snap,proof:{formula:'d(encode(a),encode(b))=12*popcount((a xor b)>>>8)+8*popcount((a xor b)&255)',minimumCellHammingDistance:8,guaranteedArbitraryCellErrorCorrection:3,highBitRowTolerates:5,lowBitRowTolerates:3,scope:'仅src/core/rootcode.js中208个重复数据格；不含其他槽位、旋转、遮挡、模糊与人为语义错误'},basisDistances:checks,errorCounterexamples:errors};
fs.writeFileSync(path.join(out,'evidence-audit.json'),JSON.stringify(report,null,2)+'\n');
fs.writeFileSync(path.join(out,'chinese-candidates.json'),JSON.stringify(chineseIds.sort((a,b)=>a-b).map(id=>({id,lemma_zh:byId.get(id).lemma_zh,lemma_en:byId.get(id).lemma_en,frequencyRank:null})),null,2)+'\n');
const pendingPath=path.join(root,'tmp/new-concepts.json');
const candidateReview=[];
if(fs.existsSync(pendingPath)){
 for(const c of JSON.parse(fs.readFileSync(pendingPath,'utf8'))){
  const key=c.lemma_zh;
  const exactIds=[...new Set([zh[key],tw[key]].filter(Number.isInteger))];
  candidateReview.push({candidate:c,existingChineseSurfaceIds:exactIds,existingEnglishRoot:roots.filter(r=>r.lemma_en===c.lemma_en).map(r=>r.id),decision:'未批准合并：须按同义词/义项而不是lemma_zh字面查重；原始频率来源未核实'});
 }
 fs.writeFileSync(path.join(out,'new-concepts-review.json'),JSON.stringify(candidateReview,null,2)+'\n');
}
console.log(JSON.stringify({snapshot:snap,codeAudit:'PASS',pendingDrafts:candidateReview.length,alreadyHaveExactChineseSurface:candidateReview.filter(x=>x.existingChineseSurfaceIds.length).length,errorCounterexamples:errors},null,2));
