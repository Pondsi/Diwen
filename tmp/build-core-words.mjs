// 重新生成核心词表（含新增 41 词）→ tmp/lang-core-words.json
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const roots = JSON.parse(readFileSync(join(root, 'data', 'roots.json'), 'utf8'));
const byEn = new Map();
for (const r of roots) byEn.set(r.lemma_en, r);

const want = [
  'I','you','he','she','we','they','who','what','one','two','three','four','five','ten','half',
  'water','fire','earth','wind','mountain','river','sea','lake','moon','sun','star','sky','day','night','rain','snow','ice','stone','cloud','lightning','thunder','sand','forest','valley','island',
  'person','head','hand','eye','ear','mouth','nose','tongue','heart','foot','tooth','hair','blood','bone','skin','face','finger','belly','back','neck','leg','arm','knee','breast','muscle',
  'dog','cat','bird','fish','horse','cow','sheep','chicken','pig','snake','bear','wolf','fox','elephant','monkey','rabbit','mouse','insect','animal','wing','egg','horn','tail',
  'tree','flower','grass','leaf','root','seed','fruit','wood','bamboo','pine','crop','grain','apple','bread','rice','salt','milk','meat','oil','tea','wine',
  'eat','drink','see','hear','say','speak','walk','run','sit','stand','sleep','wake','laugh','cry','give','take','buy','sell','think','know','love','fear','work','play','swim','fly','hit','throw','catch','open','close','come','go','hide','lie','dance','sing','write','read','wash','cut','burn','die','live','rest','smile','count','start','search','find',
  'big','small','good','bad','hot','cold','new','old','long','short','high','low','wide','narrow','thick','thin','deep','shallow','round','flat','hard','soft','sharp','dull','rough','warm','cool','wet','dry','dirty','clean','bright','dark','loud','quiet','sweet','sour','bitter','spicy','fragrant','stinky','red','yellow','blue','green','black','white','gray','beautiful','ugly','kind','cruel','polite','rude','honest','lazy','alive','dead','famous','common','rare','certain','necessary','enough','same','final','ancient','modern','wild','dense','tight','straight','blind','deaf','heavy','light','full','empty','fast','slow','right','wrong','many','few','near','far','strong','weak','young','tall','thick','sick',
  'house','home','door','road','city','country','money','book','school','friend','mother','father','son','daughter','brother','sister','king','soldier','priest','farmer','merchant','guest','host','word','story','song','grief','thought','time','year','season','spring','summer','autumn','winter','luck','fate','courage','honor','will','color','speed','piece','layer','row','unit','name','war','peace','language','question','answer','true','false','life','death','world','god','spirit','soul','mind','dream','hope','joy','pain','hunger','thirst','sickness','medicine','doctor','teacher','student','child','baby','man','woman','boy','girl','milk','sugar','moonlight'
];

const seen = new Set();
const out = [];
const missing = [];
for (const en of want) {
  if (seen.has(en)) continue;
  seen.add(en);
  const r = byEn.get(en);
  if (!r) { missing.push(en); continue; }
  out.push({ id: r.id, en: r.lemma_en, zh: r.lemma_zh, field: r.field });
}
writeFileSync(join(root, 'tmp', 'lang-core-words.json'), JSON.stringify(out, null, 2), 'utf8');
console.log(`核心词表：${out.length} 词（id 唯一 ${new Set(out.map((o) => o.id)).size === out.length}）`);
console.log(`roots 缺失（跳过）：${missing.length} -> ${missing.join(', ')}`);