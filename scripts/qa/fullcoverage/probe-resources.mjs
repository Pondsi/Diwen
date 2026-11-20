// 资源探针：本地 ollama 单模型策展速度/质量 + 1-D 端点单发延迟。key 仅内存。
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
const KEY_PATH = process.env.DIWEN_KEYS_FILE || 'C:/Users/p/.openclaw/workspace/大龙虾互动区/12-D.txt';
function loadKeys(){const txt=fs.readFileSync(KEY_PATH,'utf8');const keys={};let cur=null,base=null;for(const l of txt.split('\n')){const t=l.trim();if(!t)continue;if(/^[^:：]+[:：]\s*$/.test(t))cur=t.replace(/[:：]\s*$/,'');else if(t.startsWith('sk-'))keys[cur]=t;else if(t.startsWith('http'))base=t;}return{keys,base:process.env.DIWEN_CLOUD_BASE||base||'https://8888ok.cc/v1'};}
const { keys, base } = loadKeys();
const WORDS = ['磋商','蹉跎','踌躇'];
const PROMPT = '你是迪文概念策展器。对每个中文词判定类型并策展。content词给senses:[{sense_key(英文小写下划线),lemma_zh(规范中文词),definitionZh(纯中文辞书定义≥4字),bfo_type(Object/Process/Quality/Site/Role/ObjectAggregate/GenericallyDependentContinuant/TemporalRegion/SpatialRegion之一),nsm(恰好4个互异基元,取自SOMETHING DO PEOPLE PLACE LIVE FEEL BODY KNOW GOOD TIME THINK SAY SEE HAPPEN MOVE HAVE NOT BAD WORDS CAN WANT MANY NOW THE_SAME ONE AFTER TRUE OTHER EXIST INSIDE TWO THIS FOR_SOME_TIME SOME ALL VERY MAYBE DIE BEFORE LIKE MORE SMALL BIG NEAR DONT_WANT LITTLE BELOW SIDE HEAR)}]。专名/虚词type=proper或function,senses=[]。严格JSON{"results":[{"word","type","senses":[...]}]}。词表：'+WORDS.join('、');
const schema={type:'object',properties:{results:{type:'array',items:{type:'object',properties:{word:{type:'string'},type:{type:'string'},senses:{type:'array'}},required:['word','type']}}},required:['results']};
async function probeOllama(model){
  const t0=Date.now();
  try{
    const r=await fetch('http://localhost:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:false,think:false,format:'json',options:{temperature:0.2,num_predict:1200},messages:[{role:'user',content:PROMPT}]}),signal:AbortSignal.timeout(180000)});
    const j=await r.json();const txt=j.message&&j.message.content||'';
    let ok='parse-fail';try{const p=JSON.parse(txt.slice(txt.indexOf('{'),txt.lastIndexOf('}')+1));ok='results='+(p.results?p.results.length:'?');}catch(e){}
    console.log('OLLAMA',model,'ms='+(Date.now()-t0),ok,'sample='+txt.slice(0,160).replace(/\n/g,' '));
  }catch(e){console.log('OLLAMA',model,'ERR',String(e.message||e).slice(0,80),'ms='+(Date.now()-t0));}
}
async function probe1D(model){
  const t0=Date.now();
  try{
    const cfg=resolveProvider({name:'probe',baseURL:base,model,schemaMode:'strict',think:false,apiKeyEnv:null});
    cfg.apiKey=keys['1-D'];cfg.hasKey=true;cfg.timeoutMs=120000;
    const raw=await openAICompatibleTransport(PROMPT,schema,cfg);
    let ok='parse-fail';try{const p=JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1));ok='results='+(p.results?p.results.length:'?');}catch(e){}
    console.log('1-D',model,'ms='+(Date.now()-t0),ok);
  }catch(e){console.log('1-D',model,'ERR',String(e.message||e).slice(0,80),'ms='+(Date.now()-t0));}
}
const which=process.argv[2]||'all';
if(which==='ollama'||which==='all'){await probeOllama(process.argv[3]||'qwen3:8b');}
if(which==='1d'||which==='all'){await probe1D('deepseek-v4-flash');}