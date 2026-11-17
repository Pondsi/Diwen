// 杂项数据修复：zh-TW 形近词键义分歧 + ja ASCII 数字死键
// ---------------------------------------------------------------------------
// A. zh-TW 四条词条把「繁体词形」挂到了「对应简体形在 zh 里的 id」上，
//    但形近词在两包里的指称不同（roots.json lemma_zh 为准）：
//      信箱 mailbox_c=945  vs  邮箱 mailbox=626
//      奶油 cream=2184      vs  黄油 butter=1500
//      庭院 patio=2282      vs  院子 yard=1458
//      黏 sticky=2522       vs  粘 stick=1201
//    修法：把这四个词形按 roots.json 的定义归还给正确概念，并补上繁体写法
//    的对应词（郵箱/黃油/院子/粘），使 zh-TW 既不误指也不缺词。
//
// B. ja 表层包把 ASCII 数字当词形（"5" 还错指到 close=1047），而六七八九、
//    十一、十二完全缺失。ASCII 数字在 matchSurfaces 里走 QUANT 分支、永不作
//    词形命中，属死键。改为真数字词形。
//
// 用法: node scripts/fix-zh-ja-misc.cjs [--dry]
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');

const roots = JSON.parse(fs.readFileSync(path.join(root, 'data/roots.json'), 'utf8').replace(/^\uFEFF/, ''));
const byId = new Map(roots.map((r) => [r.id, r]));

/** zh-TW：先删旧挂载，再按 roots.json 定义补齐（含繁体写法） */
const ZHTW = {
  remove: ['信箱', '信箱_n', '奶油', '奶油_n', '庭院', '庭院_n', '黏', '黏_a'],
  add: [
    ['信箱', 945, 'mailbox_c 信箱'],
    ['郵箱', 626, 'mailbox 邮箱'],
    ['奶油', 2184, 'cream 奶油'],
    ['黃油', 1500, 'butter 黄油'],
    ['庭院', 2282, 'patio 庭院'],
    ['院子', 1458, 'yard 院子'],
    ['黏', 2522, 'sticky 黏'],
    ['粘', 1201, 'stick 粘'],
  ],
};

/** ja：删 ASCII 数字死键，补真数字词形 */
const JA = {
  remove: [
    ['5', 1047, 'close 关闭（数字被误指）'],
    ['6', 1566, 'six 六'],
    ['7', 1567, 'seven 七'],
    ['8', 1568, 'eight 八'],
    ['9', 1569, 'nine 九'],
    ['11', 1570, 'eleven 十一'],
    ['12', 1571, 'twelve 十二'],
  ],
  add: [
    ['六', 1566, 'six 六'],
    ['七', 1567, 'seven 七'],
    ['八', 1568, 'eight 八'],
    ['九', 1569, 'nine 九'],
    ['十一', 1570, 'eleven 十一'],
    ['十二', 1571, 'twelve 十二'],
  ],
};

const countsFile = path.join(root, 'data/surface-counts.json');
const counts = JSON.parse(fs.readFileSync(countsFile, 'utf8').replace(/^\uFEFF/, ''));

function load(lang) {
  const file = path.join(root, 'data/surfaces', lang + '.json');
  const raw = fs.readFileSync(file, 'utf8');
  return { file, pack: JSON.parse(raw.replace(/^\uFEFF/, '')), hasBOM: raw.charCodeAt(0) === 0xfeff };
}

function save(lang, pack, hasBOM) {
  const file = path.join(root, 'data/surfaces', lang + '.json');
  let text = JSON.stringify(pack, null, 2) + '\n';
  if (hasBOM) text = '\uFEFF' + text;
  if (!DRY) fs.writeFileSync(file, text, 'utf8');
}

function checkId(id, label) {
  const r = byId.get(id);
  if (!r) throw new Error(`${label}: roots.json 无 id ${id}`);
  return r;
}

function applyLang(lang, { remove, add }) {
  const { pack, hasBOM } = load(lang);
  const before = Object.keys(pack.concepts).length;
  const out = {};
  const log = [];

  // 删除：逐条核对期望 id，防止误删别的概念
  const removeSpec = new Map(remove.map((e) => (Array.isArray(e) ? [e[0], e[1]] : [e, undefined])));
  for (const [k, v] of Object.entries(pack.concepts)) {
    if (removeSpec.has(k)) {
      const expect = removeSpec.get(k);
      if (expect !== undefined && v !== expect) throw new Error(`${lang} 删除 ${k} 期望 id ${expect}，实为 ${v}`);
      log.push(`  删除 ${JSON.stringify(k)} -> #${v}`);
      continue;
    }
    out[k] = v;
  }

  // 新增：目标键必须已空出，id 必须在 roots.json 存在
  for (const [k, id, why] of add) {
    if (Object.prototype.hasOwnProperty.call(out, k)) throw new Error(`${lang} 新增键 ${k} 仍被占用`);
    const r = checkId(id, lang);
    const isHans = /zh-TW/.test(lang) ? null : null;
    out[k] = id;
    log.push(`  新增 ${JSON.stringify(k)} -> #${id} ${r.lemma_en}/${r.lemma_zh}  (${why})`);
  }

  pack.concepts = out;
  pack.size = Object.keys(out).length;
  save(lang, pack, hasBOM);
  const c = counts.find((x) => x.lang === lang);
  if (c) c.count = pack.size;
  console.log(`== ${lang}  ${before} -> ${pack.size}`);
  log.forEach((l) => console.log(l));
  return { lang, before, after: pack.size };
}

console.log(DRY ? '--- DRY RUN ---' : '--- APPLY ---');
const r1 = applyLang('zh-TW', ZHTW);
const r2 = applyLang('ja', JA);
if (!DRY) {
  fs.writeFileSync(countsFile, JSON.stringify(counts, null, 2) + '\n', 'utf8');
  console.log('已更新 data/surface-counts.json');
}
console.log(`\n汇总: zh-TW ${r1.before}->${r1.after}, ja ${r2.before}->${r2.after}`);
