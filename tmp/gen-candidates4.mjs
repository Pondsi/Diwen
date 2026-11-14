// 批量候选生成器 v4（补足至 3000）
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

// 抽象名词：社会制度
add('institution1', 'Object', ['SOMETHING'], [
  ['society','社会'],['community','社区'],['nation','民族'],['state_n','国家'],['empire','帝国'],
  ['republic','共和国'],['democracy','民主'],['monarchy','君主制'],['dictatorship','独裁'],['anarchy','无政府'],
  ['constitution','宪法'],['parliament','国会'],['senate','参议院'],['assembly','集会'],['committee','委员会'],
  ['department','部门'],['bureau','局'],['agency','机构'],['organization','组织'],['union','工会'],
  ['federation','联邦'],['alliance','联盟'],['coalition','联合政府'],['opposition','反对派'],['regime','政权'],
]);
// 经济行为
add('economy1', 'Process', ['DO', 'SOMETHING'], [
  ['produce','生产'],['consume','消费'],['distribute','分配'],['manufacture','制造'],['assemble','装配'],
  ['package','包装'],['ship_v','运输'],['store_v','储存'],['supply','供应'],['demand_v','需求'],
  ['import','进口'],['export','出口'],['bargain','讨价还价'],['negotiate','谈判'],['compete','竞争'],
  ['monopolize','垄断'],['invest','投资'],['borrow_v','借贷'],['save_v','储蓄'],['spend','花费'],
  ['earn','赚取'],['waste','浪费'],['afford','负担得起'],['charge_v','收费'],['pay','支付'],
]);
// 农业活动
add('farming1', 'Process', ['DO', 'SOMETHING'], [
  ['plow','犁地'],['sow','播种'],['harvest','收割'],['irrigate','灌溉'],['fertilize','施肥'],
  ['prune','修剪'],['weed','除草'],['graze','放牧'],['breed','繁殖'],['slaughter','屠宰'],
  ['plough_n','犁'],['sickle','镰刀'],['harvest_n','收获'],['crop','庄稼'],['orchard','果园'],
  ['pasture','牧场'],['barn','谷仓'],['silo','筒仓'],['tractor','拖拉机'],['scarecrow','稻草人'],
]);
// 渔猎
add('hunting1', 'Process', ['DO', 'SOMETHING'], [
  ['hunt','打猎'],['fish_v','捕鱼'],['trap_n','陷阱'],['bait','诱饵'],['net_n','渔网'],
  ['hook','钩子'],['spear','长矛'],['bow','弓'],['quiver','箭袋'],['prey','猎物'],
  ['predator','捕食者'],['nest','巢'],['burrow','洞穴'],['den','兽穴'],['herd','兽群'],
  ['flock','鸟群'],['swarm','蜂群'],['pack','兽群群'],['migration','迁徙'],['hibernate','冬眠'],
]);
// 身体动作与姿势
add('posture1', 'Process', ['DO', 'SOMETHING'], [
  ['kneel','跪'],['crouch','蹲伏'],['lean','倾斜靠'],['lie_v','躺'],['bend_v','弯腰'],
  ['bow_v','鞠躬'],['stretch_v','伸展身体'],['wave_v','挥手'],['point_v','指'],['nod','点头'],
  ['shake_v','摇头'],['clap','拍手'],['hug','拥抱'],['kiss','亲吻'],['hold_v','抱住'],
  ['carry_v','扛'],['drag','拖'],['push_v','推挤'],['pull_v','拉扯'],['climb_v','攀爬'],
]);
// 感官细节
add('sensation1', 'Quality', ['FEEL', 'SOMETHING'], [
  ['itch','痒'],['ache','酸痛'],['sting','刺痛'],['numb','麻木'],['tickle','发痒'],
  ['dizzy','眩晕'],['nausea','恶心'],['fatigue','疲劳'],['comfort_n','舒适'],['discomfort','不适'],
  ['pleasure','愉快感'],['soreness','疼痛感'],['warmth','温暖感'],['chill','寒意'],['pressure_n','压迫感'],
]);
// 颜色细分
add('color2', 'Quality', ['SEE', 'SOMETHING'], [
  ['scarlet','猩红'],['crimson','深红'],['maroon','栗色'],['coral','珊瑚色'],['salmon','鲑鱼色'],
  ['amber','琥珀色'],['beige','米色'],['ivory','象牙色'],['cream_n','奶油色'],['tan','棕褐色'],
  ['khaki','卡其色'],['olive','橄榄色'],['emerald','翠绿'],['teal','蓝绿'],['cyan','青色'],
  ['azure','天蓝'],['navy','海军蓝'],['indigo','靛蓝'],['lavender','薰衣草色'],['magenta','洋红'],
  ['violet_n','紫罗兰色'],['plum_n','梅子色'],['turquoise','绿松石色'],['golden','金色'],['silvery','银色'],
]);
// 材质与触感
add('material1', 'Quality', ['SOMETHING'], [
  ['rough','粗糙'],['smooth','光滑'],['sticky','黏'],['slippery','滑腻'],['fuzzy','毛茸茸'],
  ['silky','丝滑'],['coarse','粗劣'],['fragile','易碎'],['sturdy','结实'],['elastic','有弹性'],
  ['rigid','僵硬'],['transparent','透明'],['opaque','不透明'],['glossy','有光泽'],['matte','哑光'],
]);
// 声音
add('sound1', 'Quality', ['HEAR', 'SOMETHING'], [
  ['noise','噪音'],['melody_n','曲调'],['tone','音调'],['pitch','音高'],['volume_n','音量'],
  ['silence','寂静'],['whisper_n','低语'],['shout_n','喊叫'],['scream','尖叫'],['groan','呻吟'],
  ['sigh','叹息'],['giggle','咯咯笑'],['roar','咆哮'],['bark_n','犬吠'],['moo','牛叫'],
  ['chirp','鸟鸣'],['buzz','嗡嗡声'],['hiss','嘶嘶声'],['clatter','咔嗒声'],['bang','砰响'],
  ['rumble','隆隆声'],['crash','碰撞声'],['splash','溅水声'],['footstep','脚步声'],['heartbeat','心跳声'],
]);
// 抽象关系
add('relation1', 'Quality', ['SOMETHING'], [
  ['similarity','相似性'],['contrast','对比'],['connection','联系'],['separation','分离'],['union_n','结合'],
  ['order_n','顺序'],['sequence','序列'],['hierarchy','层级'],['balance_n','平衡'],['harmony_n','协调'],
  ['conflict','冲突'],['tension','紧张关系'],['dependence','依赖'],['independence','独立'],['influence','影响'],
  ['power','权力'],['authority','权威'],['control','控制'],['freedom_n','自由权'],['responsibility','责任'],
]);
// 教学动词
add('teaching1', 'Process', ['KNOW', 'DO'], [
  ['teach','教'],['train_v','训练'],['instruct','指导'],['demonstrate','演示'],['illustrate','说明'],
  ['correct_v','纠正'],['examine','考核'],['test_v','测试'],['evaluate','评估'],['grade_v','评分'],
  ['graduate_v','毕业'],['enroll','注册'],['attend','出席'],['participate','参与'],['practice','练习'],
  ['memorize','记忆'],['revise','复习'],['review','回顾'],['recite','背诵'],['comprehend','领会'],
]);
// 科技动作
add('computing2', 'Process', ['DO', 'SOMETHING'], [
  ['save_f','保存'],['open_f','打开文件'],['close_f','关闭文件'],['copy','复制'],['paste','粘贴'],
  ['cut_f','剪切'],['edit_v','编辑'],['format_v','格式化'],['print','打印'],['scan','扫描'],
  ['encrypt','加密'],['decrypt','解密'],['login','登录'],['logout','登出'],['register','注册'],
  ['connect','连接'],['disconnect','断开'],['sync','同步'],['stream','流式传输'],['compile','编译'],
  ['debug','调试'],['execute','执行'],['render','渲染'],['load','加载'],['crash_v','崩溃'],
]);
// 交通规则
add('traffic1', 'Object', ['SOMETHING'], [
  ['license','驾照'],['plate','车牌'],['brake','刹车'],['horn_n','喇叭'],['mirror_c','后视镜'],
  ['seatbelt','安全带'],['helmet_n','安全帽'],['speed_limit','限速'],['parking','停车'],['fuel','燃料'],
  ['petrol','汽油'],['diesel','柴油'],['charge_n','充电'],['tire','轮胎'],['gearbox','变速箱'],
]);
// 服饰补充
add('clothing2', 'Object', ['SOMETHING'], [
  ['collar','衣领'],['zipper','拉链'],['lace','花边'],['ribbon','缎带'],['bow_n','蝴蝶结'],
  ['jewel','宝石'],['ring','戒指'],['necklace','项链'],['bracelet','手链'],['earring','耳环'],
  ['brooch','胸针'],['crown','王冠'],['veil','面纱'],['mask','面具'],['wig','假发'],
  ['robe','长袍'],['cloak','斗篷'],['apron','围裙'],['overall','工装裤'],['swimsuit','泳衣'],
  ['pajamas','睡衣'],['sandal','凉鞋'],['slipper','拖鞋'],['heel','高跟鞋'],['sneaker','运动鞋'],
]);
// 家具补充
add('furniture1', 'Object', ['SOMETHING'], [
  ['bench','长凳'],['stool','凳子'],['armchair','扶手椅'],['couch','长沙发'],['mattress','床垫'],
  ['wardrobe','衣柜'],['dresser','梳妆台'],['desk','书桌'],['counter','柜台'],['cabinet','橱柜'],
  ['bookcase','书柜'],['nightstand','床头柜'],['hanger','衣架'],['hook_n','挂钩'],['rack','架子'],
]);
// 容器 / 量具
add('container1', 'Object', ['SOMETHING'], [
  ['jar','罐子'],['can','罐头'],['tin','锡罐'],['crate','板条箱'],['barrel','桶'],
  ['tank','罐箱'],['tub','盆'],['tray','托盘'],['saucer','茶碟'],['mug','马克杯'],
  ['flask','烧瓶'],['vase','花瓶'],['pitcher','水罐'],['thermos','保温瓶'],['sack','麻袋'],
  ['pouch','小袋'],['envelope_n','封套'],['carton','纸盒'],['tube','管子'],['cylinder_n','圆筒'],
]);
// 度量单位
add('measure1', 'Quality', ['MUCH', 'SOMETHING'], [
  ['meter','米'],['kilometer','千米'],['centimeter','厘米'],['millimeter','毫米'],['inch','英寸'],
  ['foot_m','英尺'],['yard','码'],['mile','英里'],['gram','克'],['kilogram','千克'],
  ['ton','吨'],['ounce','盎司'],['pound','磅'],['liter','升'],['milliliter','毫升'],
  ['gallon','加仑'],['degree_n','度'],['celsius','摄氏度'],['fahrenheit','华氏度'],['watt','瓦特'],
  ['volt','伏特'],['ampere','安培'],['joule','焦耳'],['hectare','公顷'],['acre','英亩'],
]);
fs.writeFileSync(D + 'tmp/concept-candidates.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
process.stdout.write(JSON.stringify({ candidates: out.length, dupEn, dupZh, fields: new Set(out.map(o => o.field)).size }) + '\n');
