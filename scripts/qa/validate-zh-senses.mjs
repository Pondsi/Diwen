// 影子中文义项结构校验；不证明来源真实性、义项正确或人工批准。
export function validateZhSenses(data) {
  const errors=[];
  const outcome=()=>({valid:errors.length===0,structuralPass:errors.length===0,errors,semanticApproval:false,independentGold:false,requiresHumanReview:true});
  // UTF-16半开区间允许代理对整体，但禁止在高/低代理之间切开。
  const splitsPair=(s,i)=>i>0&&i<s.length&&/[\uD800-\uDBFF]/.test(s[i-1])&&/[\uDC00-\uDFFF]/.test(s[i]);
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const text=x=>typeof x==='string'&&x.trim().length>0;
  const zh=x=>text(x)&&/[\u3400-\u9fff]/u.test(x);
  const keys=(x,allowed,p)=>{if(!object(x)){errors.push(p+'必须为对象');return false;}for(const k of Object.keys(x))if(!allowed.includes(k))errors.push(p+'未知字段:'+k);return true;};
  if(!keys(data,['format','sourceLanguage','independentGold','records'],'顶层'))return outcome();
  if(data.format!=='diwen-zh-senses/1')errors.push('format错误');
  if(data.sourceLanguage!=='zh')errors.push('sourceLanguage必须zh');
  if(data.independentGold!==false)errors.push('不得声明独立gold');
  if(!Array.isArray(data.records)){errors.push('records必须数组');return outcome();}
  const ids=new Set();
  for(const [i,r] of data.records.entries()){
    const p='records['+i+']';
    if(!keys(r,['localId','lemma','definitionZh','usageBoundary','status','sources','examples','legacyLinks','mergeStatus'],p))continue;
    if(typeof r.localId!=='string'||!/^zh:sense:\d{6}$/.test(r.localId))errors.push(p+'本地ID格式错误');
    else if(ids.has(r.localId))errors.push(p+'本地ID重复');else ids.add(r.localId);
    if(!zh(r.lemma))errors.push(p+'lemma须含中文');
    if(!['draft','pending-review'].includes(r.status))errors.push(p+'禁止自动批准状态');
    for(const f of ['definitionZh','usageBoundary'])if(typeof r[f]!=='string'||(r.status==='pending-review'&&!zh(r[f])))errors.push(p+f+'须为文本，待审须含中文');
    if(r.mergeStatus!=='not-proposed')errors.push(p+'当前禁止提出跨语言合并');
    const sourceIds=new Set();
    if(!Array.isArray(r.sources))errors.push(p+'sources必须数组');
    else for(const s of r.sources){
      if(!keys(s,['id','lang','kind','locator','quote'],p+'.source'))continue;
      if(!text(s.id)||sourceIds.has(s.id))errors.push(p+'来源ID缺失或重复');else sourceIds.add(s.id);
      if(s.lang!=='zh'||!['corpus','dictionary'].includes(s.kind)||!text(s.locator)||!zh(s.quote))errors.push(p+'来源须为可定位中文材料');
    }
    if(!Array.isArray(r.examples))errors.push(p+'examples必须数组');
    else for(const e of r.examples){
      if(!keys(e,['text','start','end','surface','sourceId'],p+'.example'))continue;
      if(!zh(e.text)||!Number.isInteger(e.start)||!Number.isInteger(e.end)||e.start<0||e.end<=e.start||e.end>e.text.length||splitsPair(e.text,e.start)||splitsPair(e.text,e.end)||!text(e.surface)||e.text.slice(e.start,e.end)!==e.surface)errors.push(p+'例句跨度不一致');
      if(!sourceIds.has(e.sourceId))errors.push(p+'例句来源未登记');
      const s=Array.isArray(r.sources)?r.sources.find(s=>s?.id===e.sourceId):null;
      if(s&&typeof s.quote==='string'&&typeof e.text==='string'&&!s.quote.includes(e.text))errors.push(p+'例句不在来源摘录内');
    }
    if(r.status==='pending-review'&&(!r.sources?.length||!r.examples?.length))errors.push(p+'待审必须有来源和例句');
    if(!Array.isArray(r.legacyLinks))errors.push(p+'legacyLinks必须数组');
    else for(const l of r.legacyLinks){
      if(!keys(l,['coordinate','relation'],p+'.legacyLink'))continue;
      if(typeof l.coordinate!=='string'||!/^\d+:\d+$/.test(l.coordinate)||l.relation!=='unreviewed-reference')errors.push(p+'旧坐标只能待审追溯，不得等同');
    }
  }
  return outcome();
}
