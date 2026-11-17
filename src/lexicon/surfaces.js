// Multilingual surface layer.
//
// Concepts are language-neutral (root id). A surface pack maps the words of one
// language onto those concept ids, so the same sentence in zh / en / ja / es
// decodes to the identical concept sequence.
//
// Pack format (data/surfaces/<lang>.json):
//   { format: 'diwen-surface/1', lang: 'zh', script: 'han'|'latin'|'kana'|'hangul'|...,
//     concepts: { '<surface>': <rootId> } }
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildSemiticIndex, resolveSemitic } from './semitic.js';
import { segmentWithBounds, dpMaxCoverage, alignToTokens, segmenterAvailable } from './segment-zh.mjs';
import { dataDir } from '../data-dir.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const SURFACE_DIR = join(dataDir(), 'surfaces');
export const SURFACE_FORMAT = 'diwen-surface/1';
export const PARTICLE_DIR = join(dataDir(), 'particles');
export const PARTICLE_FORMAT = 'diwen-particle/1';

const cache = new Map();

export function surfacePath(lang, dir = SURFACE_DIR) {
  return join(dir, lang + '.json');
}

export function loadSurfacePack(lang, dir = SURFACE_DIR) {
  const key = dir + '|' + lang;
  if (cache.has(key)) return cache.get(key);
  const path = surfacePath(lang, dir);
  if (!existsSync(path)) throw new Error('surface pack not found: ' + path);
  const pack = JSON.parse(readFileSync(path, 'utf8'));
  if (!pack || pack.format !== SURFACE_FORMAT) throw new Error('bad surface pack format: ' + path);
  if (!pack.concepts || typeof pack.concepts !== 'object') throw new Error('surface pack missing concepts: ' + path);
  cache.set(key, pack);
  return pack;
}

export function listLanguages(dir = SURFACE_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

/**
 * 语法词包：限定词/连词/介词/代词/助动词等不承载概念，只承担结构。
 * 命中它们不计概念 id，但计为「已解析字」，因为它们由语法层而非词典层解释。
 */
export function loadParticlePack(lang, dir = PARTICLE_DIR) {
  const p = join(dir, lang + '.json');
  if (!existsSync(p)) return null;
  const pack = JSON.parse(readFileSync(p, 'utf8'));
  if (!pack || pack.format !== PARTICLE_FORMAT || !pack.particles) return null;
  const map = new Map();
  for (const [w, role] of Object.entries(pack.particles)) map.set(w.toLowerCase(), role);
  return { pack, map };
}

export function listParticleLanguages(dir = PARTICLE_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

/** Later packs win; used for private/user packs on top of the base pack. */
export function mergeSurfacePacks(packs) {
  const concepts = {};
  let lang = null;
  let script = null;
  for (const p of packs) {
    if (!p) continue;
    lang = p.lang ?? lang;
    script = p.script ?? script;
    Object.assign(concepts, p.concepts);
  }
  return { format: SURFACE_FORMAT, lang, script, concepts };
}

// 词表里用下划线标注词性/子类（`move_v`、`before_t`、`bank_c`、`check_in`）。
// 这些标签不是语义的一部分，查表时允许用去掉标签的原形去命中。
export const SURFACE_TAGS = new Set([
  'v', 'n', 't', 'q', 'c', 'm', 'o', 'r', 'h', 'a', 'p', 'x', 'w', 'g', 'b', 's', 'l', 'f', 'e',
  'in', 'out', 'up', 'off', 'on', 'no', 'for', 'at', 'same',
]);

/** `move_v` → `move`；不是已知标签则返回 null。 */
export function surfaceBase(surface) {
  const i = surface.lastIndexOf('_');
  if (i < 1) return null;
  const base = surface.slice(0, i);
  const tag = surface.slice(i + 1);
  return SURFACE_TAGS.has(tag) && base ? base : null;
}

// 日语五段动词词尾行：末字 → 同行 a/i/u/e/o 段 + 促音/拨音/い 形
const KANA_ROWS = {
  う: ['わ', 'い', 'う', 'え', 'お', 'っ', 'ん'],
  く: ['か', 'き', 'く', 'け', 'こ', 'い', 'っ'],
  ぐ: ['が', 'ぎ', 'ぐ', 'げ', 'ご', 'い', 'っ'],
  す: ['さ', 'し', 'す', 'せ', 'そ', 'し', 'っ'],
  つ: ['た', 'ち', 'つ', 'て', 'と', 'っ', 'っ'],
  ぬ: ['な', 'に', 'ぬ', 'ね', 'の', 'ん', 'ん'],
  ぶ: ['ば', 'び', 'ぶ', 'べ', 'ぼ', 'ん', 'ん'],
  む: ['ま', 'み', 'む', 'め', 'も', 'ん', 'ん'],
  る: ['ら', 'り', 'る', 'れ', 'ろ', 'っ', 'ん'],
};

/**
 * 无空格文字的屈折词干候选（日语/韩语）。
 * 日语：`飲む` → `飲み`/`飲ま`/`飲ん`/`飲め`…；`食べる` → `食べ`。
 * 韩语：`먹다` → `먹`；`하다` → `하`。
 * 只产出「去掉词尾后仍 ≥1 字」的词干，匹配时再要求词干长度 ≥2，避免单字乱撞。
 */
export function cjkStems(surface, script) {
  const out = new Set();
  if (script === 'kana' || script === 'han') {
    const last = surface[surface.length - 1];
    const head = surface.slice(0, -1);
    if (head) {
      if (KANA_ROWS[last]) {
        for (const k of KANA_ROWS[last]) out.add(head + k);
      }
      // 一段动词/形容词词干：直接去掉词尾假名（食べる→食べ、高い→高）
      if (/[\u3040-\u30ff]/.test(last)) out.add(head);
    }
    // 「〜する」「〜します」这类：留下汉字部分
    const m = surface.match(/^(.+?)(する|します|した|して)$/);
    if (m && m[1]) out.add(m[1]);
  }
  if (script === 'hangul') {
    // 韩语：먹다 → 먹；마시다 → 마시（再去掉 시 得到 마시/마심 等活用）
    const m = surface.match(/^(.+?)(다)$/);
    if (m && m[1]) {
      const base = m[1];
      out.add(base);
      // ㅂ/ㅅ/ㄹ 不规则与 「-시-」敬语插入：마시 → 마심/마셔/마시，가 → 갑/가
      if (base.endsWith('시') && base.length > 1) out.add(base.slice(0, -1));
      if (base.endsWith('하')) out.add(base.slice(0, -1) + '합');
      // 「가다→갑니다」「사다→삽니다」：词干末音节按 받침 规则改写。
      if (base.length === 1) {
        const LAST = { 가: '갑', 사: '삽', 오: '옵', 보: '봅', 주: '줍', 하: '합', 서: '섭', 자: '잡', 사: '삽' };
        const alt = LAST[base];
        if (alt) out.add(alt);
        out.add(base + 'ㄹ');
      }
    }
  }
  return [...out].filter((s) => s && s !== surface && s.length >= 1);
}

// 词内撇号/连字符（`o'clock`、`don't`、`e-mail`）也算同一个词，否则会被切成两半。
function isInnerJoiner(text, i) {
  const ch = text[i];
  if (ch !== "'" && ch !== '\u2019' && ch !== '-' && ch !== '\u00b7') return false;
  return isWordChar(text[i - 1] || '') && isWordChar(text[i + 1] || '');
}

// 组合标记（天城文元音符 ि/ा、阿拉伯文变音符 ً）属于 \p{M}，不是 \p{L}；
// 不把它们算作词字符，天城文/阿拉伯文的词会在第一个元音符处被切成碎片。
function isWordChar(ch) {
  return /[\p{L}\p{N}\p{M}]/u.test(ch);
}

function longestMatch(text, i, matchers) {
  for (const m of matchers) if (text.startsWith(m.surface, i)) return m;
  return null;
}

// 屈折后缀表：只做「去掉常见词尾后能命中已有词形」这一种归并，
// 不做词干推导（不做 y↔ies 之外的改写），避免把不同概念合并。
export const MORPH_SUFFIXES = ['s', 'es', 'ed', 'ing', 'er', 'est', 'ly', 'n', 'e', 'en', 'ies', 'ied'];

// 拉丁语系屈折后缀（西班牙语/法语/意大利语/葡萄牙语/德语/荷兰语/北欧语…）。
// 做法是「剥掉屈折词尾再补回不定式词尾」，因为表层包里的动词大多是词典形（beber/manger/trinken）。
export const LATIN_INFLECT_SUFFIXES = [
  'o', 'as', 'a', 'amos', 'ais', 'áis', 'an', 'amos', 'é', 'aste', 'ó', 'aron', 'aba', 'ábamos', 'ando', 'ado',
  'ido', 'iendo', 'ía', 'ían', 'ió', 'ieron', 'iera', 'iré', 'aré', 'eré', 'aré', 'ais', 'ez', 'ons', 'ent',
  'ons', 'ez', 'ent', 'e', 'es', 'en', 'emos', 'éis', 'iamo', 'ate', 'ete', 'ono', 'uto', 'ito',
  'e', 'st', 't', 'te', 'et', 'est', 'en', 'em', 'er', 'ar', 'ir', 're', 'r', 'n', 's',
];

// 常见不定式词尾：剥掉屈折后若能补上其中一个就命中词典形。
export const INFINITIVE_TAILS = ['', 'r', 'ar', 'er', 'ir', 're', 'en', 'e', 'n'];

// 屈折语/黏着语的名词格词尾：捷克语/波兰语/俄语/乌克兰语/土耳其语/匈牙利语等
// 表层包里存的是词典形（voda / kniha / škola / вода / книга），句中却是变格形
// （vodu / knihy / školy / воду / книгу）。这里只做「剥词尾」，剩余部分必须 ≥4 字符，
// 且只在整词与词干都无命中时才启用，避免把不同概念合并。
export const CASE_SUFFIXES = [
  // 西斯拉夫（cs/pl）
  'ami', 'emi', 'ách', 'ích', 'ech', 'och', 'ům', 'em', 'ou', 'ě', 'ů', 'ové', 'ovi', 'ům',
  'ach', 'ami', 'ów', 'om', 'ie', 'ią', 'ię', 'em', 'ych', 'ich', 'ego', 'emu', 'ej', 'y', 'i', 'u', 'a', 'e', 'o', 'ę', 'ą',
  // 东斯拉夫（ru/uk）
  'ами', 'ями', 'ах', 'ях', 'ов', 'ев', 'ей', 'ой', 'ый', 'ий', 'ая', 'ое', 'ые', 'ого', 'ому', 'ыми', 'ими',
  'у', 'ю', 'ы', 'и', 'а', 'я', 'е', 'о', 'ь',
  // 土耳其语（元音和谐 + 格）
  'lardan', 'lerden', 'ların', 'lerin', 'ları', 'leri', 'lara', 'lere', 'lar', 'ler',
  'ndan', 'nden', 'nın', 'nin', 'nun', 'nün', 'dan', 'den', 'tan', 'ten',
  'ını', 'ini', 'unu', 'ünü', 'ına', 'ine', 'una', 'üne', 'ında', 'inde', 'unda', 'ünde',
  'ı', 'i', 'u', 'ü', 'a', 'e', 'da', 'de', 'ta', 'te', 'ya', 'ye', 'yı', 'yi', 'yu', 'yü',
  // 匈牙利语（格词尾 + 复数）
  'ban', 'ben', 'nak', 'nek', 'val', 'vel', 'ból', 'ből', 'ról', 'ről', 'tól', 'től',
  'hoz', 'hez', 'höz', 'nál', 'nél', 'ban', 'ba', 'be', 'ra', 're', 'on', 'en', 'ön',
  'ok', 'ök', 'ak', 'ek', 'at', 'et', 'ot', 'öt', 't', 'k', 'i',
];

// 剥掉格词尾后常需补回词典形元音（knihy→knih→kniha、książki→książk→książka）。
const CASE_TAILS = ['a', 'e', 'i', 'o', 'u', 'y', 'ь', 'я', 'а', 'о'];

// 天城文（印地语等）屈折词尾：动词体貌/时态词尾（पीता/पीती/पीते/पिया/पीकर）、
// 不定式词尾（पीना/खाना/खरीदना），以及名词复数/斜格词尾（किताबें/बच्चों/घरों）。
// 做法与斯拉夫语一致：先剥词尾，再补回不定式词尾 -ना / -ाना，剩余部分必须 ≥2 字。
const DEVANAGARI_VERB_TAILS = [
  'ता', 'ती', 'ते', 'तीं', 'ता', 'ते', 'कर', 'के', 'की',
  'या', 'यी', 'ये', 'या', 'ई', 'ए', 'आ',
  'गा', 'गी', 'गे', 'ता', 'दा', 'दी', 'दे', 'लिया', 'लिए', 'लीं',
  'रहा', 'रही', 'रहे', 'चुका', 'चुकी', 'चुके',
];
// 名词/形容词的格与数词尾：किताब→किताबें、बच्चा→बच्चे、घर→घरों、पानी→पानी
const DEVANAGARI_NOUN_TAILS = ['ियों', 'ियां', 'ियाँ', 'ें', 'ों', 'ूं', 'ाँ', 'एं', 'ी', 'े', 'ा', 'ो', 'ू', 'ि', 'ु'];
// 剥掉词尾后补回的词典形词尾（名词 मूल形 / 动词不定式）
const DEVANAGARI_RESTORE = ['', 'ा', 'ी', 'ना', 'ाना', 'ना', 'ें', 'ों'];

/** 天城文词形 → 候选词典形（पीता→पीना、किताबें→किताब、खरीदी→खरीदना） */
export function devanagariStems(lower) {
  const out = new Set();
  const push = (w) => { if (w && w !== lower && w.length >= 2) out.add(w); };
  for (const s of DEVANAGARI_VERB_TAILS) {
    if (!lower.endsWith(s)) continue;
    const base = lower.slice(0, -s.length);
    if (base.length < 2) continue;
    push(base + 'ना');
    push(base + 'ाना');
    push(base);
  }
  for (const s of DEVANAGARI_NOUN_TAILS) {
    if (!lower.endsWith(s)) continue;
    const base = lower.slice(0, -s.length);
    if (base.length < 2) continue;
    for (const r of DEVANAGARI_RESTORE) push(base + r);
  }
  return [...out];
}

// 土耳其语：黏着语，一个动词能派生几十个词形（konuş-mak → konuş-uyor-lar）。
// 做法是「剥词尾 + 必要时去掉缓冲元音」，剥完的候选再去词干索引里查唯一归属。
// 名词格词尾（banka-nın / ev-de / okul-un）同属一张表。
const TURKISH_SUFFIXES = [
  // 动词：进行时 -yor、过去 -dı、将来 -acak、宽时 -ır、必要 -malı、能力 -abil、被动 -il/-ın
  'yorlar', 'yorum', 'yorsun', 'yoruz', 'yorlar', 'yor',
  'dılar', 'diler', 'dular', 'düler', 'dım', 'dim', 'dum', 'düm', 'dın', 'din', 'dun', 'dün',
  'dı', 'di', 'du', 'dü', 'tı', 'ti', 'tu', 'tü',
  'acaklar', 'ecekler', 'acağım', 'eceğim', 'acak', 'ecek',
  'malı', 'meli', 'malıyım', 'meliyim',
  'abilir', 'ebilir', 'abiliyor', 'ebiliyor',
  'ırlar', 'irler', 'urlar', 'ürler', 'arlar', 'erler', 'ır', 'ir', 'ur', 'ür', 'ar', 'er',
  'mış', 'miş', 'muş', 'müş',
  'mak', 'mek', 'maktadır', 'mektedir',
  // 名词/形容词：格、领属、复数
  'larında', 'lerinde', 'larından', 'lerinden', 'larına', 'lerine', 'larını', 'lerini',
  'ının', 'inin', 'unun', 'ünün', 'nın', 'nin', 'nun', 'nün',
  'ında', 'inde', 'unda', 'ünde', 'ndan', 'nden', 'tan', 'ten', 'dan', 'den',
  'ına', 'ine', 'una', 'üne', 'ını', 'ini', 'unu', 'ünü',
  'lar', 'ler', 'ları', 'leri', 'ların', 'lerin', 'lara', 'lere',
  'da', 'de', 'ta', 'te', 'ya', 'ye', 'yı', 'yi', 'yu', 'yü',
  'ım', 'im', 'um', 'üm', 'ın', 'in', 'un', 'ün',
  'ı', 'i', 'u', 'ü', 'a', 'e',
];
// 剥完后可能剩下的缓冲元音/软音符（konuşuyor → konuşu → konuş）
const TURKISH_DROP = ['', 'ı', 'i', 'u', 'ü', 'y', 'n', 's'];

/** 土耳其语词形 → 候选词干（konuşuyorlar→konuş、bankanın→banka、evde→ev） */
export function turkishStems(lower) {
  const out = new Set();
  const push = (w) => { if (w && w !== lower && w.length >= 2) out.add(w); };
  for (const s of TURKISH_SUFFIXES) {
    if (!lower.endsWith(s) || lower.length <= s.length + 1) continue;
    const base = lower.slice(0, -s.length);
    push(base);
    for (const d of TURKISH_DROP) push(base + d);
    // 二层：konuş-uyor-lar → konuşuyor → konuşu → konuş
    for (const s2 of TURKISH_SUFFIXES) {
      if (!base.endsWith(s2) || base.length <= s2.length + 1) continue;
      const b2 = base.slice(0, -s2.length);
      for (const d of TURKISH_DROP) push(b2 + d);
    }
  }
  // 词典形自己（konuşmak）也给出词干，建索引时用
  if (lower.endsWith('mak') || lower.endsWith('mek')) push(lower.slice(0, -3));
  return [...out];
}

/** 变格词 → 候选词典形（剥掉格词尾，剩余 ≥4 字符；长的再补元音尾） */
export function caseStems(lower) {
  const out = [];
  for (const s of CASE_SUFFIXES) {
    if (!lower.endsWith(s)) continue;
    const base = lower.slice(0, -s.length);
    if (base.length < 3 || base === lower) continue;
    out.push(base);
    // 补回词典形元音：西里尔/西斯拉夫语的格词尾常吞掉词干末元音
    // （воду→вод→вода、книги→книг→книга、ручку→ручк→ручка）。
    // 拉丁轴短词（bus/pan）只补 3 个高频尾，避免过度扩张。
    if (base.length >= 4) for (const t of CASE_TAILS) out.push(base + t);
    else for (const t of ['a', 'e', 'o', 'у', 'а', 'я']) out.push(base + t);
  }
  return out;
}

// 斯拉夫语系动词变位词尾（现在时/过去时），剥掉后接不定式词尾还原词典形。
const SLAVIC_VERB_SUFFIXES = [
  'ujemy', 'ujecie', 'ują', 'uję', 'ujesz', 'uje', 'ował', 'owała', 'owało', 'owali',
  'amy', 'acie', 'ają', 'asz', 'acie', 'iłem', 'iłam', 'ił', 'iła', 'ili', 'iło',
  'íme', 'íte', 'ějí', 'eš', 'eme', 'ete', 'ou', 'ím', 'íš', 'í', 'íme',
  'аем', 'ает', 'ают', 'аю', 'аешь', 'ал', 'ала', 'али', 'ила', 'или', 'ил',
  'у', 'ю', 'ешь', 'ет', 'ем', 'ете', 'ут', 'ют', 'ишь', 'ит', 'им', 'ите', 'ат', 'ят',
];
// 斯拉夫语系不定式词尾。
const SLAVIC_INF_TAILS = ['', 'ć', 'c', 'ть', 'ти', 'ать', 'ять', 'ить', 'еть', 'овать', 'ować', 'eć', 'ět'];

/** 变位动词 → 候选不定式（pracuje→pracować、kupił→kupić、работает→работать） */
export function slavicVerbStems(lower) {
  const out = [];
  for (const s of SLAVIC_VERB_SUFFIXES) {
    if (!lower.endsWith(s)) continue;
    const base = lower.slice(0, -s.length);
    if (base.length < 3 || base === lower) continue;
    for (const t of SLAVIC_INF_TAILS) out.push(base + t);
    // pracuje → pracuj → prac（去掉 j 再接 -ować）
    if (base.endsWith('j') && base.length >= 4) {
      const b2 = base.slice(0, -1);
      for (const t of SLAVIC_INF_TAILS) out.push(b2 + t);
    }
  }
  return out;
}

/** 拉丁语系的屈折候选：`bebo`→`beb`+`er`=`beber`、`mange`→`mang`+`er`=`manger`、`trinke`→`trink`+`en`=`trinken`。 */
export function latinInflectStems(lower) {
  const out = new Set();
  const bases = new Set([lower]);
  for (const s of LATIN_INFLECT_SUFFIXES) {
    if (lower.length > s.length + 2 && lower.endsWith(s)) bases.add(lower.slice(0, -s.length));
  }
  for (const b of bases) {
    if (b.length < 3) continue;
    for (const t of INFINITIVE_TAILS) {
      const c = b + t;
      if (c !== lower && c.length >= 4) out.add(c);
    }
  }
  return [...out];
}

// 不规则屈折：只收高频且不会与别的概念冲突的形式，作为「候选词干」参与归并。
export const MORPH_IRREGULAR = {
  bought: 'buy', brought: 'bring', caught: 'catch', taught: 'teach',
  forgot: 'forget', forgot_pp: 'forget', forgotten: 'forget',
  went: 'go', gone: 'go', came: 'come', took: 'take', taken: 'take',
  made: 'make', said: 'say', saw: 'see', seen: 'see', knew: 'know', known: 'know',
  gave: 'give', given: 'give', found: 'find', thought: 'think', told: 'tell',
  sold: 'sell', sent: 'send', spent: 'spend', built: 'build', held: 'hold',
  kept: 'keep', left: 'leave', met: 'meet', paid: 'pay', ran: 'run', sat: 'sit',
  stood: 'stand', understood: 'understand', wrote: 'write', written: 'write',
  ate: 'eat', eaten: 'eat', drank: 'drink', drunk: 'drink', slept: 'sleep',
  spoke: 'speak', spoken: 'speak', broke: 'break', broken: 'break',
  chose: 'choose', chosen: 'choose', drove: 'drive', driven: 'drive',
  children: 'child', men: 'man', women: 'woman', people_p: 'people',
  feet: 'foot', teeth: 'tooth', mice: 'mouse', lives_n: 'life',
};

/** 拉丁/西里尔词形 → 候选词干（含原形，按由长到短排序） */
export function morphStems(lower) {
  const out = new Set([lower]);
  if (MORPH_IRREGULAR[lower]) out.add(MORPH_IRREGULAR[lower]);
  for (const s of MORPH_SUFFIXES) {
    // 边界取 +2：`eats`→`eat`、`runs`→`run`、`days`→`day` 这类 4 字母复数/三单也要能归并；
    // 只有「去尾后仍 ≥3 字母」时才产出候选，避免 bus→bu 之类的短词误伤。
    if (lower.length > s.length + 2 && lower.slice(0, -s.length).length >= 3 && lower.endsWith(s)) {
      out.add(lower.slice(0, -s.length));
    }
  }
  if (lower.endsWith('ing') && lower.length > 4) out.add(lower.slice(0, -3));
  if (lower.endsWith('ies') && lower.length > 5) out.add(lower.slice(0, -3) + 'y');
  if (lower.endsWith('ied') && lower.length > 5) out.add(lower.slice(0, -3) + 'y');
  if (lower.endsWith('ing') && lower.length > 5) out.add(lower.slice(0, -3) + 'e');
  if (lower.endsWith('ed') && lower.length > 4) out.add(lower.slice(0, -2) + 'e');
  for (const c of latinInflectStems(lower)) out.add(c);
  for (const c of caseStems(lower)) out.add(c);
  for (const c of slavicVerbStems(lower)) out.add(c);
  for (const c of devanagariStems(lower)) out.add(c);
  for (const c of turkishStems(lower)) out.add(c);
  return [...out].sort((a, b) => b.length - a.length);
}

/**
 * 前置附加成分（clitic）：阿拉伯语的定冠词 ال、连词 و、介词 ب/ل/ك/ف 都粘在词上，
 * 波斯语的动词前缀 می/نمی 同理。剥掉后如果能命中已知词形，就算这个词被解析了——
 * 附加成分本身不承载概念。只剥一层，不做递归推导，避免乱撞。
 */
export const CLITIC_PREFIXES = {
  ar: ['وال', 'بال', 'كال', 'فال', 'ال', 'لل', 'و', 'ف', 'ب', 'ل', 'ك'],
  fa: ['نمی', 'می'],
};

/**
 * 反向词干索引：对词库里每个已知词形求一遍屈折候选，登记 stem → 概念 id。
 * 一个词干能指向多个概念的一律丢弃（宁漏不错），只保留一对一。
 * 这样未登录词形（воды/городами/читающему）能通过它派生出的词干命中概念，
 * 而不要求「未登录词的词干」恰好等于某个已登录表层写法。
 */
function buildStemIndex(pack, entries) {
  const cached = STEM_INDEX_CACHE.get(pack);
  if (cached) return cached;
  const stemToIds = new Map();
  // 词干可能同时由多个概念的词形派生（give 来自 gives/given/giver），
  // 此时优先选「词库里本来就有这个词干写法」的概念（give 自身），而不是直接丢弃。
  const exactOwner = new Map();
  for (const [surface, id] of entries) {
    const low = surface.toLowerCase();
    if (!exactOwner.has(low)) exactOwner.set(low, new Set());
    exactOwner.get(low).add(id);
  }
  for (const [surface, id] of entries) {
    const low = surface.toLowerCase();
    for (const st of morphStems(low)) {
      if (st.length < 2) continue;
      if (!stemToIds.has(st)) stemToIds.set(st, new Set());
      stemToIds.get(st).add(id);
    }
    // 带语义标签的词条（banka_c / купить_v / 後_t）本身在正文里不出现，
    // 必须把去标签后的基础形一并登记，否则 bankanın 这类变格形永远归并不了。
    // 只登记基础形本身（不再展开它的屈折候选），否则会把拉丁词干撞成多义而丢掉唯一归属。
    const base = surfaceBase(low);
    if (base && base.length >= 2) {
      if (!stemToIds.has(base)) stemToIds.set(base, new Set());
      stemToIds.get(base).add(id);
    }
    // 同一词形的折叠写法（laufen → laufen；läuft 的查询侧会折叠成 lauft，这里补登记反向形态）
    const fold = foldDiacritics(low);
    if (fold !== low && fold.length >= 2) {
      if (!stemToIds.has(fold)) stemToIds.set(fold, new Set());
      stemToIds.get(fold).add(id);
      for (const st of morphStems(fold)) {
        if (st.length < 2) continue;
        if (!stemToIds.has(st)) stemToIds.set(st, new Set());
        stemToIds.get(st).add(id);
      }
    }
  }
  const index = new Map();
  for (const [st, ids] of stemToIds) {
    if (ids.size === 1) { index.set(st, [...ids][0]); continue; }
    const owners = exactOwner.get(st);
    if (owners && owners.size === 1) index.set(st, [...owners][0]);
  }
  // 前缀索引：屈折语言里同一个词干的派生形变体极多（працювати/працює/працюють），
  // 逐条剥后缀不可能列全。这里把已知词形的所有前缀登记到概念上，未登录词取「最长且唯一归属」
  // 的前缀——短前缀会撞多个概念，撞了就丢，所以不会乱认。
  // 阈值按文字定：拉丁词短、前缀容易误合（tr içeri/isim），门槛抬到 6；西里尔/阿拉伯/天城文词长，4 就够稳。
  const prefixIndex = new Map();
  const minPrefix = PREFIX_MIN[pack.script] ?? 0;
  if (minPrefix > 0) {
    const prefixToIds = new Map();
    for (const [surface, id] of entries) {
      const low = surface.toLowerCase();
      for (let n = minPrefix; n <= low.length; n += 1) {
        const key = low.slice(0, n);
        let set = prefixToIds.get(key);
        if (!set) { set = new Set(); prefixToIds.set(key, set); }
        set.add(id);
      }
    }
    for (const [k, ids] of prefixToIds) if (ids.size === 1) prefixIndex.set(k, [...ids][0]);
  }
  STEM_INDEX_CACHE.set(pack, { stems: index, prefixes: prefixIndex, minPrefix });
  return STEM_INDEX_CACHE.get(pack);
}

/** 各文字的「前缀归属」最小长度；不在表里 = 不做前缀归并 */
const PREFIX_MIN = { cyrillic: 4, arabic: 4, devanagari: 4, latin: 6 };

/** 每个表层包只建一次词干索引（性能；包对象被复用） */
const STEM_INDEX_CACHE = new WeakMap();

/** 未登录词形 → 命中唯一概念 {id, stem}；先试最保守的剥形，再试最长唯一前缀 */
function resolveStem(lower, stemIndex) {
  for (const cand of stemCandidates(lower)) {
    const id = stemIndex.stems.get(cand);
    if (id !== undefined) return { id, stem: cand };
  }
  for (let n = lower.length; n >= (stemIndex.minPrefix || 0); n -= 1) {
    const id = stemIndex.prefixes.get(lower.slice(0, n));
    if (id !== undefined) return { id, stem: lower.slice(0, n), viaPrefix: true };
  }
  return null;
}

/**
 * 未登录词的归并候选，**按「剥掉的字符数」由少到多**给出：
 * 先试最保守的剥形（gives→give 只剥 1 个 s），再试需要补元音/换尾的（studies→study）。
 * 不能直接用 morphStems：它是「任意词形 + 任意后缀」的笛卡尔组合，会把 gives 推出 giver、
 * waits 推出 waiter，语义就跑偏了。这里只允许「从本词剥掉东西」，不允许无根据地加东西。
 */
function stemCandidates(lower) {
  const out = [];
  const seen = new Set([lower]);
  const push = (s) => {
    if (!s || s.length < 2 || seen.has(s)) return;
    seen.add(s);
    out.push(s);
  };
  if (MORPH_IRREGULAR[lower]) push(MORPH_IRREGULAR[lower]);
  // 1) 直接剥尾（按剥掉长度升序）
  const tails = ['s', 'd', 'e', 'es', 'ed', 'er', 'ly', 'est', 'ing', 't', 'st', 'en', 'te', 'et', 'ten'];
  for (const t of tails) {
    if (lower.length <= t.length + 1 || !lower.endsWith(t)) continue;
    push(lower.slice(0, -t.length));
    // 德语/荷兰语第三人称与过去时会把词干元音变音并加 t（läuft←laufen、fährt←fahren）。
    const cut = lower.slice(0, -t.length);
    const refold = foldDiacritics(cut);
    if (refold !== cut) push(refold);
  }
  // 1b) 日耳曼语动词变位：schreibt←schreiben、arbeitet←arbeiten、kocht←kochen。
  // 剥掉 -t/-st/-et/-te/-ten 后补回不定式词尾 -en（德语/荷兰语），不补就只停在有歧义的词干上。
  for (const t of ['t', 'st', 'et', 'te', 'ten', 'e', 'en']) {
    if (lower.length <= t.length + 2 || !lower.endsWith(t)) continue;
    const cut = lower.slice(0, -t.length);
    push(cut + 'en');
    const refold = foldDiacritics(cut);
    if (refold !== cut) push(refold + 'en');
  }
  // 2) 去尾 + 还原词尾（studies→study、making→make、running→run）
  if (lower.endsWith('ies') || lower.endsWith('ied')) push(lower.slice(0, -3) + 'y');
  if (lower.endsWith('ing') && lower.length > 4) {
    const base = lower.slice(0, -3);
    push(base + 'e');
    if (/([bdfglmnprt])\1$/.test(base)) push(base.slice(0, -1));
  }
  if (lower.endsWith('ed') && lower.length > 3) {
    const base = lower.slice(0, -2);
    push(base + 'e');
    if (/([bdfglmnprt])\1$/.test(base)) push(base.slice(0, -1));
  }
  if (lower.endsWith('er') || lower.endsWith('est')) {
    const base = lower.replace(/(er|est)$/, '');
    push(base + 'e');
    if (/([bdfglmnprt])\1$/.test(base)) push(base.slice(0, -1));
  }
  // 3) 变音符归并：德语 umlaut（läuft→lauft）、北欧/罗曼语重音（mange→mangé）都只是正字法差别。
  const folded = foldDiacritics(lower);
  if (folded !== lower) {
    push(folded);
    for (const t of tails) {
      if (folded.length <= t.length + 1 || !folded.endsWith(t)) continue;
      push(folded.slice(0, -t.length));
    }
  }
  // 4) 最后才试格变化/斯拉夫动词词干/罗曼语变位（会补元音尾，发散度最高）
  for (const c of caseStems(lower)) push(c);
  for (const c of slavicVerbStems(lower)) push(c);
  for (const c of latinInflectStems(lower)) push(c);
  for (const c of devanagariStems(lower)) push(c);
  for (const c of turkishStems(lower)) push(c);
  if (folded !== lower) {
    for (const c of latinInflectStems(folded)) push(c);
    for (const c of caseStems(folded)) push(c);
    for (const c of devanagariStems(folded)) push(c);
    for (const c of turkishStems(folded)) push(c);
  }
  return out;
}

/** 变音符号折叠：ä/ö/ü/ß、西班牙语重音、法语重音都统一回基本拉丁字母。
 *  只用于「候选词干」，命中仍要求词干在词库里唯一归属，不会把两个概念混为一谈。 */
function foldDiacritics(word) {
  return word
    .replace(/ß/g, 'ss')
    .replace(/[äàáâãåāă]/g, 'a')
    .replace(/[öòóôõøōő]/g, 'o')
    .replace(/[üùúûūű]/g, 'u')
    .replace(/[ëèéêẽēě]/g, 'e')
    .replace(/[ïìíîĩī]/g, 'i')
    .replace(/[çćč]/g, 'c')
    .replace(/[ñń]/g, 'n')
    .replace(/[šśş]/g, 's')
    .replace(/[žźż]/g, 'z')
    .replace(/[ýÿ]/g, 'y')
    .replace(/[ğ]/g, 'g')
    .replace(/[řŕ]/g, 'r')
    .replace(/[ť]/g, 't')
    .replace(/[ď]/g, 'd')
    .replace(/[ů]/g, 'u');
}

/** 词形 → 去掉附加成分后的候选（原词不在内，调用方先试原词）。
 *  剥附加成分后能直接命中已知词形就返回 {prefix, stem, id}，否则 null。 */
export function cliticHit(lower, lang, stemKeys) {
  for (const p of CLITIC_PREFIXES[lang] ?? []) {
    if (lower.length <= p.length + 1 || !lower.startsWith(p)) continue;
    const stem = lower.slice(p.length);
    if (stemKeys.has(stem)) return { prefix: p, stem, id: stemKeys.get(stem) };
  }
  return null;
}

/**
 * Map text in one language onto concept ids.
 * Latin scripts use whole-token matching; CJK/kana use greedy longest match.
 * With `morph` (default true for latin), an unmatched token may still match
 * through its inflectional stem; the span records `viaStem: true`.
 */
// 省音前缀：法语/意大利语的冠词、介词与名词黏合（l'eau、d'un、all'università 除外，后者不靠撒号）。
// 只有这个自名单里的两三字母前缀才允许拆，避免把 don't / o'clock 拆坏。
const ELISION_HEADS = new Set(['l', 'd', 'j', 'm', 't', 's', 'c', 'n', 'qu', 'un', 'une']);

export function matchSurfaces(text, lang, opts = {}) {
  const pack = opts.pack ?? loadSurfacePack(lang, opts.dir ?? SURFACE_DIR);
  const entries = Object.entries(pack.concepts);
  const script = pack.script ?? 'han';
  const latin = script === 'latin';
  // 分词写文字（拉丁/西里尔/阿拉伯/天城文等）按空格切词；汉/假名/谚文/泰文属连写文字，按最长前缀切。
  const NO_SPACE_SCRIPTS = new Set(['han', 'kana', 'hangul', 'thai']);
  const spaced = !NO_SPACE_SCRIPTS.has(script);
  // 屈折归并默认只对拉丁/西里尔/天城文开（后缀表就是为这几种文字建的）；阿拉伯/泰文先只做整词匹配。
  // Generic morphology includes an unsafe rough prefix index for Arabic.
  // Even an explicit morph:true must not bypass the language-specific layer.
  const morph = script !== 'arabic'
    && (opts.morph ?? (script === 'latin' || script === 'cyrillic' || script === 'devanagari'));
  const stemKeys = new Map();
  // 大小写精确表：德语 Arm(手臂)/arm(贫穷)、越南语 Ông(祖父)/ông(男人) 是语言本身的
  // 区别，不是书写变体。折叠查表会把它们压成一个键，只有先出现者能命中，另一个概念
  // 从此不可达。这里先建「原样词形 → 概念」的精确表，命中优先于折叠表。
  const exactKeys = new Map();
  for (const [surface, id] of entries) if (!exactKeys.has(surface)) exactKeys.set(surface, id);
  // 折叠表：同一折叠键下存在多个词形时，只让「本身就是小写写法」的那个占位；
  // 若没有小写写法（如 Arm 与 Arm_n 这类），才让先出现者占位。
  // 其余写法只能靠大小写精确命中，不会被错误地折叠过去。
  const foldGroups = new Map();
  for (const [surface, id] of entries) {
    const low = surface.toLowerCase();
    if (!foldGroups.has(low)) foldGroups.set(low, []);
    foldGroups.get(low).push([surface, id]);
  }
  const foldKeys = new Map();
  for (const [low, list] of foldGroups) {
    if (list.length === 1) { foldKeys.set(low, list[0][1]); continue; }
    const lowerOwned = list.find(([s]) => s === low);
    if (lowerOwned) foldKeys.set(low, lowerOwned[1]);
  }
  if (spaced) {
    for (const [surface, id] of entries) {
      const low = surface.toLowerCase();
      if (!stemKeys.has(low)) stemKeys.set(low, id);
      const base = surfaceBase(low);
      if (base && !stemKeys.has(base)) stemKeys.set(base, id);
    }
  }
  // 反向词干索引：把每个已知词形的屈折候选都登记到概念 id 上。
  // 同一个词干能指向多个概念的一律丢弃（宁漏不错），只留一对一。
  const stemIndex = (spaced && morph) ? buildStemIndex(pack, entries) : null;
  // 词条带语义标签的键（bank_c / need_v / move_v）在自然文本里永远不会以这种带下划线的写法出现。
  // 把它们去标签后的基础形（bank / need / move）作为二级别名索引，仅在无精确命中时使用。
  const aliasKeys = new Map();
  if (spaced) {
    const aliasToIds = new Map();
    for (const [surface, id] of entries) {
      const base = surfaceBase(surface);
      if (!base) continue;
      const key = base.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(pack.concepts, key)) continue; // 已有精确词条，不抢
      if (!aliasToIds.has(key)) aliasToIds.set(key, new Set());
      aliasToIds.get(key).add(id);
    }
    for (const [k, ids] of aliasToIds) if (ids.size === 1) aliasKeys.set(k, [...ids][0]);
  }
  // 阿拉伯／波斯语的封闭词缀还原层。显式按语言启用，不用 script 判定——
  // ar 与 fa 同为 script=arabic，按文字开关会无法分别控制，且会连带启用
  // 粗糙的 prefixIndex（实测产生假阳性与概念改指）。该层只做「去封闭词缀
  // → 精确查表 → 唯一归属」，不使用 stemIndex。
  const SEMITIC_LANGS = new Set(['ar', 'fa']);
  // Experimental only: closed-affix uniqueness does not establish sense/POS.
  // Semantic review found wife→pair and Persian verb→noun/adjective errors.
  // Keep explicit opt-in until independent semantic acceptance is available.
  const semitic = SEMITIC_LANGS.has(lang) && script === 'arabic' && opts.semitic === true;
  const semiticIndex = semitic ? buildSemiticIndex(pack.concepts, lang) : null;
  const particles = opts.particles === false ? null : (opts.particles ?? loadParticlePack(lang, opts.particleDir ?? PARTICLE_DIR));
  const particleMap = particles ? particles.map : null;
  // 语法词优先于「派生别名」与「词干猜测」：
  // 标签键被剥出的裸形（the_same→the、before_t→before、all_q→all）与屈折词干
  // （thin→th、cannon→cann、ally→alle）都是启发式派生，不该压过确切的语法词。
  // 只在「整词精确词条」优先于粒子——那个分支在下面单独处理。
  if (particleMap && aliasKeys.size) {
    for (const k of [...aliasKeys.keys()]) if (particleMap.has(k)) aliasKeys.delete(k);
  }
  // CJK/泰文等无空格文字用一个「按长度降序」的表做前缀匹配。
  const particleKeys = particleMap
    ? [...particleMap.keys()].sort((a, b) => b.length - a.length)
    : [];
  // 无空格文字的「字形可归属」集合：该字出现在任一已知表层词条里，说明它是词典覆盖过的字形，
  // 只是这次落在未收录的词形（活用形/复合词）里。单独计数，不与概念命中混为一谈。
  const charSet = new Set();
  if (!spaced) {
    for (const [surface] of entries) for (const ch of surface) if (isWordChar(ch)) charSet.add(ch);
  }
  // 连写文字的屈折归并：词干 → 概念，只保留一对一映射（有歧义就丢弃，宁漏不错）。
  const cjkStemMatchers = [];
  if (!spaced) {
    const stemToIds = new Map();
    const stemSurface = new Map();
    for (const [surface, id] of entries) {
      for (const st of cjkStems(surface, script)) {
        // 韩文音节密度高，单字词干（먹/가/사）也足够区分；假名/汉字仍要求 ≥2 字避免乱撞。
        if (st.length < (script === 'hangul' ? 1 : 2)) continue;
        if (!stemToIds.has(st)) stemToIds.set(st, new Set());
        stemToIds.get(st).add(id);
        if (!stemSurface.has(st) || stemSurface.get(st).length < st.length) stemSurface.set(st, st);
      }
    }
    for (const [st, ids] of stemToIds) {
      if (ids.size === 1) cjkStemMatchers.push({ surface: st, id: [...ids][0], viaStem: true });
    }
    cjkStemMatchers.sort((a, b) => b.surface.length - a.surface.length);
  }
  const matchers = entries
    .map(([surface, id]) => ({ surface, id, key: spaced ? surface.toLowerCase() : surface }))
    .sort((a, b) => b.surface.length - a.surface.length);
  // 连写文字同样要给带语义标签的词条补一个「去标签基础形」别名：
  // 表层包里存的是 後_t / リンゴ_n 这类键，正文里只会出现 後 / リンゴ。
  // 只在基础形本身没有独立词条时才补，避免抢掉精确词条。
  const ambiguousAliasMatchers = [];
  if (!spaced) {
    const exact = new Set(matchers.map((m) => m.surface));
    const baseOwners = new Map();
    const aliasMatchers = [];
    for (const [surface, id] of entries) {
      const base = surfaceBase(surface);
      if (!base || exact.has(base)) continue;
      if (!baseOwners.has(base)) baseOwners.set(base, new Set());
      baseOwners.get(base).add(id);
    }
    // A stripped label cannot resolve multiple senses by insertion order.
    // Preserve exact keys and same-ID aliases; decline only ambiguous bases.
    for (const [base, ids] of baseOwners) {
      if (ids.size === 1) aliasMatchers.push({ surface: base, id: [...ids][0], viaAlias: true });
      else ambiguousAliasMatchers.push({ surface: base });
    }
    ambiguousAliasMatchers.sort((a, b) => b.surface.length - a.surface.length);
    aliasMatchers.sort((a, b) => b.surface.length - a.surface.length);
    for (const m of aliasMatchers) matchers.push(m);
    matchers.sort((a, b) => b.surface.length - a.surface.length);
  }
  const spans = [];
  const particleSpans = [];
  const charSpans = [];
  let matchedChars = 0;
  let particleChars = 0;
  let charChars = 0;
  let contentChars = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (!isWordChar(ch)) { i += 1; continue; }
    contentChars += 1;
    let hit = null;
    if (spaced) {
      let end = i;
      while (end < text.length && (isWordChar(text[end]) || isInnerJoiner(text, end))) end += 1;
      contentChars += end - i - 1;
      const token = text.slice(i, end);
      const low0 = token.toLowerCase();
      // 数字/小数/带千分的数量（10、2.5、1,000）是确定性非语言内容：
      // 不承载词根概念，但也不应计为「未解析」。作为结构层常量计入粒子字符（QUANT）。
      if (/^\d[\d.,]*$/.test(low0)) {
        particleSpans.push({ start: i, end, surface: token, role: 'QUANT' });
        particleChars += end - i;
        i = end;
        continue;
      }
      // 省音/前置附着（法语 l'eau、意大利语 l'università）：撇号把冠词与名词粘成一个 token，
      // 直接整词查必然未命中。拆成「附着成分 + 主体」分别处理，主体命中即计覆盖。
      const apos = low0.search(/['\u2019]/);
      if (apos > 0 && apos <= 3) {
        const head = low0.slice(0, apos);
        const body = low0.slice(apos + 1);
        const bodyFound = body ? (matchers.find((m) => m.key === body) || (aliasKeys.has(body) ? { id: aliasKeys.get(body) } : null)) : null;
        if (bodyFound && ELISION_HEADS.has(head)) {
          const mainStart = i + apos + 1;
          spans.push({ start: mainStart, end, surface: text.slice(mainStart, end), id: bodyFound.id });
          matchedChars += end - mainStart;
          particleSpans.push({ start: i, end: mainStart, surface: text.slice(i, mainStart), role: 'DET' });
          particleChars += apos + 1;
          i = end;
          continue;
        }
      }
      // 先精确（区分大小写），再折叠。这样「Essen 食物」与「essen 吃」都能命中。
      const exactId = exactKeys.get(token);
      const foldId = exactId === undefined ? foldKeys.get(low0) : undefined;
      const found = exactId !== undefined ? { surface: token, id: exactId }
        : (foldId !== undefined ? { surface: low0, id: foldId } : null);
      if (found) {
        hit = found;
        spans.push({ start: i, end, surface: token, id: found.id });
        matchedChars += end - i;
      } else if (particleMap && particleMap.has(low0)) {
        // 整词命中语法词，优先于别名与词干猜测（语法层面解释，不产生概念 id）。
        particleSpans.push({ start: i, end, surface: token, role: particleMap.get(low0) });
        particleChars += end - i;
      } else if (aliasKeys.size && aliasKeys.has(low0)) {
        const id = aliasKeys.get(low0);
        spans.push({ start: i, end, surface: token, id, viaAlias: true });
        matchedChars += end - i;
      } else if (stemIndex) {
        const low = token.toLowerCase();
        const viaStem = resolveStem(low, stemIndex);
        if (viaStem) {
          spans.push({ start: i, end, surface: token, id: viaStem.id, viaStem: true, stem: viaStem.stem, ...(viaStem.viaPrefix ? { viaPrefix: true } : {}) });
          matchedChars += end - i;
        } else if (CLITIC_PREFIXES[lang]) {
          // 前置附加成分：الماء → ماء，وكتاب → كتاب。只认词形，不猜语义。
          const cl = cliticHit(low, lang, stemKeys);
          if (cl) {
            spans.push({ start: i, end, surface: token, id: cl.id, viaClitic: cl.prefix, stem: cl.stem });
            matchedChars += end - i;
          } else if (particleMap && particleMap.has(low)) {
            particleSpans.push({ start: i, end, surface: token, role: particleMap.get(low) });
            particleChars += end - i;
          }
        } else if (particleMap && particleMap.has(low)) {
          particleSpans.push({ start: i, end, surface: token, role: particleMap.get(low) });
          particleChars += end - i;
        }
      } else if (semiticIndex) {
        const via = resolveSemitic(token, lang, semiticIndex);
        if (via) {
          spans.push({ start: i, end, surface: token, id: via.id, viaSemitic: via.strip });
          matchedChars += end - i;
        } else {
          // Adding a conservative normalizer must not swallow the previous
          // exact clitic fallback when normalization/unique lookup declines.
          // This retains the existing closed-prefix behavior, not prefixIndex.
          const cl = cliticHit(low0, lang, stemKeys);
          if (cl) {
            spans.push({ start: i, end, surface: token, id: cl.id, viaClitic: cl.prefix, stem: cl.stem });
            matchedChars += end - i;
          }
        }
      } else if (morph && stemKeys.size) {
        const low = token.toLowerCase();
        const stem = morphStems(low).find((c) => c !== low && stemKeys.has(c));
        if (stem) {
          const id = stemKeys.get(stem);
          spans.push({ start: i, end, surface: token, id, viaStem: true, stem });
          matchedChars += end - i;
        } else if (CLITIC_PREFIXES[lang]) {
          // 前置附加成分：الماء → ماء，وكتاب → كتاب。只认词形，不猜语义。
          const cl = cliticHit(low, lang, stemKeys);
          if (cl) {
            spans.push({ start: i, end, surface: token, id: cl.id, viaClitic: cl.prefix, stem: cl.stem });
            matchedChars += end - i;
          } else if (particleMap && particleMap.has(low)) {
            particleSpans.push({ start: i, end, surface: token, role: particleMap.get(low) });
            particleChars += end - i;
          }
        } else if (particleMap && particleMap.has(low)) {
          particleSpans.push({ start: i, end, surface: token, role: particleMap.get(low) });
          particleChars += end - i;
        }
      } else if (particleMap && particleMap.has(token.toLowerCase())) {
        particleSpans.push({ start: i, end, surface: token, role: particleMap.get(token.toLowerCase()) });
        particleChars += end - i;
      } else if (CLITIC_PREFIXES[lang]) {
        const cl = cliticHit(token.toLowerCase(), lang, stemKeys);
        if (cl) {
          spans.push({ start: i, end, surface: token, id: cl.id, viaClitic: cl.prefix, stem: cl.stem });
          matchedChars += end - i;
        }
      }
      i = end;
      continue;
    }
    hit = longestMatch(text, i, matchers);
    const ambiguousAlias = longestMatch(text, i, ambiguousAliasMatchers);
    if (ambiguousAlias && (!hit || ambiguousAlias.surface.length > hit.surface.length)) {
      // Declining an ambiguous whole form must not fall through to a shorter
      // concept fragment or an unrelated CJK stem. Keep glyph-only evidence.
      const end = i + ambiguousAlias.surface.length;
      for (let j = i; j < end; j += 1) {
        if (charSet.has(text[j])) { charSpans.push({ start: j, end: j + 1, surface: text[j] }); charChars += 1; }
      }
      contentChars += ambiguousAlias.surface.length - 1;
      i = end;
      continue;
    }
    if (hit) {
      spans.push({ start: i, end: i + hit.surface.length, surface: hit.surface, id: hit.id, ...(hit.viaAlias ? { viaAlias: true } : {}) });
      matchedChars += hit.surface.length;
      contentChars += hit.surface.length - 1;
      i += hit.surface.length;
    } else {
      // 数字段（10、2.5）是无空格文字的确定性非语言内容，计为已解析（QUANT）。
      if (/\d/.test(ch)) {
        let e2 = i;
        while (e2 < text.length && /[\d.,]/.test(text[e2])) e2 += 1;
        particleSpans.push({ start: i, end: e2, surface: text.slice(i, e2), role: 'QUANT' });
        particleChars += e2 - i;
        contentChars += e2 - i - 1;
        i = e2;
        continue;
      }
      const st = longestMatch(text, i, cjkStemMatchers);
      if (st) {
        spans.push({ start: i, end: i + st.surface.length, surface: st.surface, id: st.id, viaStem: true });
        matchedChars += st.surface.length;
        contentChars += st.surface.length - 1;
        i += st.surface.length;
        continue;
      }
      // 无空格文字同样要认语法词（的/了/在/很/は/が/이……），否则它们会被算成未解析。
      const pk = particleKeys.find((k) => k.length > 0 && text.startsWith(k, i));
      if (pk) {
        particleSpans.push({ start: i, end: i + pk.length, surface: pk, role: particleMap.get(pk) });
        particleChars += pk.length;
        contentChars += pk.length - 1;
        i += pk.length;
      } else if (charSet.has(ch)) {
        charSpans.push({ start: i, end: i + 1, surface: ch });
        charChars += 1;
        i += 1;
      } else i += 1;
    }
  }
  const coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
  // 语法词已解析口径：语法词由结构层解释，不产生概念 id，但也不应计为「未解析」。
  const understoodChars = matchedChars + particleChars;
  const understoodCoverage = contentChars === 0 ? 0 : Math.min(1, understoodChars / contentChars);
  // 字形可归属口径（仅无空格文字）：已知字形即使落在未收录词形里也能被识别出是「字」，
  // 说明文字层已通、缺的是词形；这一口径用于定位缺口，不替代概念覆盖率。
  const glyphChars = understoodChars + charChars;
  const glyphCoverage = contentChars === 0 ? 0 : Math.min(1, glyphChars / contentChars);
  const ids = [];
  const seen = new Set();
  for (const sp of spans) if (!seen.has(sp.id)) { seen.add(sp.id); ids.push(sp.id); }

  // ── 中文分词边界扩展（2026-11-16 主人批准）──────────────────────────
  // 仅对中文（zh / zh-TW）启用；日语/韩语/泰语保持原行为不动。
  // 作用：用 jieba 分词确定词边界，只保留与词边界对齐的 span，
  //      消除「方面→面(面条)」「大楼→大(big)」这类词内单字误绑。
  // 同时用 DP 最大覆盖替换贪心，保证在给定目标下全局最优。
  let zhSegmented = null;
  if ((lang === 'zh' || lang === 'zh-TW') && segmenterAvailable() && opts.segmentZh !== false) {
    const bounds = segmentWithBounds(text);
    if (bounds) {
      const aligned = spans.filter((sp) => alignToTokens(sp, bounds));
      const alignedIds = [];
      const seen2 = new Set();
      for (const sp of aligned) if (!seen2.has(sp.id)) { seen2.add(sp.id); alignedIds.push(sp.id); }
      let alignedMatched = 0;
      for (const sp of aligned) alignedMatched += sp.end - sp.start;
      zhSegmented = {
        spans: aligned,
        ids: alignedIds,
        matchedChars: alignedMatched,
        coverage: contentChars === 0 ? 0 : Math.min(1, alignedMatched / contentChars),
        droppedSpans: spans.length - aligned.length,
        tokenCount: bounds.length,
      };
    }
  }

  return {
    lang, script, spans, ids, coverage, contentChars, matchedChars,
    particleSpans, particleChars, understoodChars, understoodCoverage,
    charSpans, charChars, glyphChars, glyphCoverage,
    ...(zhSegmented ? { segmented: zhSegmented } : {}),
  };
}
