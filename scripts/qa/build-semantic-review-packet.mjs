import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {hasExactLexicalSpan} from './migration-evidence-gate.mjs';
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function buildSemanticReviewPacket(manifest,{sourceRoots,targetProposals}){
 if(!Array.isArray(manifest.entries))throw Error('Manifest entries required');
 const seen=new Set();
 const rows=manifest.entries.map(e=>{
  const key=`${e.lang}:${e.word}:${e.fromId}:${e.toId}`;if(seen.has(key))throw Error('Duplicate migration');seen.add(key);
  const source=sourceRoots.find(x=>x.id===e.fromId),target=targetProposals.find(x=>x.id===e.toId);if(!source||!target)throw Error('Unknown root or proposal');
  const evidence=e.examples.map(ex=>({id:ex.id,text:ex.text,span:ex.span,url:ex.url,acquisition:ex.acquisition,sampleRole:ex.sampleRole??'unspecified',snapshot:ex.snapshot??null,exactLexicalSpan:hasExactLexicalSpan(ex.text,ex.span,e.word,e.lang),priorModelLabel:ex.sense}));
  // No model answer copied into reviewer fields. Labels remain null.
  return {key,lang:e.lang,word:e.word,source:{id:source.id,lemma_en:source.lemma_en,lemma_zh:source.lemma_zh,bfo_type:source.bfo_type},target:{...target,status:'proposal-not-admitted'},evidence,evidenceDigest:digest(evidence),review:{reviewer:null,protocol:null,date:null,exampleDecisions:evidence.map(x=>({exampleId:x.id,decision:null,rationale:null})),contextFreeMapping:null,ambiguityRationale:null,sourceEvidence:null,status:'pending'}};
 });
 return {schema:'diwen-semantic-review-packet/1',manifestDigest:digest(manifest),role:'development-review-material-not-blind-gold',allowedDecisions:['correct','incorrect','uncertain'],productionApproval:false,rows};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [manifestPath,outPath]=process.argv.slice(2);if(!manifestPath||!outPath)throw Error('Usage: node build-semantic-review-packet.mjs manifest output');
 if(fs.existsSync(outPath))throw Error('Refusing to overwrite review packet: preserve reviewer work');
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
 const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8')),sourceRoots=JSON.parse(fs.readFileSync(path.join(root,'data/roots.json'),'utf8')),targetProposals=JSON.parse(fs.readFileSync(path.join(root,'tmp/research-20261115/round6-1935/shadow-candidates.json'),'utf8')).proposals;
 fs.writeFileSync(outPath,JSON.stringify(buildSemanticReviewPacket(manifest,{sourceRoots,targetProposals}),null,2));
 console.log('独立评审空表已生成；不覆盖已有评审，不批准迁移。');
}
