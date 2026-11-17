import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {verifySourceSnapshots} from './verify-source-snapshots.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const key=x=>`${x.lang}\u0000${x.word}\u0000${x.fromId}\u0000${x.toId}`;
const httpsUrl=u=>{try{return new URL(u).protocol==='https:';}catch{return false;}};

// Locale-aware lexical boundary lint; Thai compounds may span multiple ICU
// segments. This checks outer boundaries only, never a semantic judgment.
export function hasExactLexicalSpan(text,span,word,lang){
 if(typeof text!=='string'||typeof word!=='string'||!Array.isArray(span)||span.length!==2||!span.every(Number.isInteger)||span[0]<0||span[1]<=span[0]||span[1]>text.length||text.slice(span[0],span[1])!==word)return false;
 if(lang==='th'){
  const segments=[...new Intl.Segmenter('th',{granularity:'word'}).segment(text)];
  return segments.some(x=>x.index===span[0]&&x.isWordLike)&&segments.some(x=>x.index+x.segment.length===span[1]&&x.isWordLike);
 }
 const wordChar=c=>!!c&&/[\p{L}\p{M}\p{N}_]/u.test(c);
 return !wordChar(Array.from(text.slice(0,span[0])).at(-1))&&!wordChar(Array.from(text.slice(span[1]))[0]);
}

// Evidence completeness lint only. It does NOT authenticate reviewers, prove
// semantic truth, approve concepts, or apply migrations. No data writes.
export function evaluateMigrationEvidence({manifest,expected,roots,surfaces}) {
 const errors=[],results=[];
 const fail=(code,detail)=>errors.push({code,detail});
 if(!manifest||manifest.schema!=='diwen-migration-evidence/1'||!Array.isArray(manifest.entries))return {valid:false,errors:[{code:'MANIFEST_SCHEMA'}],rows:[],formsWithCoreExamples:0,productionApproval:false};
 if(!Array.isArray(expected)||!expected.length||new Set(expected.map(key)).size!==expected.length)return {valid:false,errors:[{code:'EXPECTED_SET_INVALID'}],rows:[],formsWithCoreExamples:0,productionApproval:false};
 const expectedKeys=new Set(expected.map(key)),seen=new Set();
 const rootIds=new Set(roots.map(x=>x.id));
 for(const entry of manifest.entries){
  if(!entry||typeof entry!=='object'||Array.isArray(entry)){fail('ENTRY_INVALID','Migration entry must be an object.');continue;}
  const issues=[];const add=(code)=>issues.push(code);
  const k=key(entry);if(seen.has(k))add('DUPLICATE_ENTRY');seen.add(k);
  if(!expectedKeys.has(k))add('UNEXPECTED_MIGRATION');
  if(!rootIds.has(entry.fromId))add('SOURCE_ROOT_MISSING');
  if(!Number.isSafeInteger(entry.toId)||entry.toId===entry.fromId)add('TARGET_INVALID');
  if(surfaces[entry.lang]?.concepts?.[entry.word]!==entry.fromId)add('SOURCE_MAPPING_CHANGED');
  const evidence=Array.isArray(entry.examples)?entry.examples:[];
  const ids=new Set();let complete=0;
  for(const ex of evidence){
   if(!ex||typeof ex!=='object'){add('EXAMPLE_INVALID');continue;}
   if(typeof ex.id!=='string'||!ex.id||ids.has(ex.id))add('EXAMPLE_ID_INVALID');ids.add(ex.id);
   const span=ex.span;
   const exact=typeof ex.text==='string'&&Array.isArray(span)&&span.length===2&&Number.isInteger(span[0])&&Number.isInteger(span[1])&&span[0]>=0&&span[1]>span[0]&&span[1]<=ex.text.length&&ex.text.slice(span[0],span[1])===entry.word;
   if(!exact)add('EXACT_FORM_SPAN_MISSING');
   const bounded=exact&&hasExactLexicalSpan(ex.text,span,entry.word,entry.lang);
   if(exact&&!bounded)add('PARTIAL_WORD_NOT_ALLOWED');
   if(ex.lang!==entry.lang)add('EXAMPLE_LANGUAGE_MISMATCH');
   if(!httpsUrl(ex.url))add('SOURCE_URL_INVALID');
   if(!['source-page','search-index'].includes(ex.acquisition))add('ACQUISITION_INVALID');
   if(ex.acquisition==='source-page'&&(!ex.snapshot||typeof ex.snapshot.path!=='string'||!ex.snapshot.path||!/^[a-f0-9]{64}$/.test(ex.snapshot.sha256??'')||ex.snapshot.url!==ex.url||!Number.isFinite(Date.parse(ex.snapshot.retrievedAt??''))))add('SOURCE_SNAPSHOT_METADATA_MISSING');
   if(ex.origin!=='external')add('NON_EXTERNAL_EXAMPLE');
   if(ex.completeSentence!==true)add('FULL_SENTENCE_UNCONFIRMED');
   if(!['core','other-sense','uncertain'].includes(ex.sense))add('SENSE_LABEL_INVALID');
   if(ex.sense==='core'&&bounded&&ex.lang===entry.lang&&httpsUrl(ex.url)&&['source-page','search-index'].includes(ex.acquisition)&&ex.origin==='external'&&ex.completeSentence===true)complete++;
  }
  if(!complete)add('CORE_EXAMPLE_MISSING');
  // A source sentence proves an attested use, not a context-free mapping.
  if(entry.ambiguity?.status!=='reviewed'||typeof entry.ambiguity?.rationale!=='string'||!entry.ambiguity.rationale.trim())add('AMBIGUITY_REVIEW_MISSING');
  if(!['context-free-supported','contextual-only','defer'].includes(entry.mappingPolicy))add('MAPPING_POLICY_INVALID');
  if(entry.mappingPolicy!=='context-free-supported')add('UNCONDITIONAL_MOVE_NOT_SUPPORTED');
  const review=entry.independentReview;
  if(review?.kind!=='independent-human'||typeof review.reviewer!=='string'||!review.reviewer.trim()||typeof review.protocol!=='string'||!review.protocol.trim()||!httpsUrl(review.evidenceUrl)||review.decision!=='accept')add('INDEPENDENT_REVIEW_MISSING');
  results.push({lang:entry.lang,word:entry.word,fromId:entry.fromId,toId:entry.toId,coreExamples:complete,issues:[...new Set(issues)],evidenceComplete:issues.length===0});
 }
 for(const exp of expected)if(!seen.has(key(exp)))fail('MIGRATION_MISSING',key(exp));
 const global=manifest.conceptAdmission;
 if(global?.status!=='approved'||!httpsUrl(global?.evidenceUrl)||typeof global?.authority!=='string'||!global.authority.trim())fail('CONCEPT_ADMISSION_MISSING','New target concepts have not been independently admitted.');
 for(const row of results)for(const code of row.issues)fail(code,`${row.lang}:${row.word}`);
 return {valid:errors.length===0,errors,rows:results,expectedCount:expected.length,actualCount:manifest.entries.length,formsWithCoreExamples:results.filter(x=>x.coreExamples>0).length,evidenceCompleteCount:results.filter(x=>x.evidenceComplete).length,productionApproval:false,productionWrites:0,note:'Completeness lint only; even valid:true is not an authorization or semantic-correctness certificate. Index quotes remain distinguishable from source-page verification.'};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),flags=new Set(args.filter(x=>x.startsWith('--')));
 if([...flags].some(x=>x!=='--expect-blocked'))throw Error('Unknown flag');
 const file=args.find(x=>!x.startsWith('--'));if(!file)throw Error('Usage: node scripts/qa/migration-evidence-gate.mjs <manifest.json> [--expect-blocked]');
 const manifest=JSON.parse(fs.readFileSync(path.resolve(file),'utf8'));
 const shadow=JSON.parse(fs.readFileSync(path.join(ROOT,'tmp/research-20261115/round6-1935/shadow-candidates.json'),'utf8'));
 const roots=JSON.parse(fs.readFileSync(path.join(ROOT,'data/roots.json'),'utf8'));
 const surfaces=Object.fromEntries([...new Set(shadow.migrations.map(x=>x.lang))].map(lang=>[lang,JSON.parse(fs.readFileSync(path.join(ROOT,`data/surfaces/${lang}.json`),'utf8'))]));
 const result=evaluateMigrationEvidence({manifest,expected:shadow.migrations,roots,surfaces});
 if(Array.isArray(manifest.entries)&&manifest.entries.every(e=>e&&typeof e==='object'&&(!e.examples||Array.isArray(e.examples)&&e.examples.every(x=>x&&typeof x==='object')))){
  const snapshots=verifySourceSnapshots(manifest,{evidenceRoot:ROOT});result.snapshotVerification=snapshots;
  if(!snapshots.valid){result.valid=false;result.errors.push({code:'SOURCE_SNAPSHOT_VERIFICATION_FAILED',detail:snapshots.rows.filter(x=>!x.verified)});}
 }
 console.log(JSON.stringify(result,null,2));
 process.exitCode=flags.has('--expect-blocked')?(result.valid?3:0):(result.valid?0:2);
}
