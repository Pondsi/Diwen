// 批量候选生成器 v3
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

// 昆虫 / 小型生物
add('insect1', 'Object', ['LIVE', 'SOMETHING'], [
  ['fly_n','苍蝇'],['mosquito','蚊子'],['beetle','甲虫'],['moth','飞蛾'],['cockroach','蟑螂'],
  ['cricket','蟋蟀'],['grasshopper','蝗虫'],['dragonfly','蜻蜓'],['ladybug','瓢虫'],['termite','白蚁'],
  ['snail','蜗牛'],['slug','蛞蝓'],['centipede','蜈蚣'],['scorpion','蝎子'],['jellyfish','水母'],
  ['starfish','海星'],['octopus','章鱼'],['squid','鱿鱼'],['lobster','龙虾'],['oyster','牡蛎'],
]);
// 鸟兽补充
add('animal3', 'Object', ['LIVE', 'SOMETHING'], [
  ['sparrow','麻雀'],['crow','乌鸦'],['swan','天鹅'],['goose','鹅'],['turkey','火鸡'],
  ['peacock','孔雀'],['falcon','猎鹰'],['hawk','鹰隼'],['vulture','秃鹫'],['penguin','企鹅'],
  ['ostrich','鸵鸟'],['giraffe','长颈鹿'],['zebra','斑马'],['rhino','犀牛'],['hippo','河马'],
  ['kangaroo','袋鼠'],['panda','熊猫'],['leopard','豹'],['cheetah','猎豹'],['hyena','鬣狗'],
  ['otter','水獭'],['beaver','河狸'],['squirrel','松鼠'],['hedgehog','刺猬'],['bat','蝙蝠'],
  ['mole','鼹鼠'],['lamb','羔羊'],['calf','小牛'],['piglet','小猪'],['puppy','小狗'],
  ['kitten','小猫'],['chick','小鸡'],['foal','小马'],['cub','幼兽'],['tadpole','蝌蚪'],
]);
// 植物补充
add('plant2', 'Object', ['LIVE', 'SOMETHING'], [
  ['trunk_n','树干'],['bark','树皮'],['twig','细枝'],['bud','芽'],['petal','花瓣'],
  ['pollen','花粉'],['nectar','花蜜'],['thorn','刺'],['fern','蕨类'],['palm','棕榈'],
  ['bamboo','竹子'],['oak','橡树'],['pine','松树'],['maple','枫树'],['willow','柳树'],
  ['birch','桦树'],['cedar','雪松'],['cactus','仙人掌'],['rose','玫瑰'],['tulip','郁金香'],
  ['lily','百合'],['daisy','雏菊'],['orchid','兰花'],['sunflower','向日葵'],['violet','紫罗兰'],
  ['wheat_n','小麦苗'],['hay','干草'],['straw','稻草'],['compost','堆肥'],['manure','粪肥'],
]);
// 水果蔬菜补充
add('food3', 'Object', ['SOMETHING'], [
  ['cherry','樱桃'],['plum','李子'],['apricot','杏'],['fig','无花果'],['date_n','枣'],
  ['mango','芒果'],['papaya','木瓜'],['pineapple','菠萝'],['coconut','椰子'],['melon','甜瓜'],
  ['watermelon','西瓜'],['kiwi','猕猴桃'],['blueberry','蓝莓'],['raspberry','树莓'],['blackberry','黑莓'],
  ['cranberry','蔓越莓'],['avocado','牛油果'],['pumpkin','南瓜'],['cucumber','黄瓜'],['pepper_n','甜椒'],
  ['spinach','菠菜'],['lettuce','生菜'],['broccoli','西兰花'],['cauliflower','花椰菜'],['celery','芹菜'],
  ['asparagus','芦笋'],['radish','萝卜'],['beet','甜菜'],['mushroom','蘑菇'],['garlic_n','蒜头'],
]);
// 调味 / 饮品
add('food4', 'Object', ['SOMETHING'], [
  ['cinnamon','肉桂'],['nutmeg','肉豆蔻'],['clove','丁香'],['saffron','藏红花'],['vanilla','香草'],
  ['mustard','芥末'],['ketchup','番茄酱'],['mayonnaise','蛋黄酱'],['yogurt','酸奶'],['cream','奶油'],
  ['ice','冰'],['soda','汽水'],['beer','啤酒'],['wine','葡萄酒'],['whiskey','威士忌'],
  ['vodka','伏特加'],['champagne','香槟'],['cider','苹果酒'],['cocoa','可可'],['syrup','糖浆'],
]);
// 手部动作 / 精细动作
add('actVerb4', 'Process', ['DO', 'SOMETHING'], [
  ['grab','抓住'],['pinch','捏'],['squeeze','挤压'],['twist','扭转'],['bend','弯曲'],
  ['stretch','伸展'],['shake','摇动'],['swing','摆动'],['spin','旋转'],['roll','滚动'],
  ['flip','翻转'],['poke','戳'],['scratch','抓挠'],['rub','摩擦'],['stroke','抚摸'],
  ['pat','轻拍'],['slap','扇打'],['punch','拳击打'],['stab','刺'],['bite','咬'],
  ['lick','舔'],['chew','咀嚼'],['swallow','吞下'],['spit','吐'],['suck','吸'],
  ['blow_v','吹气'],['breathe_v','呼吸'],['cough_v','咳'],['sneeze','打喷嚏'],['yawn','打哈欠'],
]);
// 状态变化
add('changeVerb1', 'Process', ['BECOME', 'SOMETHING'], [
  ['become','变成'],['grow_v','变得'],['turn_v','转为'],['remain','保持'],['stay','停留'],
  ['increase','增加'],['decrease','减少'],['expand','扩张'],['shrink','收缩'],['improve','改善'],
  ['worsen','恶化'],['develop','发展'],['evolve','演化'],['transform','转变'],['convert','转换'],
  ['dissolve','溶解'],['evaporate','蒸发'],['condense','凝结'],['explode','爆炸'],['collapse','崩塌'],
  ['erode','侵蚀'],['rust','生锈'],['rot','腐烂'],['ferment','发酵'],['sprout','发芽'],
]);
// 领属 / 交换
add('possession1', 'Process', ['HAVE', 'SOMETHING'], [
  ['own','拥有'],['possess','持有'],['belong','归属'],['share','分享'],['lend','借出'],
  ['borrow','借入'],['owe','欠'],['repay','偿还'],['donate','捐赠'],['inherit','继承'],
  ['exchange','交换'],['swap','互换'],['trade_v','交易'],['rent','租'],['lease','出租'],
  ['hire','雇佣'],['employ','聘用'],['dismiss','解雇'],['retire','退休'],['resign','辞职'],
]);
// 心理 / 意愿
add('volition1', 'Process', ['WANT', 'SOMETHING'], [
  ['want','想要'],['wish','愿望'],['desire','渴望'],['need','需要'],['demand','要求'],
  ['request','请求'],['beg','乞求'],['insist','坚持'],['refuse','拒绝'],['accept','接受'],
  ['allow','允许'],['forbid','禁止'],['permit','准许'],['order_v','命令'],['suggest','建议'],
  ['advise','劝告'],['persuade','说服'],['convince','使信服'],['encourage','鼓励'],['discourage','使气馁'],
  ['threaten','威胁'],['comfort','安慰'],['praise','赞扬'],['blame','责备'],['criticize','批评'],
]);
// 家居 / 家务
add('household1', 'Object', ['SOMETHING'], [
  ['broom','扫帚'],['mop','拖把'],['bucket','水桶'],['sponge','海绵'],['soap','肥皂'],
  ['towel','毛巾'],['comb','梳子'],['toothbrush','牙刷'],['razor','剃刀'],['perfume','香水'],
  ['iron_n','熨斗'],['vacuum_n','吸尘器'],['refrigerator','冰箱'],['freezer','冷冻柜'],['microwave','微波炉'],
  ['toaster','烤面包机'],['blender','搅拌机'],['dishwasher','洗碗机'],['washing_machine','洗衣机'],['dryer','烘干机'],
  ['fan','风扇'],['heater','加热器'],['air_conditioner','空调'],['radiator','暖气片'],['sink_n','水槽'],
  ['faucet','水龙头'],['drain_n','下水道'],['toilet','马桶'],['bathtub','浴缸'],['shower','淋浴'],
]);
// 办公用品
add('office1', 'Object', ['SOMETHING'], [
  ['pen','钢笔'],['pencil','铅笔'],['eraser','橡皮'],['ruler','尺子'],['notebook','笔记本'],
  ['envelope','信封'],['stamp','邮票'],['folder_n','文件夹'],['binder','活页夹'],['stapler','订书机'],
  ['scissors','剪刀'],['tape','胶带'],['glue_n','胶'],['marker','记号笔'],['highlighter','荧光笔'],
  ['calculator','计算器'],['ledger','账本'],['invoice','发票'],['form','表格'],['receipt_n','小票'],
  ['calendar','日历'],['agenda','议程'],['memo','备忘录'],['report','报告'],['proposal','提案'],
]);
// 建筑内部空间
add('interior1', 'Site', ['PLACE', 'SOMETHING'], [
  ['hall','大厅'],['corridor','走廊'],['lobby','门厅'],['basement','地下室'],['attic','阁楼'],
  ['ceiling','天花板'],['entrance','入口'],['exit_n','出口'],['elevator','电梯'],['escalator','扶梯'],
  ['platform','站台'],['balcony_n','露台'],['porch','门廊'],['patio','庭院'],['shed','棚屋'],
]);
// 教育机构 / 学术
add('academic1', 'Object', ['SOMETHING'], [
  ['lecture','讲座'],['seminar','研讨会'],['curriculum','课程表'],['syllabus','教学大纲'],['course','课程'],
  ['assignment','作业任务'],['essay','论文'],['thesis','学位论文'],['research','研究'],['experiment','实验'],
  ['hypothesis','假说'],['theory','理论'],['analysis','分析'],['method','方法'],['result','结果'],
  ['conclusion_n','结论'],['reference','参考文献'],['citation','引用'],['plagiarism','剽窃'],['scholarship','奖学金'],
  ['diploma','毕业证书'],['qualification','资格'],['certificate','证书'],['tuition','学费'],['semester','学期'],
]);
// 媒体 / 传播
add('media3', 'Object', ['SOMETHING'], [
  ['newspaper','报纸'],['magazine','杂志'],['journal','期刊'],['article','文章'],['headline','标题'],
  ['column','专栏'],['editorial','社论'],['advertisement','广告'],['broadcast','广播'],['podcast','播客'],
  ['channel','频道'],['program_n','节目'],['episode','剧集'],['series','系列'],['documentary','纪录片'],
  ['interview','采访'],['announcement','公告'],['press','新闻界'],['reporter','报道者'],['broadcast_v','播出'],
]);
// 情绪细分
add('emotion4', 'Quality', ['FEEL', 'SOMETHING'], [
  ['joy','喜悦'],['sorrow','悲哀'],['grief','悲痛'],['anger','愤怒'],['rage','暴怒'],
  ['terror','恐惧'],['horror','惊骇'],['anxiety','焦虑'],['relief','宽慰'],['contentment','满足'],
  ['delight','愉快'],['disgust','厌恶'],['contempt','轻蔑'],['envy','羡慕'],['pride','骄傲'],
  ['shame','羞耻'],['guilt_n','内疚'],['remorse','悔恨'],['longing','思念'],['nostalgia','怀旧'],
  ['affection','喜爱'],['passion','激情'],['sympathy','同情'],['empathy','共情'],['trust','信任'],
]);
// 时间 / 频次
add('time3', 'TemporalRegion', ['TIME', 'SOMETHING'], [
  ['dawn','黎明'],['dusk','黄昏'],['sunrise','日出'],['decade','十年'],['century','世纪'],
  ['millennium','千禧年'],['era','时代'],['period','时期'],['moment','时刻'],['instant','瞬间'],
  ['duration','持续时间'],['interval','间隔'],['deadline','截止日期'],['schedule_v','安排'],['early','早'],
  ['late','晚'],['soon','不久'],['recently','最近'],['already','已经'],['still','仍然'],
  ['always','总是'],['never','从不'],['often','经常'],['seldom','很少'],['sometimes','有时'],
  ['usually','通常'],['rarely','难得'],['immediately','立刻'],['eventually','最终'],['gradually','逐渐'],
]);
// 空间关系
add('space2', 'SpatialRegion', ['PLACE', 'SOMETHING'], [
  ['above','上方'],['below','下方'],['beside','旁边'],['between','之间'],['among','之中'],
  ['inside','内部'],['outside','外部'],['around','周围'],['across','横跨'],['along','沿着'],
  ['through','穿过'],['beyond','超出'],['behind','后面'],['ahead','前方'],['opposite_p','对面'],
  ['left','左'],['right_d','右'],['north','北'],['south','南'],['east','东'],
  ['west','西'],['center','中心'],['edge','边缘'],['corner','角落'],['surface','表面'],
  ['bottom','底部'],['top','顶部'],['middle','中间'],['side','侧面'],['distance','距离'],
]);
// 数量 / 程度
add('quantity2', 'Quality', ['MUCH', 'SOMETHING'], [
  ['all','全部'],['some','一些'],['none','没有'],['many','许多'],['few','少数'],
  ['several','几个'],['most','大多数'],['each','每个'],['every','每个'],['both','两者'],
  ['either','任一'],['neither','都不'],['whole','整体'],['part','部分'],['piece','一块'],
  ['portion','份'],['amount','数量'],['total','总计'],['more','更多'],['less','更少'],
  ['enough_a','充足'],['plenty','大量'],['scarcity','稀缺'],['abundance','丰富'],['tiny','微小'],
  ['huge','巨大'],['enormous','庞大'],['slight','轻微'],['extreme','极端'],['moderate','适中'],
]);
fs.writeFileSync(D + 'tmp/concept-candidates.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
process.stdout.write(JSON.stringify({ candidates: out.length, dupEn, dupZh, fields: new Set(out.map(o => o.field)).size }) + '\n');
