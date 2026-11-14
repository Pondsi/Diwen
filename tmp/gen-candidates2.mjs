// 批量候选生成器 v2：按专门领域产出，内置去重（跳过已存在的 en/zh）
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

// ===== 体育 / 竞技 =====
add('sport1', 'Process', ['DO', 'SOMETHING'], [
  ['athlete','运动员'],['coach','教练'],['referee','裁判'],['team','队伍'],['match_n','比赛'],
  ['race','赛跑'],['score_v','得分'],['goal_n','进球'],['champion','冠军'],['medal','奖牌'],
  ['trophy','奖杯'],['stadium','体育场'],['track','跑道'],['field_n','球场'],['net','球网'],
  ['ball','球'],['bat_n','球棒'],['racket','球拍'],['helmet','头盔'],['jersey','球衣'],
  ['swim_v','游泳'],['ski','滑雪'],['skate','滑冰'],['box_v','拳击'],['wrestle','摔跤'],
  ['gymnastics','体操'],['marathon','马拉松'],['tournament','锦标赛'],['league','联赛'],['training','训练'],
]);
// ===== 医学 / 解剖 =====
add('medical1', 'Object', ['BODY', 'SOMETHING'], [
  ['lung','肺'],['liver','肝'],['kidney','肾'],['stomach','胃'],['intestine','肠'],
  ['brain','大脑'],['nerve','神经'],['muscle','肌肉'],['vein','静脉'],['artery','动脉'],
  ['skull','头骨'],['rib','肋骨'],['spine','脊柱'],['joint','关节'],['wrist','手腕'],
  ['ankle','脚踝'],['elbow','手肘'],['thumb','拇指'],['toe','脚趾'],['nail_n','指甲'],
  ['surgery','手术'],['vaccine','疫苗'],['injection','注射'],['bandage','绷带'],['syringe','注射器'],
  ['diagnosis','诊断'],['symptom','症状'],['infection','感染'],['virus','病毒'],['bacteria','细菌'],
  ['allergy','过敏'],['cancer','癌症'],['diabetes','糖尿病'],['therapy','治疗'],['recovery','康复'],
]);
// ===== 法律 =====
add('legal1', 'Object', ['SOMETHING'], [
  ['contract','合同'],['agreement','协议'],['clause','条款'],['witness','证人'],['evidence','证据'],
  ['trial','审判'],['verdict','判决'],['appeal','上诉'],['sentence_n','刑期'],['fine_n','罚款'],
  ['prisoner','囚犯'],['crime_v','罪行'],['theft','偷窃'],['fraud','欺诈'],['murder','谋杀'],
  ['assault','袭击'],['bribe','贿赂'],['corruption','腐败'],['innocence','无罪'],['guilt','有罪'],
  ['rights','权利'],['duty','义务'],['ownership','所有权'],['inheritance','继承'],['custody','监护'],
]);
// ===== 金融 =====
add('finance1', 'Object', ['SOMETHING'], [
  ['bank_n','银行'],['savings','储蓄'],['interest_n','利息'],['investment','投资'],['stock','股票'],
  ['bond_n','债券'],['fund','基金'],['budget','预算'],['revenue','收入'],['expense','支出'],
  ['tax','税'],['tariff','关税'],['inflation','通胀'],['deficit','赤字'],['surplus','盈余'],
  ['currency','货币'],['exchange_n','兑换'],['transfer_n','转账'],['balance','余额'],['audit','审计'],
  ['mortgage','抵押'],['insurance','保险'],['pension','养老金'],['salary','薪水'],['bonus','奖金'],
]);
// ===== 军事 =====
add('military1', 'Object', ['SOMETHING'], [
  ['troop','部队'],['general_n','将军'],['captain','上尉'],['sergeant','中士'],['recruit','新兵'],
  ['battalion','营'],['regiment','团'],['fleet','舰队'],['tank','坦克'],['missile','导弹'],
  ['bomb','炸弹'],['rifle','步枪'],['pistol','手枪'],['cannon','大炮'],['grenade','手榴弹'],
  ['armor','装甲'],['trench','战壕'],['fortress','堡垒'],['siege','围困'],['ambush','伏击'],
  ['retreat','撤退'],['surrender','投降'],['truce','停战'],['ally','盟友'],['enemy','敌人'],
]);
// ===== 航海 / 地理 =====
add('maritime1', 'Site', ['PLACE', 'SOMETHING'], [
  ['anchor','锚'],['sail_n','帆'],['mast','桅杆'],['hull','船体'],['deck','甲板'],
  ['cabin','船舱'],['compass','罗盘'],['harbor','港湾'],['dock','码头'],['voyage','航行'],
  ['tide','潮汐'],['wave','波浪'],['current_n','水流'],['coast','海岸'],['shore','岸边'],
  ['bay','海湾'],['gulf','海湾大'],['strait','海峡'],['peninsula','半岛'],['cape','海角'],
  ['valley','山谷'],['plain_n','平原'],['desert','沙漠'],['forest_n','林地'],['swamp','沼泽'],
  ['cliff','悬崖'],['cave','洞穴'],['hill','小山'],['peak','山峰'],['glacier','冰川'],
]);
// ===== 天文 / 气象 =====
add('astronomy1', 'Object', ['SOMETHING'], [
  ['planet','行星'],['comet','彗星'],['meteor','流星'],['galaxy','星系'],['universe','宇宙'],
  ['orbit','轨道'],['telescope','望远镜'],['satellite','卫星'],['rocket','火箭'],['astronaut','宇航员'],
  ['gravity','重力'],['eclipse','日食'],['constellation','星座'],['atmosphere','大气层'],['horizon','地平线'],
  ['storm','风暴'],['thunder','雷'],['lightning','闪电'],['fog','雾'],['mist','薄雾'],
  ['frost','霜'],['hail','冰雹'],['drought','干旱'],['flood','洪水'],['earthquake','地震'],
  ['volcano','火山'],['typhoon','台风'],['tornado','龙卷风'],['rainbow','彩虹'],['sunset','日落'],
]);
// ===== 化学 / 物理 =====
add('science1', 'Object', ['SOMETHING'], [
  ['atom','原子'],['molecule','分子'],['electron','电子'],['proton','质子'],['neutron','中子'],
  ['element','元素'],['compound','化合物'],['acid','酸'],['alkali','碱'],['solution_n','溶液'],
  ['oxygen','氧'],['hydrogen','氢'],['carbon','碳'],['nitrogen','氮'],['helium','氦'],
  ['sodium','钠'],['calcium','钙'],['zinc','锌'],['lead_n','铅'],['mercury','水银'],
  ['energy','能量'],['force','力'],['pressure','压力'],['friction','摩擦'],['magnet','磁铁'],
  ['electricity','电'],['current_e','电流'],['voltage','电压'],['circuit','电路'],['lens','透镜'],
  ['mirror_n','镜面'],['echo','回声'],['frequency','频率'],['wavelength','波长'],['vacuum','真空'],
]);
// ===== 数学 =====
add('math1', 'Quality', ['MUCH', 'SOMETHING'], [
  ['number','数字'],['digit','位数'],['sum','和'],['difference','差'],['product_n','积'],
  ['quotient','商'],['fraction','分数'],['decimal','小数'],['equation','方程'],['formula','公式'],
  ['variable','变量'],['function_n','函数'],['graph','图表'],['angle','角'],['triangle','三角形'],
  ['circle','圆'],['square_n','正方形'],['rectangle','长方形'],['cube','立方体'],['sphere','球体'],
  ['cylinder','圆柱'],['cone','圆锥'],['line','线'],['point_n','点'],['curve','曲线'],
  ['parallel','平行'],['perpendicular','垂直'],['diameter','直径'],['radius','半径'],['area','面积'],
  ['volume','体积'],['perimeter','周长'],['average','平均'],['ratio','比率'],['probability','概率'],
  ['addition','加法'],['subtraction','减法'],['multiplication','乘法'],['division','除法'],['algebra','代数'],
]);
// ===== 计算 / 信息 =====
add('computing1', 'Object', ['SOMETHING'], [
  ['chip','芯片'],['processor','处理器'],['memory_n','内存'],['disk','磁盘'],['data','数据'],
  ['code','代码'],['algorithm','算法'],['software','软件'],['hardware','硬件'],['network','网络'],
  ['server','服务器'],['database','数据库'],['cloud_n','云端'],['backup','备份'],['update_n','更新'],
  ['download','下载'],['upload','上传'],['install','安装'],['delete','删除'],['search_v','搜索'],
  ['browser','浏览器'],['link','链接'],['click','点击'],['scroll','滚动'],['cursor','光标'],
  ['mouse_n','鼠标'],['monitor_n','显示器'],['cable','电缆'],['plug','插头'],['switch_n','开关'],
]);
// ===== 烹饪 / 饮食 =====
add('cooking1', 'Process', ['DO', 'SOMETHING'], [
  ['recipe','食谱'],['ingredient','配料'],['spice','香料'],['pepper','胡椒'],['garlic','蒜'],
  ['ginger','姜'],['vinegar','醋'],['sauce','酱汁'],['gravy','肉汁'],['dough','面团'],
  ['batter','面糊'],['yeast','酵母'],['oven','烤箱'],['stove','炉子'],['grill','烤架'],
  ['steam','蒸'],['roast','烤'],['stew','炖'],['chop','剁'],['slice_v','切片'],
  ['peel','削皮'],['stir','搅拌'],['knead','揉'],['season_v','调味'],['serve_v','上菜'],
  ['tasteless','无味'],['spicy','辣'],['crispy','脆'],['tender','嫩'],['stale','不新鲜'],
]);
// ===== 工艺 / 建造 =====
add('craft1', 'Process', ['DO', 'SOMETHING'], [
  ['cement','水泥'],['brick','砖'],['tile','瓦'],['beam','横梁'],['pillar','柱子'],
  ['foundation','地基'],['scaffold','脚手架'],['ladder','梯子'],['shovel','铲子'],['pickaxe','镐'],
  ['wheelbarrow','独轮车'],['trowel','抹刀'],['chisel','凿子'],['file_n','锉刀'],['drill','钻'],
  ['weld','焊接'],['glue','胶水'],['sandpaper','砂纸'],['varnish','清漆'],['paint_n','油漆'],
  ['mortar','砂浆'],['arch','拱'],['dome','穹顶'],['balcony','阳台'],['chimney','烟囱'],
  ['fence','篱笆'],['gate','大门'],['path','小路'],['drain','排水管'],['pipe_n','管道'],
]);
// ===== 音乐 / 表演 =====
add('music1', 'Object', ['SOMETHING'], [
  ['melody','旋律'],['rhythm','节奏'],['harmony','和声'],['chord','和弦'],['note_n','音符'],
  ['scale_n','音阶'],['tempo','速度'],['verse','诗节'],['chorus','副歌'],['lyric','歌词'],
  ['orchestra','管弦乐团'],['choir','合唱团'],['conductor','指挥'],['trumpet','小号'],['horn','号角'],
  ['cello','大提琴'],['harp','竖琴'],['organ','风琴'],['banjo','班卓琴'],['saxophone','萨克斯'],
  ['microphone','麦克风'],['speaker','音箱'],['stage','舞台'],['audience','观众'],['applause','掌声'],
]);
// ===== 宗教 / 神话 =====
add('religion1', 'Object', ['SOMETHING'], [
  ['religion','宗教'],['faith','信仰'],['prayer','祈祷'],['ritual','仪式'],['sacrifice','献祭'],
  ['priest','祭司'],['monk','僧侣'],['prophet','先知'],['angel','天使'],['demon','恶魔'],
  ['heaven','天堂'],['hell','地狱'],['paradise','乐园'],['sin','罪'],['forgiveness','宽恕'],
  ['blessing','祝福'],['curse','诅咒'],['miracle','奇迹'],['holy','神圣'],['sacred','神圣的'],
  ['bible','圣经'],['quran','古兰经'],['scripture','经文'],['worship','崇拜'],['pilgrimage','朝圣'],
]);
// ===== 哲学 / 逻辑 =====
add('philosophy1', 'Quality', ['THINK', 'SOMETHING'], [
  ['truth','真理'],['falsehood','虚假'],['reality','现实'],['appearance','表象'],['essence','本质'],
  ['existence_n','存在'],['nothingness','虚无'],['being','存在者'],['becoming','生成'],['change_n','变化'],
  ['identity','同一性'],['difference_n','差异'],['opposite','对立'],['contradiction','矛盾'],['paradox','悖论'],
  ['logic','逻辑'],['premise','前提'],['conclusion','结论'],['inference','推论'],['proof','证明'],
  ['wisdom','智慧'],['virtue','美德'],['justice','正义'],['freedom','自由'],['equality','平等'],
]);
// ===== 性格形容词 =====
add('character1', 'Quality', ['FEEL', 'SOMETHING'], [
  ['kind','善良'],['cruel','残忍'],['honest','诚实'],['dishonest','不诚实'],['brave','勇敢'],
  ['cowardly','怯懦'],['generous','慷慨'],['greedy','贪婪'],['humble','谦逊'],['arrogant','傲慢'],
  ['patient','耐心'],['impatient','急躁'],['polite','礼貌'],['rude','粗鲁'],['gentle','温和'],
  ['fierce','凶猛'],['loyal','忠诚'],['treacherous','奸诈'],['cheerful','开朗'],['gloomy','阴郁'],
  ['serious','严肃'],['playful','顽皮'],['careful','细心'],['careless','粗心'],['clever','聪明'],
  ['foolish','愚蠢'],['wise','睿智'],['stubborn','固执'],['flexible','灵活'],['reliable','可靠'],
]);
// ===== 评价形容词 =====
add('evaluation1', 'Quality', ['GOOD', 'SOMETHING'], [
  ['excellent','优秀'],['terrible','糟糕'],['ordinary','普通'],['remarkable','非凡'],['strange','奇怪'],
  ['normal','正常'],['useful','有用'],['useless','无用'],['important','重要'],['trivial','琐碎'],
  ['necessary','必要'],['optional','可选'],['possible','可能'],['impossible','不可能'],['certain','确定'],
  ['uncertain','不确定'],['likely','可能'],['unlikely','不太可能'],['correct','正确'],['wrong','错误'],
  ['true','真'],['false','假'],['real','真实'],['fake','虚假'],['complete','完整'],
  ['partial','部分'],['enough','足够'],['insufficient','不足'],['similar','相似'],['different','不同'],
]);
// ===== 家庭 / 社会关系 =====
add('social1', 'Object', ['PEOPLE', 'SOMEONE'], [
  ['friend','朋友'],['companion','同伴'],['partner','伙伴'],['colleague','同事'],['classmate','同学'],
  ['roommate','室友'],['stranger_n','生人'],['enemy_n','仇人'],['rival','对手'],['mentor','导师'],
  ['student','学生'],['pupil','学童'],['graduate','毕业生'],['professor','教授'],['principal','校长'],
  ['customer','顾客'],['client','客户'],['supplier','供应商'],['employer','雇主'],['employee','雇员'],
  ['volunteer','志愿者'],['member','成员'],['leader','领袖'],['follower','追随者'],['crowd','人群'],
]);
// ===== 交通 / 出行 =====
add('transport1', 'Process', ['MOVE', 'SOMETHING'], [
  ['traffic','交通'],['route','路线'],['junction','交叉口'],['crossing','人行横道'],['signal','信号灯'],
  ['lane','车道'],['highway','高速公路'],['tunnel','隧道'],['ferry','渡船'],['subway','地铁'],
  ['tram','有轨电车'],['helicopter','直升机'],['balloon_n','热气球'],['sled','雪橇'],['cart','手推车'],
  ['carriage','马车'],['wagon','货车厢'],['cargo','货物'],['passenger','乘客'],['luggage','行李'],
  ['fare','车费'],['schedule_n','时刻表'],['delay','延误'],['departure','出发'],['arrival','到达'],
]);
fs.writeFileSync(D + 'tmp/concept-candidates.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
process.stdout.write(JSON.stringify({ candidates: out.length, dupEn, dupZh, fields: new Set(out.map(o => o.field)).size }) + '\n');
