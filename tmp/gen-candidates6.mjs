// 批量候选生成器 v6（收尾至 3000）
import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const enSet = new Set(roots.map(r => String(r.lemma_en).toLowerCase()));
const zhSet = new Set(roots.map(r => String(r.lemma_zh)));
const out = [];
let dupEn = 0, dupZh = 0;
const add = (field, bfo, nsm, pairs) => {
  for (const [en, zh] of pairs) {
    if (!en || !zh) continue;
    if (enSet.has(en.toLowerCase())) { dupEn++; continue; }
    if (zhSet.has(zh)) { dupZh++; continue; }
    enSet.add(en.toLowerCase()); zhSet.add(zh);
    out.push({ en, zh, field, bfo, nsm });
  }
};

add('abstract1', 'Quality', ['SOMETHING'], [
  ['possibility','可能性'],['necessity','必然性'],['certainty','确定性'],['probability_n','或然性'],['chance','机会'],
  ['opportunity','机遇'],['risk','风险'],['danger','危险'],['safety','安全'],['security','保障'],
  ['advantage','优势'],['disadvantage','劣势'],['benefit','益处'],['harm','损害'],['value','价值'],
  ['quality','品质'],['defect','缺陷'],['feature','特征'],['property_n','属性'],['condition_n','状况'],
]);
add('abstract2', 'Quality', ['SOMETHING'], [
  ['beginning','开始'],['end_n','结束'],['process_n','过程'],['result_n','成效'],['cause_n','起因'],
  ['purpose_n','意图'],['goal','目标'],['aim','目的'],['motive','动机'],['reason','缘由'],
  ['method_n','办法'],['means','手段'],['way','方式'],['approach_n','途径'],['solution','解决方案'],
  ['problem','问题'],['difficulty','困难'],['obstacle','障碍'],['challenge','挑战'],['success','成功'],
]);
add('abstract3', 'Quality', ['SOMETHING'], [
  ['failure','失败'],['mistake','错误'],['error','差错'],['accident','事故'],['disaster','灾难'],
  ['emergency','紧急情况'],['crisis','危机'],['conflict_n','争端'],['dispute','纠纷'],['quarrel','争吵'],
  ['argument','争论'],['agreement_n','共识'],['compromise','妥协'],['cooperation','合作'],['competition','竞争'],
  ['support','支持'],['opposition_n','抵制'],['criticism','批评'],['praise_n','称赞'],['recognition','认可'],
]);
add('abstract4', 'Quality', ['SOMETHING'], [
  ['honor','荣誉'],['glory','光荣'],['fame','名声'],['reputation','声誉'],['status','地位'],
  ['rank','等级'],['class_n','阶层'],['wealth','财富'],['poverty','贫困'],['luxury','奢华'],
  ['comfort_l','安逸'],['hardship','艰辛'],['suffering','苦难'],['happiness','幸福'],['misery','悲惨'],
  ['pleasure_n','快乐'],['satisfaction','满意'],['disappointment','失望'],['frustration','挫败'],['stress','压力'],
]);
add('abstract5', 'Quality', ['SOMETHING'], [
  ['health_n','健康状态'],['illness','病痛'],['strength','力量'],['weakness','弱点'],['ability','能力'],
  ['skill','技能'],['talent','天赋'],['gift','才能'],['genius','天才'],['intelligence','智力'],
  ['creativity','创造力'],['imagination','想象力'],['memory_c','记忆力'],['attention','注意力'],['concentration','专注'],
  ['patience_n','耐性'],['courage','勇气'],['fear_n','恐惧感'],['anger_n','怒气'],['joy_n','欢欣'],
]);
add('verbDaily1', 'Process', ['DO', 'SOMETHING'], [
  ['wake','醒来'],['dress','穿衣'],['comb_v','梳头'],['shave','刮胡子'],['brush_v','刷'],
  ['bathe','洗澡'],['wash_v','洗涤'],['rinse','冲洗'],['dry_v','擦干'],['iron_v','熨烫'],
  ['fold','折叠'],['hang','悬挂'],['pack','打包'],['unpack','拆包'],['tidy','整理'],
  ['dust','除尘'],['scrub','擦洗'],['rinse_v','漂洗'],['polish_v','抛光'],['repair','修理'],
  ['fix','修好'],['replace','替换'],['assemble_v','组装'],['install_v','安装'],['adjust','调整'],
]);
add('verbDaily2', 'Process', ['DO', 'SOMETHING'], [
  ['lock_v','上锁'],['unlock','开锁'],['switch_v','切换'],['plug_v','插上'],['unplug','拔下'],
  ['turn_on','开启'],['turn_off','关掉'],['light_v','点燃'],['extinguish','熄灭'],['heat','加热'],
  ['cool_v','冷却'],['warm_v','加温'],['freeze_v','冷冻'],['thaw','解冻'],['store','存放'],
  ['fetch','去取'],['deliver','递送'],['send','发送'],['receive','接收'],['collect','收集'],
]);
add('verbSocial1', 'Process', ['DO', 'SOMEONE'], [
  ['visit','拜访'],['invite','邀请'],['welcome','欢迎'],['introduce','介绍'],['meet','会面'],
  ['join','加入'],['separate','分开'],['gather','聚集'],['disperse','散开'],['accompany','陪伴'],
  ['assist','协助'],['help','帮助'],['serve','服务'],['treat','对待'],['respect','尊重'],
  ['admire','钦佩'],['envy_v','羡慕'],['forgive','原谅'],['punish','惩罚'],['reward','奖励'],
]);
add('verbBody1', 'Process', ['DO', 'SOMETHING'], [
  ['sit_v','坐下'],['rise_v','起身'],['sleep_v','入睡'],['rest_v','歇息'],['relax','放松'],
  ['exercise_v','锻炼'],['stretch_b','拉伸'],['sweat','出汗'],['shiver','发抖'],['faint','晕倒'],
  ['vomit','呕吐'],['bleed','流血'],['heal','愈合'],['recover','痊愈'],['endure','忍受'],
]);
add('plant3', 'Object', ['LIVE', 'SOMETHING'], [
  ['algae','藻类'],['lichen','地衣'],['mushroom_n','菌菇'],['fungus','真菌'],['spore','孢子'],
  ['sap','树液'],['resin','树脂'],['sawdust','锯末'],['log','原木'],['timber','木材'],
]);
add('textile1', 'Object', ['SOMETHING'], [
  ['cotton','棉花'],['wool','羊毛'],['silk','丝绸'],['linen','亚麻'],['leather','皮革'],
  ['fur','毛皮'],['fabric','织物'],['canvas','帆布'],['velvet','天鹅绒'],['denim','牛仔布'],
]);
add('symbol1', 'Object', ['SOMETHING'], [
  ['symbol','符号'],['sign','标志'],['mark','记号'],['badge','徽章'],['flag','旗帜'],
  ['emblem','纹章'],['seal','印章'],['stamp_n','图章'],['brand_m','烙印'],['label','标签'],
]);
add('measure3', 'Quality', ['MUCH', 'SOMETHING'], [
  ['dozen_n','十二个'],['score_n','二十'],['gross','144个'],['metric','公制'],['imperial','英制'],
]);
fs.writeFileSync(D + 'tmp/concept-candidates.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
process.stdout.write(JSON.stringify({ candidates: out.length, dupEn, dupZh, fields: new Set(out.map(o => o.field)).size }) + '\n');
