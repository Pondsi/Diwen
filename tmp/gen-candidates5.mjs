// 批量候选生成器 v5（补足至 3000）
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

add('commerce3', 'Object', ['SOMETHING'], [
  ['wholesale','批发'],['retail','零售'],['merchant','商人'],['vendor','小贩'],['dealer','经销商'],
  ['broker','经纪人'],['auction','拍卖'],['bid','出价'],['brand','品牌'],['logo','标志'],
  ['packaging','包装物'],['warranty','保修'],['guarantee','保证'],['subscription','订阅'],['membership','会员'],
  ['loyalty','忠诚度'],['campaign','推广活动'],['marketing','营销'],['promotion','促销'],['sponsor','赞助商'],
]);
add('work1', 'Object', ['SOMETHING'], [
  ['career','职业'],['profession','专业'],['vocation','天职'],['position','职位'],['vacancy','空缺'],
  ['resume','简历'],['interview_v','面试'],['applicant','申请人'],['promotion_n','晋升'],['transfer_w','调动'],
  ['shift','班次'],['overtime','加班'],['leave_n','休假'],['strike','罢工'],['workplace','工作场所'],
  ['task','任务'],['project','项目'],['deadline_n','工期'],['meeting','会议'],['presentation','演示'],
]);
add('leisure1', 'Object', ['SOMETHING'], [
  ['hobby','爱好'],['pastime','消遣'],['entertainment','娱乐'],['recreation','休闲'],['adventure','冒险'],
  ['picnic','野餐'],['barbecue','烧烤聚会'],['camping','露营'],['hiking','徒步'],['fishing','钓鱼'],
  ['gardening','园艺'],['knitting','编织'],['pottery','陶艺'],['photography','摄影'],['painting','绘画'],
  ['reading','阅读'],['writing','写作'],['collecting','收藏'],['travel_n','旅游'],['sightseeing','观光'],
]);
add('sport2', 'Object', ['SOMETHING'], [
  ['football','足球'],['basketball','篮球'],['baseball','棒球'],['tennis','网球'],['golf','高尔夫'],
  ['volleyball','排球'],['hockey','冰球'],['rugby','橄榄球'],['cricket_s','板球'],['boxing','拳击运动'],
  ['athletics','田径'],['cycling','骑行'],['jogging','慢跑'],['yoga','瑜伽'],['aerobics','有氧操'],
]);
add('kitchen2', 'Object', ['SOMETHING'], [
  ['ladle','汤勺'],['whisk','打蛋器'],['grater','擦丝器'],['peeler','削皮刀'],['colander','滤盆'],
  ['cutting_board','砧板'],['rolling_pin','擀面杖'],['apron_n','围裙布'],['oven_mitt','隔热手套'],['timer','计时器'],
]);
add('gardening1', 'Object', ['SOMETHING'], [
  ['rake','耙子'],['hoe','锄头'],['hose','水管'],['sprinkler','洒水器'],['wheelbarrow_g','园艺车'],
  ['planter','花盆'],['trellis','棚架'],['greenhouse','温室'],['mulch','覆盖物'],['seedling','幼苗'],
]);
add('music2', 'Process', ['DO', 'SOMETHING'], [
  ['sing','唱歌'],['hum','哼唱'],['whistle','吹口哨'],['strum','弹拨'],['pluck','拨弦'],
  ['beat_v','打拍'],['tune_v','调音'],['compose','作曲'],['perform','表演'],['rehearse','排练'],
  ['improvise','即兴'],['conduct_v','指挥演奏'],['applaud','鼓掌'],['encore','返场'],['audition','试演'],
]);
add('dance1', 'Process', ['MOVE', 'DO'], [
  ['waltz','华尔兹'],['ballet','芭蕾'],['tango','探戈'],['salsa','萨尔萨'],['foxtrot','狐步'],
  ['tap_dance','踢踏舞'],['breakdance','霹雳舞'],['folk_dance','民族舞'],['step_n','舞步'],['partner_v','伴舞'],
]);
add('game1', 'Object', ['SOMETHING'], [
  ['chess','国际象棋'],['checkers','跳棋'],['poker','扑克'],['domino','多米诺'],['dice','骰子'],
  ['puzzle','拼图'],['riddle','谜语'],['crossword','填字游戏'],['lottery','彩票'],['gamble','赌博'],
  ['arcade','街机厅'],['console_n','游戏机'],['scoreboard','记分牌'],['rule_n','游戏规则'],['opponent','对手方'],
]);
add('craft2', 'Object', ['SOMETHING'], [
  ['clay','黏土'],['pottery_n','陶器'],['ceramic','陶瓷'],['glaze','釉'],['loom','织布机'],
  ['weave','编织'],['knit','针织'],['embroider','刺绣'],['sew','缝纫'],['stitch','缝针'],
  ['quilt','被子'],['tapestry','挂毯'],['basket_n','编织篮'],['wicker','柳条'],['bamboo_n','竹材'],
]);
add('weather1', 'Process', ['HAPPEN', 'SOMETHING'], [
  ['forecast','预报'],['climate','气候'],['season','季节'],['monsoon','季风'],['humidity','湿度'],
  ['breeze','微风'],['gale','大风'],['gust','阵风'],['drizzle','毛毛雨'],['downpour','暴雨'],
  ['blizzard','暴风雪'],['sleet','雨夹雪'],['overcast','阴天'],['sunny','晴朗'],['cloudy','多云'],
]);
add('geology1', 'Object', ['SOMETHING'], [
  ['mineral','矿物'],['crystal','晶体'],['quartz','石英'],['granite','花岗岩'],['marble','大理石'],
  ['limestone','石灰岩'],['sandstone','砂岩'],['clay_n','黏土矿'],['soil','土壤'],['sediment','沉积物'],
  ['fossil','化石'],['lava','熔岩'],['magma','岩浆'],['crater','火山口'],['ridge','山脊'],
]);
add('space3', 'Site', ['PLACE', 'SOMETHING'], [
  ['continent','大陆'],['region','地区'],['province','省份'],['district','区'],['suburb','郊区'],
  ['neighborhood','街区'],['downtown','市中心'],['countryside','乡村'],['frontier','边疆'],['territory','领土'],
]);
add('society1', 'Object', ['SOMETHING'], [
  ['culture','文化'],['tradition','传统'],['custom','习俗'],['heritage','遗产'],['civilization','文明'],
  ['language_n','语言体系'],['dialect','方言'],['accent','口音'],['slang','俚语'],['grammar','语法'],
  ['vocabulary','词汇'],['alphabet','字母表'],['literature','文学'],['folklore','民间传说'],['myth','神话'],
]);
add('age1', 'TemporalRegion', ['TIME', 'SOMETHING'], [
  ['childhood','童年'],['youth','青年'],['adolescence','青春期'],['adulthood','成年'],['middle_age','中年'],
  ['old_age','老年'],['infancy','婴儿期'],['generation','世代'],['ancestor','祖先'],['descendant','后代'],
]);
add('measure2', 'Quality', ['MUCH', 'SOMETHING'], [
  ['length','长度'],['width','宽度'],['height','高度'],['depth','深度'],['thickness','厚度'],
  ['mass','质量'],['density','密度'],['speed','速度'],['acceleration','加速度'],['velocity','速率'],
  ['capacity','容量'],['scale_n','规模'],['proportion','比例'],['rate','比率值'],['level','水平'],
]);
fs.writeFileSync(D + 'tmp/concept-candidates.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
process.stdout.write(JSON.stringify({ candidates: out.length, dupEn, dupZh, fields: new Set(out.map(o => o.field)).size }) + '\n');
