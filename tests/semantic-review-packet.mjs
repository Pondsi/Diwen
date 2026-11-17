import assert from 'node:assert/strict';
import {buildSemanticReviewPacket} from '../scripts/qa/build-semantic-review-packet.mjs';
const manifest={entries:[{lang:'cs',word:'slavit',fromId:1632,toId:3040,examples:[{id:'fixture',lang:'cs',text:'Budeme slavit.',span:[7,13],url:'https://example.invalid',acquisition:'search-index',sense:'core',sampleRole:'synthetic'}]}]};
const opts={sourceRoots:[{id:1632,lemma_en:'festival',lemma_zh:'节日',bfo_type:'Object'}],targetProposals:[{id:3040,lemma_en:'celebrate_v',lemma_zh:'庆祝',bfo_type:'Process'}]};
let passed=0;const p=buildSemanticReviewPacket(manifest,opts);
for(const [name,ok]of [['rows',p.rows.length===1],['no approval',p.productionApproval===false],['not blind gold',p.role==='development-review-material-not-blind-gold'],['pending',p.rows[0].review.status==='pending'],['reviewer blank',p.rows[0].review.reviewer===null],['decision blank',p.rows[0].review.exampleDecisions[0].decision===null],['context blank',p.rows[0].review.contextFreeMapping===null],['evidence retained',p.rows[0].evidence[0].text===manifest.entries[0].examples[0].text],['exact',p.rows[0].evidence[0].exactLexicalSpan],['proposed target',p.rows[0].target.status==='proposal-not-admitted']]){assert(ok,name);passed++;}
assert.deepEqual(buildSemanticReviewPacket(manifest,opts),p);passed++;
const altered=structuredClone(manifest);altered.entries[0].examples[0].text+=' Again.';const q=buildSemanticReviewPacket(altered,opts);assert.notEqual(q.manifestDigest,p.manifestDigest);assert.notEqual(q.rows[0].evidenceDigest,p.rows[0].evidenceDigest);passed+=2;
const dup=structuredClone(manifest);dup.entries.push(dup.entries[0]);assert.throws(()=>buildSemanticReviewPacket(dup,opts),/Duplicate/);passed++;
assert.throws(()=>buildSemanticReviewPacket(manifest,{...opts,sourceRoots:[]}),/Unknown/);passed++;
assert.throws(()=>buildSemanticReviewPacket(manifest,{...opts,targetProposals:[]}),/Unknown/);passed++;
assert.equal(manifest.entries[0].examples[0].sense,'core');assert(!('review'in manifest.entries[0]));passed++;
console.log(JSON.stringify({passed,total:passed,fixtureOnly:true,semanticApproval:false},null,2));
