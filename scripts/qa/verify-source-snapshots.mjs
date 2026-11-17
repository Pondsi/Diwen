import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

// Conservative deterministic HTML text extraction. Not a browser, not a DOM
// visibility proof. Script/style/comments cannot serve as body evidence.
export function extractSnapshotText(html){
 const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
 return html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(raw,e)=>{
  if(e[0]!=='#')return entities[e.toLowerCase()]??raw;
  const n=e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):parseInt(e.slice(1),10);
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):raw;
 }).replace(/\s+/gu,' ').trim();
}
const normalized=s=>s.replace(/\s+/gu,' ').trim();
function canonical(u){try{const url=new URL(u);if(url.protocol!=='https:'||url.username||url.password)return null;url.hash='';return url.href;}catch{return null;}}

export function verifySourceSnapshots(manifest,{evidenceRoot}){
 const root=fs.realpathSync(evidenceRoot),rows=[];
 const readLocal=rel=>{
  if(typeof rel!=='string'||!rel||path.isAbsolute(rel)||path.win32.isAbsolute(rel))throw Error('SNAPSHOT_PATH_INVALID');
  const p=path.resolve(root,rel),within=q=>q===root||q.startsWith(root+path.sep);
  if(!within(p))throw Error('SNAPSHOT_PATH_ESCAPE');
  const real=fs.realpathSync(p);if(!within(real))throw Error('SNAPSHOT_PATH_ESCAPE');
  if(fs.statSync(real).size>10_000_000)throw Error('SNAPSHOT_TOO_LARGE');
  return fs.readFileSync(real);
 };
 for(const entry of manifest.entries??[])for(const ex of entry.examples??[]){
  if(ex.acquisition!=='source-page')continue;
  const issues=[];
  try{
   const snap=ex.snapshot;
   if(!snap||typeof snap!=='object')throw Error('SNAPSHOT_MISSING');
   if(!/^[a-f0-9]{64}$/.test(snap.sha256??''))throw Error('SNAPSHOT_HASH_INVALID');
   if(!canonical(ex.url)||canonical(snap.url)!==canonical(ex.url))throw Error('SNAPSHOT_URL_MISMATCH');
   if(!Number.isFinite(Date.parse(snap.retrievedAt??'')))throw Error('SNAPSHOT_DATE_INVALID');
   const bytes=readLocal(snap.path);
   if(crypto.createHash('sha256').update(bytes).digest('hex')!==snap.sha256)throw Error('SNAPSHOT_HASH_MISMATCH');
   const html=new TextDecoder('utf-8',{fatal:true}).decode(bytes),text=extractSnapshotText(html);
   if(typeof ex.text!=='string'||!ex.text.trim()||!text.includes(normalized(ex.text)))throw Error('SENTENCE_NOT_IN_SNAPSHOT_TEXT');
  }catch(e){issues.push(['ENOENT','EISDIR'].includes(e.code)?'SNAPSHOT_NOT_READABLE':e.message);}
  rows.push({lang:entry.lang,word:entry.word,exampleId:ex.id,issues,verified:issues.length===0});
 }
 return {valid:rows.every(r=>r.verified),checked:rows.length,verified:rows.filter(r=>r.verified).length,rows,semanticApproval:false,sourceAuthenticityCertified:false,limitation:'Byte hash, declared URL consistency, UTF-8 and conservative HTML-text sentence presence only. Does not authenticate remote origin, visibility, completeness or semantic labels.'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [manifestFile,evidenceRoot]=process.argv.slice(2);if(!manifestFile||!evidenceRoot)throw Error('Usage: node scripts/qa/verify-source-snapshots.mjs <manifest.json> <evidence-root>');
 const out=verifySourceSnapshots(JSON.parse(fs.readFileSync(manifestFile,'utf8')),{evidenceRoot});console.log(JSON.stringify(out,null,2));process.exitCode=out.valid?0:2;
}
