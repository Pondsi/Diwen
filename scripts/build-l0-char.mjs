// build-l0-char.mjs — 从 Unihan 构建 L0 字级基（55,000 字）
// 中文原生接地：部首 + 笔画 + 拼音 + 造字法线索，不依赖英文
import fs from 'node:fs';
import readline from 'node:readline';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const UNI = CWD + '/tmp/mimo-p1-work/unihan';
const OUT = CWD + '/data/l0-zh-chars.json';

// 214 康熙部首的中文名（中文原生，非英文）
const RADICAL_ZH = {
  1:'一',2:'丨',3:'丶',4:'丿',5:'乙',6:'亅',7:'二',8:'亠',9:'人',10:'儿',
  11:'入',12:'八',13:'冂',14:'冖',15:'冫',16:'几',17:'凵',18:'刀',19:'力',20:'勹',
  21:'匕',22:'匚',23:'匸',24:'十',25:'卜',26:'卩',27:'厂',28:'厶',29:'又',30:'口',
  31:'囗',32:'土',33:'士',34:'夂',35:'夊',36:'夕',37:'大',38:'女',39:'子',40:'宀',
  41:'寸',42:'小',43:'尢',44:'尸',45:'屮',46:'山',47:'巛',48:'工',49:'己',50:'巾',
  51:'干',52:'幺',53:'广',54:'廴',55:'廾',56:'弋',57:'弓',58:'彐',59:'彡',60:'彳',
  61:'心',62:'戈',63:'戶',64:'手',65:'支',66:'攴',67:'文',68:'斗',69:'斤',70:'方',
  71:'无',72:'日',73:'曰',74:'月',75:'木',76:'欠',77:'止',78:'歹',79:'殳',80:'毋',
  81:'比',82:'毛',83:'氏',84:'气',85:'水',86:'火',87:'爪',88:'父',89:'爻',90:'爿',
  91:'片',92:'牙',93:'牛',94:'犬',95:'玄',96:'玉',97:'瓜',98:'瓦',99:'甘',100:'生',
  101:'用',102:'田',103:'疋',104:'疒',105:'癶',106:'白',107:'皮',108:'皿',109:'目',110:'矛',
  111:'矢',112:'石',113:'示',114:'禸',115:'禾',116:'穴',117:'立',118:'竹',119:'米',120:'糸',
  121:'缶',122:'网',123:'羊',124:'羽',125:'老',126:'而',127:'耒',128:'耳',129:'聿',130:'肉',
  131:'臣',132:'自',133:'至',134:'臼',135:'舌',136:'舛',137:'舟',138:'艮',139:'色',140:'艸',
  141:'虍',142:'虫',143:'血',144:'行',145:'衣',146:'襾',147:'見',148:'角',149:'言',150:'谷',
  151:'豆',152:'豕',153:'豸',154:'貝',155:'赤',156:'走',157:'足',158:'身',159:'車',160:'辛',
  161:'辰',162:'辵',163:'邑',164:'酉',165:'釆',166:'里',167:'金',168:'長',169:'門',170:'阜',
  171:'隶',172:'隹',173:'雨',174:'靑',175:'非',176:'面',177:'革',178:'韋',179:'韭',180:'音',
  181:'頁',182:'風',183:'飛',184:'食',185:'首',186:'香',187:'馬',188:'骨',189:'高',190:'髟',
  191:'鬥',192:'鬯',193:'鬲',194:'鬼',195:'魚',196:'鳥',197:'鹵',198:'鹿',199:'麥',200:'麻',
  201:'黃',202:'黍',203:'黑',204:'黹',205:'黽',206:'鼎',207:'鼓',208:'鼠',209:'鼻',210:'齊',
  211:'齒',212:'龍',213:'龜',214:'龠'
};

// 六书（造字法）判定 —— 纯结构启发式，后续用 IDS 精化
function inferLiushu(radical, strokes, totalStrokes, char) {
  // 单笔画独立成字：象形/指事
  if (totalStrokes <= 4) return '象形_or_指事';
  // 部首即字本身：多为象形
  if (radical === char) return '象形';
  // 形声字占 80%+，保守标为待定
  return '待定';
}

async function parseFile(file, onRow) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    onRow(parts[0], parts[1], parts[2]);
  }
}

const chars = new Map(); // cp -> record
const ensure = (cp) => {
  if (!chars.has(cp)) {
    const n = parseInt(cp.replace('U+', ''), 16);
    chars.set(cp, {
      cp,
      char: String.fromCodePoint(n),
      radical: null, radicalZh: null, radicalStrokes: null,
      totalStrokes: null,
      pinyin: null,
      hanyuPinyin: null,
      definitionEn: null,   // 仅作对齐参考，不参与接地
      variants: [],
      liushu: null,
      core: false
    });
  }
  return chars.get(cp);
};

console.log('解析 Unihan_IRGSources (部首/笔画)...');
await parseFile(UNI + '/Unihan_IRGSources.txt', (cp, field, val) => {
  if (field === 'kRSUnicode') {
    const rec = ensure(cp);
    // 格式: "9.2" 或 "9.2'" (简化字)
    const m = val.trim().replace(/'$/, '').match(/^(\d+)\.(\d+)$/);
    if (m) { rec.radical = Number(m[1]); rec.radicalStrokes = Number(m[2]); rec.radicalZh = RADICAL_ZH[rec.radical] || null; }
  } else if (field === 'kTotalStrokes') {
    const rec = ensure(cp);
    rec.totalStrokes = Number(val.split(' ')[0]);
  } else if (field === 'kIICore') {
    const rec = ensure(cp);
    rec.core = true;
  }
});

console.log('解析 Unihan_Readings (拼音/释义)...');
await parseFile(UNI + '/Unihan_Readings.txt', (cp, field, val) => {
  const rec = ensure(cp);
  if (field === 'kMandarin') rec.pinyin = val.trim().split(' ')[0];
  else if (field === 'kHanyuPinyin') {
    // 格式: "12345.010:yī" 取拼音部分
    const m = val.match(/:([a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+)/i);
    if (m) rec.hanyuPinyin = m[1].toLowerCase();
  } else if (field === 'kDefinition') rec.definitionEn = val.trim();
});

console.log('解析 Unihan_Variants (异体/简繁)...');
await parseFile(UNI + '/Unihan_Variants.txt', (cp, field, val) => {
  if (field === 'kSemanticVariant' || field === 'kSpecializedSemanticVariant') {
    const rec = ensure(cp);
    rec.variants.push(val.split(' ')[0].split('<')[0]);
  }
});

// 组装
const all = [...chars.values()];
const withAny = all.filter(r => r.radical !== null || r.pinyin || r.hanyuPinyin);
const withHanyu = all.filter(r => r.hanyuPinyin || r.pinyin);

// 55,000 字目标：优先取有拼音的，再按笔画/编码补齐
const sorted = withAny.sort((a, b) => {
  // 优先级：有汉语大字典拼音 > 有普通拼音 > 核心字 > 有部首
  const rank = (r) => (r.hanyuPinyin ? 0 : r.pinyin ? 1 : r.core ? 2 : r.radical !== null ? 3 : 4);
  const d = rank(a) - rank(b);
  if (d !== 0) return d;
  return (a.cp < b.cp ? -1 : 1);
});

const TARGET = 55000;
const picked = sorted.slice(0, TARGET);

// 补 造字法
for (const r of picked) {
  r.liushu = inferLiushu(r.radicalZh, r.radicalStrokes, r.totalStrokes, r.char);
}

const out = {
  format: 'diwen-l0-zh-chars/1',
  language: 'zh',
  source: 'Unicode Unihan 18.0.0 (UCD)',
  grounding: 'native-zh',
  note: 'L0 字级基：部首/笔画/拼音为中文原生结构；definitionEn 仅作跨语言对齐参考，不参与语义接地',
  stats: {
    unihanTotalCJK: all.length,
    withRadical: all.filter(r => r.radical !== null).length,
    withPinyin: all.filter(r => r.pinyin).length,
    withHanyuPinyin: all.filter(r => r.hanyuPinyin).length,
    withCore: all.filter(r => r.core).length,
    selected: picked.length
  },
  chars: picked
};

fs.writeFileSync(OUT, JSON.stringify(out, null, 1), 'utf8');
console.log('\n=== L0 字级基构建完成 ===');
console.log(JSON.stringify(out.stats, null, 2));
console.log('输出:', OUT, (fs.statSync(OUT).size / 1024 / 1024).toFixed(1) + 'MB');
