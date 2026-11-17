import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { validateZhSenses } from './validate-zh-senses.mjs';
export function verifyZhSourceManifest(shadow,manifest,root){
 const errors=[];const v=validateZhSenses(shadow);errors.push(...v.errors);
 const result=()=>({valid:errors.length===0,errors,semanticApproval:false,independentGold:false,sameOriginGroups:new Set((Array.isArray(manifest?.bindings)?manifest.bindings:[]).map(x=>x?.sameOriginGroup)).size});
 if(manifest?.format!=='diwen-zh-source-manifest/1'||manifest?.sourceLanguage!=='zh'||manifest?.independentGold!==false||manifest?.semanticApproval!==false){errors.push('清单格式或效力声明错误');return result();}
 if(!Array.isArray(manifest.bindings)||!Array.isArray(shadow?.records)){errors.push('清单关联必须为数组');return result();}
 const relative=manifest.snapshot?.path;
 if(typeof relative!=='string'||path.isAbsolute(relative)||relative.split(/[\\/]/).includes('..')){errors.push('快照必须为仓库内相对路径');return result();}
 let bytes;try{bytes=fs.readFileSync(path.resolve(root,relative));}catch{errors.push('快照不可读取');return result();}
 if(crypto.createHash('sha256').update(bytes).digest('hex')!==manifest.snapshot.sha256){errors.push('快照SHA256不一致');return result();}
 const sentences=bytes.toString('utf8').split(/\r?\n\r?\n/).map(b=>({text:b.match(/^# text = (.*)$/m)?.[1]?.trim(),sentId:b.match(/^# sent_id = (.*)$/m)?.[1]?.trim()??null})).filter(s=>s.text);
 const seen=new Set();
 const groups=new Set();
 const bySentId=new Map();
 for(const s of sentences) {
  if(!s.sentId||bySentId.has(s.sentId)){errors.push('快照句ID缺失或重复');return result();}
  bySentId.set(s.sentId,s);
 }
 for(const b of manifest.bindings){
  if(!b||typeof b!=='object'){errors.push('关联必须对象');continue;}
  const key=b?.localId+'|'+b?.sourceId;
  if(seen.has(key))errors.push('关联重复');seen.add(key);
  const record=shadow.records.find(x=>x?.localId===b?.localId),source=record?.sources?.find(x=>x.id===b?.sourceId);
  if(!record||!source){errors.push('清单关联的义项或来源不存在');continue;}
  const sentence=bySentId.get(b.sentId);
  if(!sentence||sentence.text!==source.quote||!Number.isInteger(b.sentenceIndex)||sentences[b.sentenceIndex]!==sentence)errors.push('句索引、句ID或摘录不一致');
  groups.add(b.sameOriginGroup);
  if(source.locator!==relative+'#sentenceIndex='+b.sentenceIndex)errors.push('来源定位不一致');
  if(record.status!=='draft'||record.definitionZh!==''||record.usageBoundary!==''||record.legacyLinks.length)errors.push('本批仅为未定义无旧ID的draft');
  if(typeof b.sameOriginGroup!=='string'||!b.sameOriginGroup||b.evidenceRole!=='usage-occurrence'||!Array.isArray(b.evidenceGaps)||!b.evidenceGaps.length)errors.push('同源组或证据缺口未标记');
 }
 if(groups.size>1)errors.push('同一冻结快照不得拆成多个同源组');
 for(const r of shadow.records)for(const s of r.sources)if(!seen.has(r.localId+'|'+s.id))errors.push('来源缺清单关联');
 return result();
}
