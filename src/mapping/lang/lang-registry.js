// 27语言注册表（语言独立映射硬规则：docs/LANGUAGE-INDEPENDENT-MAPPING.md）。
//
// 每语言 anchor:'self'：以本语言自身语义为锚点，独立直接映射到迪文。
// 无枢轴语言、无英文中介、无跨语言共享ID暗示等同。
// status 只是**声明默认值**；生效激活另需 enable-switch.js 的独立资产 gate（配置+候选+gold 齐备）。
// morphology 指明复用 src/lexicon/surfaces.js 的哪一层——只复用**形态能力**，
// 绝不复用历史表层包里的共享概念ID（水/water/水皆→965 属旧枢轴，待审）。
//
// 本文件是纯数据+守卫，无 fs/无副作用，可被任意层安全 import。

export const LANG_CODES = Object.freeze([
  'ar', 'cs', 'da', 'de', 'en', 'eo', 'es', 'fa', 'fr', 'hi', 'hu', 'id', 'it',
  'ja', 'ko', 'nb', 'nl', 'pl', 'pt', 'ru', 'sv', 'th', 'tr', 'uk', 'vi', 'zh', 'zh-TW',
]);

// 现有数字基础ID空间 [0,699051) 的历史归属＝中文（lemma_zh 锚）。
// 只有 zh 可产出数字基础ID；其他语言一律用 lang-local 字符串ID（见 independent-mapping.js），
// 结构上杜绝「复用其他语言ID」。私有分区 [699051,1048576) 归私有包系统，本框架不占用。
export const BASE_ID_SPACE_OWNER = 'zh';
export const LANG_ID_SEP = ':';

// 形态层字典：reuse 列出 src/lexicon/surfaces.js（及 semitic.js / segment-zh.mjs）中被复用的函数。
// spaced=分词写文字（整词匹配）；morph=是否允许屈折剥尾；segmentZh=是否启用中文分词边界。
export const MORPH_LAYERS = Object.freeze({
  'han-segmented': Object.freeze({ script: 'han', spaced: false, morph: false, segmentZh: true, reuse: ['cjkStems', 'segmentWithBounds', 'alignToTokens', 'dpMaxCoverage'] }),
  kana: Object.freeze({ script: 'kana', spaced: false, morph: false, segmentZh: false, reuse: ['cjkStems', 'KANA_ROWS(内部)'] }),
  hangul: Object.freeze({ script: 'hangul', spaced: false, morph: false, segmentZh: false, reuse: ['cjkStems(hangul 分支，词干≥1音节)'] }),
  'thai-nospace': Object.freeze({ script: 'thai', spaced: false, morph: false, segmentZh: false, reuse: ['longestMatch(内部)', 'isWordChar(内部)'] }),
  'latin-germanic': Object.freeze({ script: 'latin', spaced: true, morph: true, segmentZh: false, reuse: ['morphStems', 'MORPH_SUFFIXES', 'MORPH_IRREGULAR(仅 en)', 'foldDiacritics(内部)'] }),
  'latin-romance': Object.freeze({ script: 'latin', spaced: true, morph: true, segmentZh: false, reuse: ['latinInflectStems', 'LATIN_INFLECT_SUFFIXES', 'INFINITIVE_TAILS', 'ELISION_HEADS(内部)'] }),
  'latin-slavic': Object.freeze({ script: 'latin', spaced: true, morph: true, segmentZh: false, reuse: ['caseStems(西斯拉夫段)', 'slavicVerbStems', 'CASE_SUFFIXES'] }),
  'latin-case-agglutinative': Object.freeze({ script: 'latin', spaced: true, morph: true, segmentZh: false, reuse: ['caseStems(匈牙利格段)', 'CASE_SUFFIXES'] }),
  'turkish-agglutinative': Object.freeze({ script: 'latin', spaced: true, morph: true, segmentZh: false, reuse: ['turkishStems', 'caseStems(土耳其段)'] }),
  'latin-isolating': Object.freeze({ script: 'latin', spaced: true, morph: false, segmentZh: false, reuse: ['整词精确/折叠表', 'loadParticlePack'] }),
  'latin-generic': Object.freeze({ script: 'latin', spaced: true, morph: true, segmentZh: false, reuse: ['morphStems', 'MORPH_SUFFIXES'] }),
  'cyrillic-slavic': Object.freeze({ script: 'cyrillic', spaced: true, morph: true, segmentZh: false, reuse: ['caseStems(东斯拉夫段)', 'slavicVerbStems'] }),
  devanagari: Object.freeze({ script: 'devanagari', spaced: true, morph: true, segmentZh: false, reuse: ['devanagariStems', 'isWordChar(\\p{M} 组合标记)'] }),
  'arabic-closed-affix': Object.freeze({ script: 'arabic', spaced: true, morph: false, segmentZh: false, semiticOptIn: true, reuse: ['cliticHit', 'CLITIC_PREFIXES', 'semitic.js:buildSemiticIndex/resolveSemitic(opt-in)'] }),
});

const entry = (code, script, status, layer, morph, semitic, notes) => Object.freeze({
  code, script, anchor: 'self', status,
  morphology: Object.freeze({ layer, morph, semitic, particles: true }),
  notes,
});

// 默认：除 zh / zh-TW 外全 paused（其他语言当前暂停，本框架只是就绪，不授权恢复映射工作）。
const REGISTRY = Object.freeze({
  ar: entry('ar', 'arabic', 'paused', 'arabic-closed-affix', false, false,
    '封闭词缀层实验性：语义复核已取证 wife→pair、波斯动词→名词/形容词误判；须显式 opts.semitic=true 且本语言语义验收后才启用。默认整词+clitic，不用粗糙 prefixIndex。'),
  cs: entry('cs', 'latin', 'paused', 'latin-slavic', true, false,
    '西斯拉夫：格词尾（CASE_SUFFIXES 西斯拉夫段）+ 动词变位（slavicVerbStems）；剥尾后须在本语言独立词干索引中唯一归属。'),
  da: entry('da', 'latin', 'paused', 'latin-germanic', true, false,
    '北日耳曼：通用剥尾 + 变音折叠（只作正字法候选，不合并义项）。'),
  de: entry('de', 'latin', 'paused', 'latin-germanic', true, false,
    '强变化元音变音（läuft→laufen）靠折叠+补 -en；大小写精确表保 Arm(手臂)/arm(贫穷) 这类本语言区别，不被折叠压掉。'),
  en: entry('en', 'latin', 'paused', 'latin-germanic', true, false,
    '英文只是独立语言之一：无规范名、无语义裁判、无共同参照、非必经入口。MORPH_IRREGULAR 是英语自身不规则表，仅 en 可用（其他语言由 englishIrregularHit 护栏拦截）。legacy 英文模式属历史显式 opt-in，不在本框架内。'),
  eo: entry('eo', 'latin', 'paused', 'latin-generic', true, false,
    '世界语规则黏着（-j/-n/-oj/-on）：现无专用层，暂用通用拉丁剥尾，须本语言证据复核后才可启用。'),
  es: entry('es', 'latin', 'paused', 'latin-romance', true, false,
    '罗曼语：动词变位剥尾补不定式（bebo→beber）；重音折叠只作候选。'),
  fa: entry('fa', 'arabic', 'paused', 'arabic-closed-affix', false, false,
    'می/نمی 动词前缀；与 ar 同为 arabic 脚本，故按语言（非按文字）开关。semitic 层实验性，默认关。'),
  fr: entry('fr', 'latin', 'paused', 'latin-romance', true, false,
    '省音 l\'/d\'/j\'/qu\' 由 ELISION_HEADS 白名单拆分；变位剥尾补 -er/-ir/-re。'),
  hi: entry('hi', 'devanagari', 'paused', 'devanagari', true, false,
    '天城文：组合标记 \\p{M} 计词字符；动词体貌/时态剥尾补 -ना/-ाना，名词斜格/复数剥尾补元音。'),
  hu: entry('hu', 'latin', 'paused', 'latin-case-agglutinative', true, false,
    '匈牙利语黏着格（-ban/-ben/-nak/-nek…）+ 复数；元音和谐需本语言专用层复核，现仅复用 CASE_SUFFIXES 匈牙利段。'),
  id: entry('id', 'latin', 'paused', 'latin-isolating', false, false,
    '孤立语：无屈折，关闭通用剥尾避免误合；me-/-kan/-i 派生需本语言专用形态层（现缺，列为待补）。'),
  it: entry('it', 'latin', 'paused', 'latin-romance', true, false,
    '罗曼语变位 + 省音（l\'università）；带标签词条去标签后须唯一归属才作别名。'),
  ja: entry('ja', 'kana', 'paused', 'kana', false, false,
    '五段/一段活用（cjkStems + KANA_ROWS）、〜する 切分；连写文字最长前缀匹配。含假名/谚文的混排不得按 zh 映射（hasPausedLanguageIndicator）。'),
  ko: entry('ko', 'hangul', 'paused', 'hangul', false, false,
    '하다/먹다 词干 + 받침 改写（가→갑）、-시- 敬语插入；韩文单音节词干允许（≥1），假名/汉字仍要求≥2。'),
  nb: entry('nb', 'latin', 'paused', 'latin-germanic', true, false,
    '挪威语书面语（Bokmål）：通用剥尾 + 变音折叠；与 da/sv 的近义不自动合并（不能合并是常态）。'),
  nl: entry('nl', 'latin', 'paused', 'latin-germanic', true, false,
    '荷兰语：动词 -t/-st/-en 与过去时 -te/-ten；与 de 共享形态层但义项各自独立。'),
  pl: entry('pl', 'latin', 'paused', 'latin-slavic', true, false,
    '西斯拉夫：格/动词变位剥尾补词典形元音（książki→książka）；变音折叠只作候选。'),
  pt: entry('pt', 'latin', 'paused', 'latin-romance', true, false,
    '罗曼语变位（LATIN_INFLECT_SUFFIXES 葡语段）；与 es 义项不预先对齐。'),
  ru: entry('ru', 'cyrillic', 'paused', 'cyrillic-slavic', true, false,
    '东斯拉夫：格词尾 + 动词变位（работает→работать）；前缀归属最小长度 4（PREFIX_MIN.cyrillic）。'),
  sv: entry('sv', 'latin', 'paused', 'latin-germanic', true, false,
    '瑞典语：通用剥尾 + 变音折叠（å/ä/ö 只作正字法候选）。'),
  th: entry('th', 'thai', 'paused', 'thai-nospace', false, false,
    '泰文连写无空格：最长前缀匹配，无屈折层；缺本语言分词器（词边界证据待补），启用前须补泰文分词/边界 gold。'),
  tr: entry('tr', 'latin', 'paused', 'turkish-agglutinative', true, false,
    '土耳其语黏着：turkishStems 二层剥尾 + 缓冲元音/软音符还原（konuşuyorlar→konuş）；名词格与领属同表。'),
  uk: entry('uk', 'cyrillic', 'paused', 'cyrillic-slavic', true, false,
    '东斯拉夫：与 ru 同形态层但独立义项；працює→працювати 类前缀归属须唯一。'),
  vi: entry('vi', 'latin', 'paused', 'latin-isolating', false, false,
    '孤立语+声调符号：关闭通用剥尾；大小写精确表保 Ông(祖父)/ông(男人) 本语言区别。'),
  zh: entry('zh', 'han', 'active', 'han-segmented', false, false,
    '现行生产语言：mapLanguage 委托 src/mapping/pipeline.js mapChinese（lemma_zh 锚，CJK 匹配，不读 lemma_en），零回归。数字基础ID空间历史归属 zh。'),
  'zh-TW': entry('zh-TW', 'han', 'active', 'han-segmented', false, false,
    '声明 active（中文变体）；生效须独立简繁义项证据——简繁字形对应不自动等于义项相同。缺独立资产时 gate 拒绝→运行时暂停，绝不回退共享ID表层包。'),
});

export const LANG_REGISTRY = REGISTRY;

export function isRegisteredLang(code) {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(REGISTRY, code);
}

/** 取语言配置；未注册直接抛（不静默降级、不猜测脚本）。 */
export function getLangConfig(code) {
  if (!isRegisteredLang(code)) throw new RangeError('未注册语言: ' + JSON.stringify(code));
  return REGISTRY[code];
}

/** 列出注册语言码（可按声明 status 过滤）。注意：声明 active ≠ 生效 active，后者见 enable-switch。 */
export function listLanguages(opts = {}) {
  const status = opts.status;
  return LANG_CODES.filter((c) => (status === undefined || REGISTRY[c].status === status) && REGISTRY[c].anchor === 'self');
}

export function langIdPrefix(code) {
  return getLangConfig(code).code + LANG_ID_SEP;
}

/** 转成 src/lexicon/surfaces.js matchSurfaces 的 opts（形态层衔接点）。 */
export function morphologyOptions(code) {
  const cfg = getLangConfig(code);
  const layer = MORPH_LAYERS[cfg.morphology.layer];
  if (!layer) throw new Error('未知形态层: ' + cfg.morphology.layer);
  return {
    script: cfg.script,
    layer: cfg.morphology.layer,
    spaced: layer.spaced,
    // arabic 脚本在 matchSurfaces 内部强制 morph=false；注册表与之一致，不假装能开。
    morph: cfg.morphology.morph === true && layer.morph === true && cfg.script !== 'arabic',
    semiticAllowed: layer.semiticOptIn === true && cfg.morphology.semitic === true,
    particles: cfg.morphology.particles !== false,
    segmentZh: layer.segmentZh === true,
    reuse: layer.reuse,
  };
}

const FORBIDDEN_REGISTRY_KEYS = ['pivot', 'pivotLang', 'anchorLang', 'viaEnglish', 'lemma_en', 'sharedId', 'sharedConceptId', 'referenceLang'];

/** 注册表自检：无枢轴、anchor 全 self、形态层存在、脚本一致。供 gate/测试调用。 */
export function assertRegistryInvariants() {
  const errors = [];
  const codes = Object.keys(REGISTRY);
  if (codes.length !== LANG_CODES.length) errors.push('注册表语言数 ' + codes.length + ' ≠ LANG_CODES ' + LANG_CODES.length);
  for (const code of LANG_CODES) {
    const cfg = REGISTRY[code];
    if (!cfg) { errors.push('缺注册项: ' + code); continue; }
    if (cfg.code !== code) errors.push(code + '.code 不一致');
    if (cfg.anchor !== 'self') errors.push(code + '.anchor 须为 self（禁枢轴）');
    if (cfg.status !== 'paused' && cfg.status !== 'active') errors.push(code + '.status 非法: ' + cfg.status);
    const layer = MORPH_LAYERS[cfg.morphology && cfg.morphology.layer];
    if (!layer) errors.push(code + '.morphology.layer 未知');
    else if (layer.script !== cfg.script) errors.push(code + '.script 与形态层脚本不一致');
    for (const k of FORBIDDEN_REGISTRY_KEYS) {
      if (Object.prototype.hasOwnProperty.call(cfg, k)) errors.push(code + ' 含枢轴字段: ' + k);
    }
    if (typeof cfg.notes !== 'string' || !cfg.notes) errors.push(code + '.notes 缺失');
  }
  if (REGISTRY[BASE_ID_SPACE_OWNER] === undefined) errors.push('基础ID空间归属语言未注册: ' + BASE_ID_SPACE_OWNER);
  return { ok: errors.length === 0, errors, languages: codes.length, pivotFree: errors.length === 0, anchor: 'self' };
}