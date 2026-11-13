import fs from 'node:fs';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const base = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const en = new Set(base.map((r) => r.lemma_en));
const zh = new Set(base.map((r) => r.lemma_zh));
const used = new Set(base.map((r) => r.s3a + ':' + r.s3b));
let id = Math.max(...base.map((r) => r.id)) + 1;
const OBJ = 'Object'; const PROC = 'Process'; const QUAL = 'Quality';
const list = [
  ['person','人',OBJ],['hand','手',OBJ],['head','头',OBJ],['heart','心',OBJ],['eye','眼',OBJ],['ear','耳',OBJ],['mouth','嘴',OBJ],['face','脸',OBJ],['foot','脚',OBJ],['leg','腿',OBJ],['bone','骨',OBJ],['blood','血',OBJ],['skin','皮',OBJ],['body','身',OBJ],
  ['water','水',OBJ],['stone','石',OBJ],['wood','木',OBJ],['forest','林',OBJ],['field','田',OBJ],['sea','海',OBJ],['island','岛',OBJ],['cloud','云',OBJ],['rain','雨',OBJ],['snow','雪',OBJ],['wind','风',OBJ],['light','光',QUAL],['electricity','电',OBJ],
  ['fish','鱼',OBJ],['horse','马',OBJ],['cattle','牛',OBJ],['tiger','虎',OBJ],['dragon','龙',OBJ],['bird','鸟',OBJ],['pig','猪',OBJ],['sheep','羊',OBJ],['chicken','鸡',OBJ],
  ['meal','饭',OBJ],['vegetable','菜',OBJ],['tea','茶',OBJ],['wine','酒',OBJ],['medicine','药',OBJ],['fruit','果',OBJ],['rice','米',OBJ],['noodle','面',OBJ],['egg','蛋',OBJ],['milk','奶',OBJ],['oil','油',OBJ],['salt','盐',OBJ],['sugar','糖',OBJ],['meat','肉',OBJ],
  ['boat','船',OBJ],['gun','枪',OBJ],['iron','铁',OBJ],['silver','银',OBJ],['board','板',OBJ],['thread','线',OBJ],['net','网',OBJ],['device','器',OBJ],['machine','机',OBJ],['ball','球',OBJ],['picture','图',OBJ],['character','字',OBJ],['paper','纸',OBJ],['knife','刀',OBJ],
  ['house','房',OBJ],['building','楼',OBJ],['courtyard','院',OBJ],['room','室',OBJ],['street','街',OBJ],['village','乡',OBJ],['town','镇',OBJ],['city','市',OBJ],['country','国',OBJ],['shop','店',OBJ],
  ['people','民',OBJ],['crowd','众',OBJ],['group','群',OBJ],['team','队',OBJ],['soldier','兵',OBJ],['official','官',OBJ],['teacher','师',OBJ],['guest','客',OBJ],['mother','妈',OBJ],['brother','哥',OBJ],['male','男',QUAL],['class','班',OBJ],['job','职',OBJ],['right','权',OBJ],['feeling','情',QUAL],['meaning','意',QUAL],['force','力',QUAL],['number','数',QUAL],['color','色',QUAL],['shape','形',QUAL],['taste','味',QUAL],
  ['walk','走',PROC],['do','做',PROC],['eat','吃',PROC],['think','想',PROC],['see','见',PROC],['open','开',PROC],['take','拿',PROC],['sit','坐',PROC],['put','放',PROC],['send','送',PROC],['speak','讲',PROC],['pull','拉',PROC],['turn','转',PROC],['build','建',PROC],['add','加',PROC],['change','变',PROC],['look','望',PROC],['kill','杀',PROC],['assign','派',PROC],['seek','找',PROC],['set','设',PROC],['invite','请',PROC],['return','回',PROC],['stand','站',PROC],['hit','打',PROC],['laugh','笑',PROC],['live','住',PROC],['sleep','睡',PROC],['run','跑',PROC],['fly','飞',PROC],['swim','游',PROC],['wash','洗',PROC],['cut','切',PROC],['boil','煮',PROC],['burn','烧',PROC],['repair','修',PROC],['ask','问',PROC],['answer','答',PROC],['listen','听',PROC],['watch','看',PROC],['remember','记',PROC],['forget','忘',PROC],['learn','学',PROC],['teach','教',PROC],['borrow','借',PROC],['buy','买',PROC],['sell','卖',PROC],['sing','唱',PROC],['jump','跳',PROC],['ride','骑',PROC],['install','装',PROC],['move','搬',PROC],['push','推',PROC],['lift','抬',PROC],['hug','抱',PROC],['touch','摸',PROC],['smell','闻',PROC],['wait','等',PROC]
];
let added = 0;
for (const [e, z, t] of list) {
  if (en.has(e) || zh.has(z)) continue;
  let pair = null;
  for (let a = 0; a <= 59 && !pair; a += 1) { for (let b = 0; b <= 24; b += 1) { if (!used.has(a + ':' + b)) { pair = [a, b]; break; } } }
  if (!pair) throw new Error('pairs full');
  used.add(pair[0] + ':' + pair[1]); en.add(e); zh.add(z); added += 1;
  base.push({ id: id++, s3a: pair[0], s3b: pair[1], field: 'coreSingle' + String.fromCharCode(97 + Math.floor(added / 40)), lemma_en: e, lemma_zh: z, bfo_type: t, place: [{ role: 'C', type: t }], nsm: [t === PROC ? 'DO' : t === QUAL ? 'SOMETHING' : 'SOMETHING'] });
}
fs.writeFileSync(D + 'data/roots.json', JSON.stringify(base, null, 2) + String.fromCharCode(10), 'utf8');
process.stdout.write('added=' + added + ' total=' + base.length + String.fromCharCode(10));
