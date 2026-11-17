import {matchSurfaces} from '../../src/lexicon/surfaces.js';

// Mechanical paired probes for a proposed surface delta. Labels/cases must
// carry their own provenance; a green result is never semantic approval.
export function evaluateSurfaceAddition({pack,addition,cases}){
 if(!pack?.concepts||!addition||typeof addition.word!=='string'||!addition.word||!Number.isSafeInteger(addition.id))throw Error('Invalid surface proposal');
 if(Object.hasOwn(pack.concepts,addition.word))throw Error('Proposal would overwrite an existing key');
 if(!Array.isArray(cases)||cases.length===0)throw Error('Nonempty declared probes required');
 const shadow={...pack,concepts:{...pack.concepts,[addition.word]:addition.id}};
 const seen=new Set();const rows=[];
 for(const c of cases){
  if(typeof c.id!=='string'||!c.id||seen.has(c.id))throw Error('Unique case ids required');seen.add(c.id);
  if(typeof c.text!=='string'||!c.text||!['expected','forbidden','unreviewed'].includes(c.expectation))throw Error('Invalid case');
  const span=c.span;
  if(!Array.isArray(span)||span.length!==2||!span.every(Number.isInteger)||span[0]<0||span[1]<=span[0]||span[1]>c.text.length||c.text.slice(span[0],span[1])!==addition.word)throw Error('Invalid declared exact span');
  const before=matchSurfaces(c.text,pack.lang,{pack,particles:false,morph:false,semitic:false});
  const after=matchSurfaces(c.text,pack.lang,{pack:shadow,particles:false,morph:false,semitic:false});
  if(before.contentChars!==after.contentChars)throw Error('Denominator changed');
  const key=s=>`${s.start}:${s.end}:${s.id}`,a=new Set(before.spans.map(key)),b=new Set(after.spans.map(key));
  const added=after.spans.filter(s=>!a.has(key(s))),lost=before.spans.filter(s=>!b.has(key(s)));
  const targetAdded=added.some(s=>s.start===span[0]&&s.end===span[1]&&s.id===addition.id);
  const deltaChars=added.reduce((n,s)=>n+s.end-s.start,0)-lost.reduce((n,s)=>n+s.end-s.start,0);
  if(after.matchedChars-before.matchedChars!==deltaChars)throw Error('Span accounting mismatch');
  const reasons=[];
  if(c.expectation==='forbidden'&&targetAdded)reasons.push('DECLARED_FORBIDDEN_NEW_MATCH');
  if(c.expectation==='expected'&&!after.spans.some(s=>s.start===span[0]&&s.end===span[1]&&s.id===addition.id))reasons.push('DECLARED_EXPECTED_MATCH_MISSING');
  if(c.expectation==='unreviewed')reasons.push('SEMANTIC_REVIEW_PENDING');
  // Any displacement of an old match requires review, even if target fits.
  if(lost.length)reasons.push('EXISTING_SPAN_DISPLACED');
  rows.push({caseId:c.id,text:c.text,expectation:c.expectation,provenance:c.provenance??null,span,before:before.spans,after:after.spans,added,lost,targetAdded,matchedCharacterDelta:deltaChars,contentChars:before.contentChars,reasons});
 }
 const blockers=rows.flatMap(r=>r.reasons.map(code=>({caseId:r.caseId,code})));
 return {schema:'diwen-surface-addition-shadow/1',addition,role:'development paired probes; not independent gold',mechanicallyClear:blockers.length===0,blockers,rows,summary:{cases:rows.length,forbiddenNewMatches:rows.filter(r=>r.expectation==='forbidden'&&r.targetAdded).length,unreviewed:rows.filter(r=>r.expectation==='unreviewed').length,newSpans:rows.reduce((n,r)=>n+r.added.length,0),lostSpans:rows.reduce((n,r)=>n+r.lost.length,0)},productionApproval:false,productionWrites:0,semanticAccuracyClaim:false};
}
