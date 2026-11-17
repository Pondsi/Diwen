import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {surfaceBase,matchSurfaces} from '../../src/lexicon/surfaces.js';

// Lexical reachability is not natural-language semantic coverage/accuracy.
export function auditNaturalAccess(pack,roots){
 if(!['zh','zh-TW'].includes(pack.lang)||pack.script!=='han')throw Error('Expected Chinese han pack');
 if(!pack.concepts||typeof pack.concepts!=='object'||Array.isArray(pack.concepts))throw Error('Invalid concepts');
 const entries=Object.entries(pack.concepts),rootMap=new Map(roots.map(r=>[r.id,r]));
 const technical=[],natural=[],unclassified=[];
 for(const [word,id]of entries){
  if(!rootMap.has(id))throw Error(`Unknown concept: ${word}:${id}`);
  const base=surfaceBase(word);
  if(base)technical.push({word,id,base});
  else if(word.includes('_'))unclassified.push({word,id,reason:'unknown underscore suffix, not silently treated as natural'});
  else natural.push({word,id});
 }
 const candidates=new Map();for(const {word}of natural)candidates.set(word,{text:word,origins:['literal']});
 for(const {base}of technical){if(!candidates.has(base))candidates.set(base,{text:base,origins:[]});candidates.get(base).origins.push('stripped-tag');}
 // A punctuation separator makes each form independently matchable while
 // constructing the matcher once. Results count only exact full spans.
 const probes=[...candidates.values()];let offset=0;
 for(const p of probes){p.start=offset;p.end=offset+p.text.length;offset=p.end+3;}
 const text=probes.map(p=>p.text).join(' | '),result=matchSurfaces(text,pack.lang,{pack,particles:false});
 const spanMap=new Map(result.spans.map(s=>[`${s.start}:${s.end}`,s]));
 const reachable=new Map();
 for(const p of probes){const hit=spanMap.get(`${p.start}:${p.end}`);p.fullMatch=hit?{id:hit.id,viaAlias:hit.viaAlias===true}:null;if(hit){if(!reachable.has(hit.id))reachable.set(hit.id,[]);reachable.get(hit.id).push(p.text);}}
 const technicalAccess=technical.map(t=>{
  const probe=probes.find(p=>p.text===t.base);
  return {...t,literalBaseOwnerId:Object.hasOwn(pack.concepts,t.base)?pack.concepts[t.base]:null,baseProbeFullMatch:probe?.fullMatch??null,conceptNaturallyReachable:reachable.has(t.id),allNaturalEntryPoints:reachable.get(t.id)??[]};
 });
 const storedIds=new Set(entries.map(([,id])=>id)),literalIds=new Set(natural.map(x=>x.id));
 const rows=[...storedIds].sort((a,b)=>a-b).map(id=>({id,lemma_zh:rootMap.get(id).lemma_zh,lemma_en:rootMap.get(id).lemma_en,literalForms:natural.filter(x=>x.id===id).map(x=>x.word),technicalForms:technical.filter(x=>x.id===id).map(x=>x.word),naturalFullMatchForms:reachable.get(id)??[],status:reachable.has(id)?'reachable-by-lexical-probe':'no-full-natural-probe-match'}));
 return {schema:'diwen-chinese-natural-access/1',lang:pack.lang,role:'dictionary-form mechanical accessibility audit, not corpus or semantic gold',counts:{rootCount:roots.length,storedForms:entries.length,storedConcepts:storedIds.size,naturalLiteralForms:natural.length,technicalForms:technical.length,unclassifiedUnderscoreForms:unclassified.length,conceptsWithNaturalLiteral:literalIds.size,naturalProbeTexts:probes.length,conceptsWithNaturalFullMatch:reachable.size,storedConceptsWithoutNaturalFullMatch:rows.filter(r=>!r.naturalFullMatchForms.length).length},technical:technicalAccess,unclassified,unreachable:rows.filter(r=>!r.naturalFullMatchForms.length),rows,probes,semanticAccuracyClaim:false,productionWrites:0};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),[lang,out]=process.argv.slice(2);if(!lang||!out)throw Error('Usage: node scripts/qa/chinese-natural-access.mjs zh|zh-TW new-output.json');
 if(fs.existsSync(out))throw Error('Refusing to overwrite frozen audit');
 const r=auditNaturalAccess(JSON.parse(fs.readFileSync(path.join(root,`data/surfaces/${lang}.json`),'utf8')),JSON.parse(fs.readFileSync(path.join(root,'data/roots.json'),'utf8')));fs.writeFileSync(out,JSON.stringify(r,null,2));console.log(JSON.stringify(r.counts,null,2));
}
