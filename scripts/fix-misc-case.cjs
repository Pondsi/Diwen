// 杂项修复：大小写遮蔽 / zh-zhTW 键义分歧 / ja 数字死键
// ---------------------------------------------------------------------------
// 1) 大小写遮蔽
//    引擎 matchSurfaces 用 toLowerCase() 建查表键（matchers.key、stemKeys 同此），
//    同一语言里折叠后同形的两个键只有「先出现者」能命中，后者整个概念不可达。
//    实测（改动前）：de 'Arm'/'arm' 两个写法都落到 1059，1080(贫穷) 不可达。
//
//    处置原则：
//      a. 两键同概念（Anak/doma/Мне/Вдома/Hôm）→ 删掉冗余的大写写法，
//         句首大写由查表侧的 toLowerCase 兜住，不会丢命中；
//      b. 两键不同概念（Arm 手臂 vs arm 贫穷）→ 给被遮蔽的那个概念换成真正的
//         替代表层词形。不靠大小写区分概念——折叠查表下大写不是区分手段。
//
// 2) zh-TW 四条词条把「繁体词形」写到「对应简体词形在 zh 里的 id」上，
//    但形近词在两包的指称不同（信箱≠邮箱、奶油≠黄油、庭院≠院子、黏≠粘）。
//    按 roots.json 的 lemma_zh 各归其位。
//
// 3) ja：ASCII 数字被当成表层词形（"5" 还错指到 close=1047），且缺六七八九等
//    真正的数字词形。改为真词形。
//
// 用法: node scripts/fix-misc-case.cjs [--dry]
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');

/** lang → { remove: [键], rename: [[旧键, 新键, 期望 id]], add: [[键, id]] } */
const PLAN = {
  // ---- 德语 16 组（保留先命中者，被遮蔽者换真词形）------------------------
  de: {
    rename: [
      ['arm', 'bedürftig', 1080], // 贫穷（'arm' 被判给 Arm 手臂=1059）
      ['Essen', 'Lebensmittel', 351], // 食物（'essen' 吃 先占用折叠键）
      ['Rennen', 'Wettrennen', 1659], // 赛跑
      ['Wissen', 'Kenntnis', 113], // 知识
      ['Schreiben', 'Verfassen', 2730], // 写作
      ['Lesen', 'Lektüre', 2729], // 阅读
      ['Reich', 'Kaiserreich', 2394], // 帝国
      ['Schulden', 'Verbindlichkeit', 716], // 债务
      ['glaube', 'glauben', 77], // 相信（改用不定式；'Glaube' 信仰保住原形）
      ['treffen', 'begegnen', 570], // 见面（Treffen 会议 先占用折叠键）
      ['morgen', 'am nächsten Tag', 548], // 明天（Morgen 早上 先占用折叠键）
      ['kind_n', 'Sorte', 1108], // 种类（让 Kind_n 孩子 独占折叠键 kind_n）
      ['Stricken', 'Strickarbeit', 2725], // 编织
      ['Graben', 'Schützengraben', 1746], // 战壕
      ['Grillen', 'Barbecue', 2720], // 烧烤聚会
      ['Werden', 'Entstehung', 1982], // 生成
    ],
  },
  // ---- 土耳其语 5 组 ------------------------------------------------------
  tr: {
    rename: [
      ['Yaprak', 'taç yaprak', 2123], // 花瓣
      ['Büyümek', 'yetişmek', 1603], // 生长
      ['Kemer', 'tonoz', 1926], // 拱
      ['hindistan cevizi', 'muskat cevizi', 2176], // 肉豆蔻
      ['Memnuniyet', 'tatmin', 2935], // 满意
    ],
  },
  // ---- 匈牙利语 1 组（korán=早 先命中，古兰经保留原形 Korán）-------------
  hu: {
    rename: [['korán', 'korai', 143]], // 早
  },
  // ---- 越南语：4 组同概念冗余 + 1 组真同形 --------------------------------
  vi: {
    remove: ['Bờ biển', 'Hôm', 'Xe', 'Trời', 'Ông', '#Ông'],
    rename: [['bờ biển', 'bờ', 1768]], // 岸边（Bờ biển 海岸 先占用折叠键）
    add: [['bờ biển', 1767]], // 海岸：用回自然写法（此时折叠键已空出）
  },
  // ---- 纯冗余（大写写法与同概念小写写法重复）-----------------------------
  id: { remove: ['Anak'] }, // 子女：anak 已在
  cs: { remove: ['Doma'] }, // 家：doma 已在
  ru: { remove: ['Мне'] }, // 我：мне 已在
  uk: { remove: ['Вдома'] }, // 家：вдома 已在
  // ---- 意大利语：L / l 是噪声（各自都已有 compagnia / polizia）-----------
  it: { remove: ['L', 'l'] },
  // ---- 日语：ASCII 数字死键 → 真数字词形 ---------------------------------
  ja: {
    remove: ['5', '6', '7', '8', '9', '11', '12'],
    add: [
      ['六', 1566],
      ['七', 1567],
      ['八', 1568],
      ['九', 1569],
      ['十一', 1570],
      ['十二', 1571],
    ],
  },
};

/** zh-TW：按 roots.json 的 lemma_zh 把四条形近词各归其位（先删后加） */
const ZHTW_PLAN = {
  remove: ['信箱', '信箱_n', '奶油', '奶油_n', '庭院', '庭院_n', '黏', '黏_a'],
  add: [
    ['信箱', 945], // mailbox_c 信箱
    ['郵箱', 626], // mailbox 邮箱
    ['奶油', 2184], // cream 奶油
    ['黃油', 1500], // butter 黄油
    ['庭院', 2282], // patio 庭院
    ['院子', 1458], // yard 院子
    ['黏', 2522], // sticky 黏
    ['粘', 1201], // stick 粘
  ],
};

const countsFile = path.join(root, 'data/surface-counts.json');
const counts = JSON.parse(fs.readFileSync(countsFile, 'utf8').replace(/^\uFEFF/, ''));
const countByLang = new Map(counts.map((c) => [c.lang, c]));

function load(lang) {
  const file = path.join(root, 'data/surfaces', lang + '.json');
  const raw = fs.readFileSync(file, 'utf8');
  const hasBOM = raw.charCodeAt(0) === 0xfeff;
  return { file, pack: JSON.parse(raw.replace(/^\uFEFF/, '')), hasBOM };
}

function save(lang, pack, hasBOM) {
  const file = path.join(root, 'data/surfaces', lang + '.json');
  // 与现有 26 语一致：LF + 2 空格缩进 + 末尾换行（无 BOM）
  let text = JSON.stringify(pack, null, 2) + '\n';
  if (hasBOM) text = '\uFEFF' + text;
  if (!DRY) fs.writeFileSync(file, text, 'utf8');
}

/** 保留原键序重建 concepts：删除跳过、改名就地换键、新增追加 */
function rebuild(concepts, { rename = [], remove = [], add = [] } = {}) {
  const removeSet = new Set(remove);
  const renameMap = new Map(rename.map(([from, to, expect]) => [from, { to, expect }]));
  const addMap = new Map(add);
  const out = {};
  const log = [];
  const usedAdd = new Set();
  for (const [k, v] of Object.entries(concepts)) {
    if (removeSet.has(k)) {
      log.push(`  删除 ${JSON.stringify(k)} -> #${v}`);
      continue;
    }
    const rn = renameMap.get(k);
    if (rn) {
      if (rn.expect !== undefined && v !== rn.expect) {
        throw new Error(`改名源 ${JSON.stringify(k)} 期望 id ${rn.expect}，实为 ${v}`);
      }
      if (Object.prototype.hasOwnProperty.call(concepts, rn.to) && !removeSet.has(rn.to)) {
        throw new Error(`改名目标 ${JSON.stringify(rn.to)} 在原表中已被占用`);
      }
      if (Object.prototype.hasOwnProperty.call(out, rn.to)) {
        throw new Error(`改名目标 ${JSON.stringify(rn.to)} 重复写入`);
      }
      out[rn.to] = v;
      log.push(`  改名 ${JSON.stringify(k)} -> ${JSON.stringify(rn.to)} #${v}`);
      continue;
    }
    if (addMap.has(k) && !usedAdd.has(k)) {
      out[k] = addMap.get(k);
      usedAdd.add(k);
      log.push(`  写入 ${JSON.stringify(k)} -> #${addMap.get(k)}`);
      continue;
    }
    out[k] = v;
  }
  for (const [k, v] of addMap) {
    if (usedAdd.has(k)) continue;
    if (Object.prototype.hasOwnProperty.call(out, k)) throw new Error(`新增键 ${JSON.stringify(k)} 已存在`);
    out[k] = v;
    log.push(`  新增 ${JSON.stringify(k)} -> #${v}`);
  }
  return { concepts: out, log };
}

function applyPlan(lang, plan) {
  const { pack, hasBOM } = load(lang);
  const before = Object.keys(pack.concepts).length;
  const { concepts, log } = rebuild(pack.concepts, plan);
  const after = Object.keys(concepts).length;
  pack.concepts = concepts;
  pack.size = after;
  save(lang, pack, hasBOM);
  const c = countByLang.get(lang);
  if (c) c.count = after;
  console.log(`== ${lang}  ${before} -> ${after} 条`);
  log.forEach((l) => console.log(l));
  return { lang, before, after };
}

console.log(DRY ? '--- DRY RUN ---' : '--- APPLY ---');
const summary = [];
for (const [lang, plan] of Object.entries(PLAN)) summary.push(applyPlan(lang, plan));
summary.push(applyPlan('zh-TW', ZHTW_PLAN));

if (!DRY) {
  fs.writeFileSync(countsFile, JSON.stringify(counts, null, 2) + '\n', 'utf8');
  console.log('已更新 data/surface-counts.json');
}
console.log('\n汇总: ' + summary.map((s) => `${s.lang} ${s.before}->${s.after}`).join(', '));
