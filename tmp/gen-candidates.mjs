// 生成大规模概念候选：按主题组批量产出 en/zh/bfo/nsm
// 输出 tmp/concept-candidates.json（追加模式：只新增不重复）
import fs from 'node:fs';

const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';

const G = [];
const add = (field, bfo, nsm, pairs) => { for (const [en, zh] of pairs) G.push({ en, zh, field, bfo, nsm }); };

// ---- 职业 / 社会角色 ----
add('occupation1', 'Object', ['PEOPLE', 'SOMEONE'], [
  ['doctor','医生'],['nurse','护士'],['teacher2','老师'],['driver','司机'],['cook','厨师'],
  ['farmer','农民'],['worker','工人'],['soldier','士兵'],['police','警察'],['lawyer','律师'],
  ['engineer','工程师'],['artist','艺术家'],['singer','歌手'],['actor','演员'],['writer','作家'],
  ['journalist','记者'],['scientist','科学家'],['dentist','牙医'],['barber','理发师'],['tailor','裁缝'],
  ['carpenter','木匠'],['mechanic','机械师'],['plumber','水管工'],['electrician','电工'],['pilot','飞行员'],
  ['sailor','水手'],['fisherman','渔夫'],['hunter','猎人'],['guard','守卫'],['servant','仆人'],
  ['manager','经理'],['boss','老板'],['secretary','秘书'],['clerk','职员'],['cashier','收银员'],
  ['waiter','服务员'],['cleaner','清洁工'],['gardener','园丁'],['baker','面包师'],['butcher','屠夫'],
]);

// ---- 建筑 / 场所 ----
add('place1', 'Site', ['PLACE', 'SOMETHING'], [
  ['house2','房子'],['room','房间'],['kitchen','厨房'],['bathroom','浴室'],['bedroom','卧室'],
  ['door','门'],['window','窗户'],['wall','墙'],['floor','地板'],['roof','屋顶'],
  ['stair','楼梯'],['garden','花园'],['yard','院子'],['garage','车库'],['shop','商店'],
  ['market2','市场'],['bank2','银行'],['hospital','医院'],['school2','学校'],['library','图书馆'],
  ['museum','博物馆'],['theater','剧院'],['cinema','电影院'],['restaurant','餐厅'],['hotel','旅馆'],
  ['airport','机场'],['station','车站'],['port','港口'],['bridge','桥'],['road','道路'],
  ['street','街道'],['square','广场'],['park','公园'],['factory','工厂'],['office','办公室'],
  ['church','教堂'],['temple','寺庙'],['prison','监狱'],['tower','塔'],['castle','城堡'],
  ['village','村庄'],['town','城镇'],['city2','城市'],['country','国家'],['island','岛'],
]);

// ---- 家具 / 日常物品 ----
add('object-home1', 'Object', ['SOMETHING'], [
  ['table2','桌子'],['chair','椅子'],['bed','床'],['sofa','沙发'],['shelf','架子'],
  ['cupboard','柜子'],['drawer','抽屉'],['mirror','镜子'],['lamp','灯'],['candle','蜡烛'],
  ['pillow','枕头'],['blanket','毯子'],['curtain','窗帘'],['carpet','地毯'],['clock','钟'],
  ['key','钥匙'],['lock','锁'],['basket','篮子'],['box','盒子'],['bag','袋子'],
  ['bottle','瓶子'],['glass_n','玻璃杯'],['plate','盘子'],['bowl','碗'],['spoon','勺子'],
  ['fork','叉子'],['knife','刀'],['pot','锅'],['pan','平底锅'],['kettle','水壶'],
]);

// ---- 衣物 ----
add('clothing1', 'Object', ['SOMETHING'], [
  ['clothes','衣服'],['shirt','衬衫'],['coat','外套'],['trousers','裤子'],['skirt','裙子'],
  ['dress','连衣裙'],['shoe','鞋'],['boot','靴子'],['hat','帽子'],['cap','便帽'],
  ['sock','袜子'],['glove','手套'],['scarf','围巾'],['belt','腰带'],['button','纽扣'],
  ['pocket','口袋'],['sleeve','袖子'],['uniform','制服'],['jacket','夹克'],['sweater','毛衣'],
]);

// ---- 工具 / 材料 ----
add('tool1', 'Object', ['SOMETHING'], [
  ['hammer','锤子'],['saw','锯'],['nail','钉子'],['screw','螺丝'],['rope','绳子'],
  ['wire','电线'],['pipe','管子'],['brush','刷子'],['needle','针'],['thread','线'],
  ['cloth','布'],['paper','纸'],['wood','木头'],['metal','金属'],['iron','铁'],
  ['steel','钢'],['gold','金子'],['silver','银子'],['copper','铜'],['plastic','塑料'],
  ['glass_m','玻璃'],['rubber','橡胶'],['oil','油'],['gas','气体'],['salt','盐'],
  ['sugar','糖'],['flour','面粉'],['rice','米'],['bread','面包'],['milk','牛奶'],
]);

// ---- 食物 / 饮料 ----
add('food1', 'Object', ['SOMETHING'], [
  ['meat','肉'],['egg','蛋'],['cheese','奶酪'],['butter','黄油'],['soup','汤'],
  ['vegetable','蔬菜'],['fruit2','水果'],['apple','苹果'],['orange','橙子'],['banana','香蕉'],
  ['grape','葡萄'],['peach','桃子'],['pear','梨'],['strawberry','草莓'],['lemon','柠檬'],
  ['potato','土豆'],['tomato','番茄'],['onion','洋葱'],['carrot','胡萝卜'],['cabbage','卷心菜'],
  ['bean','豆子'],['corn','玉米'],['wheat','小麦'],['honey','蜂蜜'],['cake','蛋糕'],
  ['cookie','饼干'],['chocolate','巧克力'],['coffee','咖啡'],['tea','茶'],['juice','果汁'],
]);

// ---- 动物 / 植物补充 ----
add('animal2', 'Object', ['LIVE', 'SOMETHING'], [
  ['goat','山羊'],['deer','鹿'],['fox','狐狸'],['frog','青蛙'],['turtle','乌龟'],
  ['crab','螃蟹'],['shrimp','虾'],['butterfly','蝴蝶'],['bee','蜜蜂'],['ant','蚂蚁'],
  ['spider','蜘蛛'],['worm','虫'],['eagle','鹰'],['owl','猫头鹰'],['pigeon','鸽子'],
  ['parrot','鹦鹉'],['whale','鲸鱼'],['shark','鲨鱼'],['dolphin','海豚'],['camel','骆驼'],
]);

add('plant1', 'Object', ['LIVE', 'SOMETHING'], [
  ['grass','草'],['leaf','叶子'],['root','根'],['branch','树枝'],['seed','种子'],
  ['fruit_n','果实'],['forest','森林'],['bush','灌木'],['vine','藤'],['moss','苔藓'],
]);

// ---- 动作补充 ----
add('actVerb3', 'Process', ['DO', 'SOMETHING'], [
  ['push','推'],['pull','拉'],['lift','举起'],['drop','掉落'],['hold','握住'],
  ['hit','打'],['kick','踢'],['cut','切'],['dig','挖'],['wash','洗'],
  ['clean','清洁'],['cook','烹饪'],['bake','烘烤'],['boil','煮沸'],['fry','油炸'],
  ['mix','混合'],['pour','倒'],['fill','装满'],['empty_v','倒空'],['wrap','包裹'],
  ['tie','系'],['untie','解开'],['sweep','扫'],['polish','擦亮'],['paint','涂色'],
  ['draw_v','画'],['write2','写'],['read2','读'],['count','数'],['measure_v','测量'],
]);

// ---- 移动 / 交通 ----
add('motion1', 'Process', ['MOVE', 'SOMETHING'], [
  ['drive','驾驶'],['ride','骑'],['fly','飞'],['swim','游泳'],['climb','爬'],
  ['crawl','爬行'],['slide','滑'],['fall','落下'],['rise','上升'],['enter','进入'],
  ['exit','离开'],['arrive','到达'],['leave','离开'],['travel','旅行'],['return','返回'],
  ['follow','跟随'],['chase','追赶'],['escape','逃跑'],['approach','接近'],['cross','穿过'],
]);

// ---- 交通 / 载具 ----
add('vehicle1', 'Object', ['SOMETHING'], [
  ['car','汽车'],['bus','公交车'],['train','火车'],['ship','船'],['boat','小船'],
  ['plane','飞机'],['bicycle','自行车'],['motorcycle','摩托车'],['truck','卡车'],['taxi','出租车'],
  ['wheel','轮子'],['engine','发动机'],['ticket','票'],
]);

// ---- 抽象 / 思维 ----
add('mind1', 'Process', ['THINK', 'SOMETHING'], [
  ['think','想'],['know','知道'],['believe','相信'],['understand','理解'],['remember','记得'],
  ['forget','忘记'],['learn','学习'],['study','研究'],['decide','决定'],['choose','选择'],
  ['guess','猜'],['doubt','怀疑'],['imagine','想象'],['dream_v','做梦'],['hope','希望'],
  ['fear','害怕'],['worry','担心'],['regret','后悔'],['agree','同意'],['disagree','反对'],
]);

// ---- 情感 ----
add('emotion3', 'Quality', ['FEEL', 'SOMETHING'], [
  ['happy','快乐'],['sad','悲伤'],['angry','生气'],['afraid','害怕'],['calm','平静'],
  ['excited','兴奋'],['tired','疲倦'],['bored','无聊'],['surprised','惊讶'],['proud','自豪'],
  ['ashamed','羞愧'],['jealous','嫉妒'],['lonely','孤独'],['grateful','感激'],['curious','好奇'],
]);

// ---- 交际动词 ----
add('speech2', 'Process', ['SAY', 'SOMETHING'], [
  ['say','说'],['tell','告诉'],['ask','问'],['answer','回答'],['speak','讲话'],
  ['talk','交谈'],['call','呼叫'],['shout','喊'],['whisper','耳语'],['laugh','笑'],
  ['cry','哭'],['smile','微笑'],['greet','问候'],['thank','感谢'],['apologize','道歉'],
  ['promise','承诺'],['warn','警告'],['explain','解释'],['describe','描述'],['argue','争论'],
]);

// ---- 数字 / 度量 ----
add('number1', 'Quality', ['ONE', 'TWO', 'MUCH'], [
  ['six','六'],['seven','七'],['eight','八'],['nine','九'],['eleven','十一'],
  ['twelve','十二'],['twenty','二十'],['hundred','百'],['thousand','千'],['million','百万'],
  ['first','第一'],['second','第二'],['third','第三'],['half_n','一半'],['quarter','四分之一'],
  ['percent','百分比'],['pair','一对'],['dozen','一打'],
]);

// ---- 时间补充 ----
add('time2', 'TemporalRegion', ['TIME', 'SOMETHING'], [
  ['morning','早晨'],['noon','中午'],['afternoon','下午'],['evening','傍晚'],['midnight','午夜'],
  ['week','周'],['month','月'],['year','年'],['hour','小时'],['minute','分钟'],
  ['second_t','秒'],['today','今天'],['tomorrow','明天'],['yesterday','昨天'],['spring','春天'],
  ['summer','夏天'],['autumn','秋天'],['winter','冬天'],['holiday','假日'],['birthday','生日'],
]);

// ---- 颜色 ----
add('color1', 'Quality', ['SEE', 'SOMETHING'], [
  ['red','红色'],['blue','蓝色'],['green','绿色'],['yellow','黄色'],['black','黑色'],
  ['white','白色'],['brown','棕色'],['gray','灰色'],['pink','粉色'],['purple','紫色'],
]);

// ---- 形状 ----
add('shape1', 'Quality', ['SOMETHING'], [
  ['round','圆的'],['square_a','方的'],['straight','直的'],['curved','弯曲的'],['flat','平的'],
  ['sharp','锋利的'],['thick','厚的'],['thin','薄的'],['wide','宽的'],['narrow','窄的'],
  ['deep','深的'],['shallow','浅的'],['hollow','空的'],['solid','实心的'],
]);

// ---- 性质形容词补充 ----
add('qualAdj3', 'Quality', ['SOMETHING'], [
  ['hot','热'],['cold','冷'],['warm','温暖'],['cool','凉'],['wet','湿'],
  ['dry','干'],['hard','硬'],['soft','软'],['heavy','重'],['light_a','轻'],
  ['strong','强壮'],['weak','虚弱'],['fast','快'],['slow','慢'],['old','老'],
  ['young','年轻'],['new','新'],['clean_a','干净'],['dirty','脏'],['bright','明亮'],
  ['dark','黑暗'],['loud','响亮'],['quiet','安静'],['sweet','甜'],['bitter','苦'],
  ['sour','酸'],['salty','咸'],['fresh','新鲜'],['rotten','腐烂'],['beautiful','美丽'],
  ['ugly','丑陋'],['rich','富裕'],['poor','贫穷'],['busy','忙碌'],['free','自由'],
  ['famous','著名'],['common','常见'],['rare','稀有'],['simple','简单'],['complex','复杂'],
]);

// ---- 知识 / 学习 ----
add('education2', 'Process', ['KNOW', 'SOMETHING'], [
  ['question_n','问题'],['answer_n','答案'],['example','例子'],['exercise','练习'],['homework','作业'],
  ['test','测验'],['grade','分数'],['degree','学位'],['knowledge_n','知识'],['memory','记忆'],
  ['idea','想法'],['opinion','意见'],['reason_n','理由'],['cause','原因'],['effect','结果'],
  ['purpose','目的'],['plan','计划'],['rule','规则'],['law','法律'],['right_n','权利'],
]);

// ---- 健康 / 医疗 ----
add('health3', 'Object', ['BODY', 'SOMETHING'], [
  ['medicine','药'],['pill','药丸'],['doctor2','大夫'],['patient','病人'],['wound','伤口'],
  ['fever','发烧'],['cough','咳嗽'],['pain','疼痛'],['headache','头痛'],['disease','疾病'],
  ['health','健康'],['injury','受伤'],['cure','治愈'],['breathe','呼吸'],['rest','休息'],
]);

// ---- 农业 / 自然过程 ----
add('nature2', 'Process', ['HAPPEN', 'SOMETHING'], [
  ['grow','生长'],['bloom','开花'],['ripe','成熟'],['wither','枯萎'],['flow','流动'],
  ['freeze','结冰'],['melt','融化'],['burn','燃烧'],['shine','照耀'],['blow','吹'],
  ['fall_n','下落'],['float','漂浮'],['sink','下沉'],['spread','扩散'],['dry_v','变干'],
]);

// ---- 商业 / 经济补充 ----
add('commerce2', 'Object', ['SOMETHING'], [
  ['money','钱'],['coin','硬币'],['note_m','纸币'],['price_n','价格'],['debt','债务'],
  ['loan','贷款'],['wage','工资'],['profit_n','利润'],['loss_n','亏损'],['account','账户'],
  ['company','公司'],['industry','行业'],['trade','贸易'],['goods','货物'],['order_n','订单'],
  ['delivery','送货'],['payment','付款'],['receipt','收据'],['discount','折扣'],['refund','退款'],
]);

// ---- 艺术 / 娱乐 ----
add('art1', 'Object', ['SOMETHING'], [
  ['music','音乐'],['song','歌曲'],['dance_n','舞蹈'],['story','故事'],['poem','诗'],
  ['novel','小说'],['play_n','戏剧'],['movie','电影'],['game','游戏'],['toy','玩具'],
  ['drum','鼓'],['piano','钢琴'],['guitar','吉他'],['violin','小提琴'],['flute','笛子'],
  ['brush_n','画笔'],['sculpture','雕塑'],['photograph','照片'],['concert','音乐会'],['festival','节日'],
]);

// ---- 政治 / 组织 ----
add('governance2', 'Object', ['PEOPLE', 'SOMEONE'], [
  ['government','政府'],['president','总统'],['king','国王'],['queen','女王'],['minister','部长'],
  ['mayor','市长'],['citizen','公民'],['vote','投票'],['election','选举'],['party','政党'],
  ['council','议会'],['court','法庭'],['judge','法官'],['crime','犯罪'],['punishment','惩罚'],
  ['peace','和平'],['war','战争'],['army','军队'],['treaty','条约'],['border','边界'],
]);

// ---- 军事 / 冲突 ----
add('conflict1', 'Object', ['SOMETHING'], [
  ['weapon','武器'],['gun','枪'],['sword','剑'],['arrow','箭'],['shield','盾'],
  ['battle','战斗'],['attack','攻击'],['defend','防御'],['victory','胜利'],['defeat','失败'],
]);

// ---- 科技补充 ----
add('technology2', 'Object', ['SOMETHING'], [
  ['computer','电脑'],['phone','电话'],['screen','屏幕'],['keyboard','键盘'],['printer','打印机'],
  ['battery','电池'],['camera','相机'],['radio','收音机'],['television','电视'],['internet','互联网'],
  ['website','网站'],['email','电子邮件'],['password','密码'],['file','文件'],['folder','文件夹'],
  ['program','程序'],['robot','机器人'],['machine','机器'],['tool','工具'],['wheel_n','车轮'],
]);

const out = G;
fs.writeFileSync(D + 'tmp/concept-candidates.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
process.stdout.write('candidates=' + out.length + '\n');
