// ============================================================================
// 迪文（Diwen）本体常量 —— 全仓库唯一真相来源
// 规格来源：迪文完整设计-v6.0.md §3.2（机器层）§4.1（布局）§4.2（图案库）§五（发音）
//
// 重要标注约定：
//   source: 'frozen'   = 文档明文冻结，不得改动
//   source: 'inferred' = 文档只给了代码/数量，释义由本实现推断补全（见 IMPLEMENTATION.md）
//
// 所有模块必须从此文件导入，禁止各自硬编码枚举。
// ============================================================================

export const DIWEN_VERSION = '6.0.0';

// ---------------------------------------------------------------------------
// S1：句法角色(9) × 量词(5) = 45
// 文档只固定了代码与数量（v4.0：三角=谓词 / 圆=论元 / 方=模态；填充模式区分量词）
// 角色释义为 inferred，仅用于文档与人类可读渲染，不参与机器层校验。
// ---------------------------------------------------------------------------
export const S1_ROLES = [
  { code: 'C', zh: '谓词核', en: 'predicate-core', shape: 'triangle', source: 'inferred' },
  { code: 'L', zh: '逻辑连接', en: 'logical-link', shape: 'triangle', source: 'inferred' },
  { code: 'S', zh: '施事', en: 'agent', shape: 'circle', source: 'inferred' },
  { code: 'T', zh: '受事', en: 'patient', shape: 'circle', source: 'inferred' },
  { code: 'V', zh: '与事/受益', en: 'recipient-benefactive', shape: 'circle', source: 'inferred' },
  { code: 'X', zh: '处所/环境', en: 'locative-setting', shape: 'circle', source: 'inferred' },
  { code: 'M', zh: '模态算子', en: 'modal-operator', shape: 'square', source: 'inferred' },
  { code: 'N', zh: '名物化指称', en: 'nominal-reference', shape: 'circle', source: 'inferred' },
  { code: 'K', zh: '限定/属性', en: 'qualifier-attribute', shape: 'square', source: 'inferred' },
];

export const S1_QUANTIFIERS = [
  { code: 'A', zh: '全称', en: 'universal', fill: 'solid', source: 'inferred' },
  { code: 'O', zh: '存在', en: 'existential', fill: 'hollow', source: 'inferred' },
  { code: 'I', zh: '定指', en: 'definite', fill: 'dotted', source: 'inferred' },
  { code: 'E', zh: '否定', en: 'negative', fill: 'hatched', source: 'inferred' },
  { code: 'U', zh: '未指定', en: 'unspecified', fill: 'blank', source: 'inferred' },
];

/** 45 个合法 S1 值，按 角色外层 × 量词内层 排列（与 s1-enum-v6.txt 完全一致） */
export const S1 = S1_ROLES.flatMap((r) => S1_QUANTIFIERS.map((q) => `${r.code}_${q.code}`));

// ---------------------------------------------------------------------------
// S2：词干/版本（6 + 流式占位）
// ---------------------------------------------------------------------------
export const S2 = {
  A: { zh: '基础词干', en: 'base-stem', source: 'inferred' },
  E: { zh: '派生·状态', en: 'derived-state', source: 'inferred' },
  I: { zh: '派生·过程', en: 'derived-process', source: 'inferred' },
  O: { zh: '派生·结果', en: 'derived-result', source: 'inferred' },
  U: { zh: '派生·属性', en: 'derived-attribute', source: 'inferred' },
  Z: { zh: '流式占位（可回填）', en: 'streaming-placeholder', source: 'frozen' },
};
/** s2 允许 "?"，但最终 JSON 不得残留（由解码器强制） */
export const S2_VALUES = [...Object.keys(S2), '?'];

// ---------------------------------------------------------------------------
// S3a：基础象形索引 0—127（共 128）；S3b：修饰标记索引 0—24（25 个）。
// 组合空间 128 × 25 = 3200（S8 每行 8 位含岸位，最多 128 值）。
// 坐标口径（round181 重设计，主人裁定）：机器带已删除。字形非必须——
//   有字形概念：s3a ∈ [0,127]，可渲染 S8 字形（基础包 3200 个人类可读概念，视觉带填满）。
//   无字形概念：s3a/s3b = null（私有包一律无字形 + 部分扩样概念），共用 DEFAULT_GLYPH 默认字形。
//   机器通讯靠 id/根码（不靠字形）；自然语渲染（describeConcept→lemma_zh）唯一确定（公理①）。
//   字形冲突轴消失：唯一标识全归 id；无字形概念退出坐标键结构（byPair 等），身份由 id 承担。
// ---------------------------------------------------------------------------
export const S3A_MIN = 0;
export const S3A_MAX = 127;
/** 视觉层可编码的最大 s3a 索引（S8 岸位扩容后每槽 128 值，序号 0..127）。共享上限，禁止各处硬编码 128。 */
export const S3A_VISUAL_MAX = 127;
export const S3B_MIN = 0;
export const S3B_MAX = 24;
export const COMBINATION_SPACE = (S3A_MAX - S3A_MIN + 1) * (S3B_MAX - S3B_MIN + 1); // 3200
/** 视觉层组合空间（128 × 25 = 3200）；机器带删除后与 COMBINATION_SPACE 相等。 */
export const VISUAL_COMBINATION_SPACE = (S3A_VISUAL_MAX + 1) * (S3B_MAX - S3B_MIN + 1); // 3200
/** 默认字形坐标（无字形概念共用；渲染 fallback 用，机器层 JSON 保持 s3a/s3b=null）。 */
export const DEFAULT_GLYPH = { s3a: 0, s3b: 0 };

// ---------------------------------------------------------------------------
// S4：示证（6）
// ---------------------------------------------------------------------------
export const S4 = {
  OBS: { zh: '亲见', en: 'observed', glyph: 'eye', source: 'frozen' },
  INF: { zh: '推断', en: 'inferred', glyph: 'gear', source: 'frozen' },
  REP: { zh: '传闻', en: 'reported', glyph: 'wave', source: 'frozen' },
  ITU: { zh: '猜想', en: 'intuited', glyph: 'question', source: 'frozen' },
  IMG: { zh: '假想', en: 'imagined', glyph: 'star', source: 'frozen' },
  UNM: { zh: '未标记', en: 'unmarked', glyph: 'dot', source: 'frozen' },
};
export const S4_VALUES = Object.keys(S4);

// ---------------------------------------------------------------------------
// S5：构型（6）
// ---------------------------------------------------------------------------
export const S5 = {
  LG: { zh: '单体', en: 'singleton', source: 'frozen' },
  PS: { zh: '离散集合', en: 'discrete-set', source: 'frozen' },
  ZS: { zh: '网络', en: 'network', source: 'frozen' },
  PL: { zh: '协同', en: 'cooperative', source: 'frozen' },
  PK: { zh: '冲突', en: 'conflict', source: 'frozen' },
  ZK: { zh: '抽象', en: 'abstract', source: 'frozen' },
};
export const S5_VALUES = Object.keys(S5);

// ---------------------------------------------------------------------------
// S6：指称化（3）
// ---------------------------------------------------------------------------
export const S6 = {
  PRED: { zh: '谓词化', en: 'predicative', source: 'frozen' },
  ARG: { zh: '论元化', en: 'argument', source: 'frozen' },
  MOD: { zh: '模态化', en: 'modal', source: 'frozen' },
};
export const S6_VALUES = Object.keys(S6);

// ---------------------------------------------------------------------------
// S7：级差（6 + 占位）
// 文档只写 "N/S/L/G/X/Z（6 级）"，各级语义为 inferred
// ---------------------------------------------------------------------------
export const S7 = {
  N: { zh: '中性/无', en: 'neutral', rank: 0, source: 'inferred' },
  S: { zh: '轻微', en: 'slight', rank: 1, source: 'inferred' },
  L: { zh: '低', en: 'low', rank: 2, source: 'inferred' },
  G: { zh: '高', en: 'high', rank: 3, source: 'inferred' },
  X: { zh: '极高', en: 'extreme', rank: 4, source: 'inferred' },
  Z: { zh: '未定/零', en: 'zero-unspecified', rank: 0, source: 'inferred' },
};
export const S7_VALUES = [...Object.keys(S7), '?'];

// ---------------------------------------------------------------------------
// D1：连续程度 degree float64 [0,1]（ additive，不替换冻结的 S7 序数槽）
// 程度副词 → 区间；degree 取区间中值。序数标签为按需量化视图（×100 百级 / 映射副词档）。
// 一个 degree 值同时承载精确数值与序数语言标签（~2⁵² 级，等价连续，Zadeh μ:[0,1]）。
// ---------------------------------------------------------------------------
export const DEG_INTERVALS = {
  微: [0.05, 0.15], 略: [0.05, 0.15], 稍微: [0.05, 0.15], 略微: [0.05, 0.15],
  有点: [0.2, 0.3], 有些: [0.2, 0.3], 一点: [0.2, 0.3],
  挺: [0.4, 0.55], 比较: [0.4, 0.55], 较: [0.4, 0.55], 还算: [0.4, 0.55],
  很: [0.6, 0.75], 挺很: [0.6, 0.75], 相当: [0.6, 0.75],
  非常: [0.75, 0.85], 十分: [0.75, 0.85], 特别: [0.75, 0.85], 格外: [0.75, 0.85],
  极: [0.85, 0.95], 极其: [0.85, 0.95], 极为: [0.85, 0.95], 异常: [0.85, 0.95],
  最: [0.95, 1.0], 顶: [0.95, 1.0], 无比: [0.95, 1.0],
};
export const DEG_MIDPOINT = Object.fromEntries(Object.entries(DEG_INTERVALS).map(([k, [a, b]]) => [k, (a + b) / 2]));
/** degree float64 → 序数副词档（按需量化视图，不另存储） */
export function degreeToLabel(d) {
  if (d == null) return null;
  if (d < 0.175) return '微';
  if (d < 0.3625) return '有点';
  if (d < 0.575) return '挺';
  if (d < 0.7375) return '很';
  if (d < 0.85) return '非常';
  if (d < 0.9375) return '极';
  return '最';
}

// D1 方案A：float64 degree 为唯一连续源；S7 序数槽 = degree 的按需量化视图（不另存储）。
// degree→S7 量化（保 S8 离散字形签名兼容）；S7→degree 取该档代表值。
export const S7_DEGREE = { Z: 0.0, S: 0.1, L: 0.3, N: 0.5, G: 0.7, X: 0.95 };
export function degreeToS7(d) {
  if (d == null) return 'N';
  if (d <= 0.02) return 'Z';
  if (d < 0.2) return 'S';
  if (d < 0.45) return 'L';
  if (d < 0.6) return 'N';
  if (d < 0.85) return 'G';
  return 'X';
}
export function s7ToDegree(s7) {
  return s7 in S7_DEGREE ? S7_DEGREE[s7] : null;
}

// ---------------------------------------------------------------------------
// 语用类别（C_S_L）
// ---------------------------------------------------------------------------
export const PRAGMATIC_CLASSES = ['ASSERTIVE', 'DIRECTIVE', 'COMMISSIVE', 'EXPRESSIVE', 'DECLARATIVE'];
export const PRAGMATIC_CLASS_ZH = {
  ASSERTIVE: '断言',
  DIRECTIVE: '指令',
  COMMISSIVE: '承诺',
  EXPRESSIVE: '表达',
  DECLARATIVE: '宣告',
};

// ---------------------------------------------------------------------------
// 9 格布局（已冻结）
// ---------------------------------------------------------------------------
/** 3×3 网格，按行主序 */
export const GRID_LAYOUT = [
  ['S1', 'S2', 'S4'],
  ['S6', 'S3a', 'S5'],
  ['S7', 'S3b', 'S8'],
];
/** 文档规定的读取顺序（按行扫描） */
export const READING_ORDER = ['S1', 'S2', 'S4', 'S6', 'S3a', 'S5', 'S7', 'S3b', 'S8'];
/** 机器层 8 个数据槽（S8 不进 JSON） */
export const DATA_SLOTS = ['S1', 'S2', 'S3a', 'S3b', 'S4', 'S5', 'S6', 'S7'];
/** JSON 字段名 <-> 槽位名 */
export const SLOT_TO_FIELD = {
  S1: 's1', S2: 's2', S3a: 's3a', S3b: 's3b',
  S4: 's4', S5: 's5', S6: 's6', S7: 's7',
};
export const FIELD_TO_SLOT = Object.fromEntries(
  Object.entries(SLOT_TO_FIELD).map(([k, v]) => [v, k]),
);

// ---------------------------------------------------------------------------
// 像素约束（§4.2）
// ---------------------------------------------------------------------------
export const CELL_PX = 8;             // 常规格最小 8×8
export const S3A_PX = 12;             // S3a 最小 12×12
export const STROKE_PX = 2;           // 粗线条 2 像素
export const MAX_COLORS = 3;          // 最多 3 色
export const MIN_HAMMING = 6;         // 任意两图案汉明距离 ≥ 6（v6 从 ≥4 提升）

// ---------------------------------------------------------------------------
// 发音层（已冻结）：7 辅音 × 4 元音 = 28 严格 CV 音节
// ---------------------------------------------------------------------------
export const CONSONANTS = ['m', 'k', 'n', 'j', 's', 'w', 'p'];
export const VOWELS = ['i', 'u', 'a', 'o'];
export const SYLLABLE_COUNT = CONSONANTS.length * VOWELS.length; // 28
/** 生成顺序：辅音外层、元音内层 —— mi, mu, ma, mo, ki, ku, ka, ko, ... */
export const SYLLABLES = CONSONANTS.flatMap((c) => VOWELS.map((v) => c + v));

// ---------------------------------------------------------------------------
// BFO 顶层本体（ISO/IEC 21838-2）子类型格
// 只收录本实现用到的节点；parent = null 表示根。
// ---------------------------------------------------------------------------
export const BFO = {
  Entity: { parent: null, zh: '实体' },
  Continuant: { parent: 'Entity', zh: '持续体' },
  Occurrent: { parent: 'Entity', zh: '发生体' },

  IndependentContinuant: { parent: 'Continuant', zh: '独立持续体' },
  SpecificallyDependentContinuant: { parent: 'Continuant', zh: '特定依赖持续体' },
  GenericallyDependentContinuant: { parent: 'Continuant', zh: '一般依赖持续体' },

  MaterialEntity: { parent: 'IndependentContinuant', zh: '物质实体' },
  Object: { parent: 'MaterialEntity', zh: '对象' },
  ObjectAggregate: { parent: 'MaterialEntity', zh: '对象聚合' },
  FiatObjectPart: { parent: 'MaterialEntity', zh: '法定对象部分' },
  Site: { parent: 'IndependentContinuant', zh: '场所' },

  Quality: { parent: 'SpecificallyDependentContinuant', zh: '性质' },
  Disposition: { parent: 'SpecificallyDependentContinuant', zh: '倾向' },
  Role: { parent: 'SpecificallyDependentContinuant', zh: '角色' },
  Function: { parent: 'SpecificallyDependentContinuant', zh: '功能' },

  Process: { parent: 'Occurrent', zh: '过程' },
  ProcessBoundary: { parent: 'Occurrent', zh: '过程边界' },
  TemporalRegion: { parent: 'Occurrent', zh: '时间区域' },
  SpatiotemporalRegion: { parent: 'Occurrent', zh: '时空区域' },

  SpatialRegion: { parent: 'Entity', zh: '空间区域' },
};

// ---------------------------------------------------------------------------
// NSM 65 原语（S3a 的语义锚点）
// 61 个经典核心 + 拆分组变体（OTHER/ELSE/ANOTHER、MUCH/MANY、LITTLE/FEW）= 65
// 经典清单依据 Goddard & Wierzbicka 的 semantic primes 表
// ---------------------------------------------------------------------------
const NSM_GROUPS = [
  ['substantive', [
    ['I', '我'], ['YOU', '你'], ['SOMEONE', '某人'], ['PEOPLE', '人们'],
    ['SOMETHING', '某物'], ['BODY', '身体'],
  ]],
  ['determiner', [
    ['THIS', '这个'], ['THE_SAME', '相同'], ['OTHER', '其他'],
    ['ELSE', '别的'], ['ANOTHER', '另一个'],
  ]],
  ['quantifier', [
    ['ONE', '一'], ['TWO', '二'], ['SOME', '一些'], ['ALL', '全部'],
    ['MUCH', '多（量）'], ['MANY', '多（数）'], ['LITTLE', '少（量）'], ['FEW', '少（数）'],
  ]],
  ['evaluator', [['GOOD', '好'], ['BAD', '坏']]],
  ['descriptor', [['BIG', '大'], ['SMALL', '小']]],
  ['mental', [
    ['THINK', '想'], ['KNOW', '知道'], ['WANT', '想要'], ['DONT_WANT', '不想要'],
    ['FEEL', '感觉'], ['SEE', '看'], ['HEAR', '听'],
  ]],
  ['speech', [['SAY', '说'], ['WORDS', '词'], ['TRUE', '真']]],
  ['action', [['DO', '做'], ['HAPPEN', '发生'], ['MOVE', '移动']]],
  ['existence', [['EXIST', '存在'], ['HAVE', '有']]],
  ['life', [['LIVE', '活'], ['DIE', '死']]],
  ['time', [
    ['TIME', '时间'], ['NOW', '现在'], ['BEFORE', '之前'], ['AFTER', '之后'],
    ['A_LONG_TIME', '很久'], ['A_SHORT_TIME', '很短'], ['FOR_SOME_TIME', '一段时间'],
    ['MOMENT', '片刻'],
  ]],
  ['space', [
    ['PLACE', '地方'], ['HERE', '这里'], ['ABOVE', '上'], ['BELOW', '下'],
    ['FAR', '远'], ['NEAR', '近'], ['SIDE', '侧'], ['INSIDE', '内'], ['TOUCH', '接触'],
  ]],
  ['logical', [['NOT', '不'], ['MAYBE', '也许'], ['CAN', '能'], ['BECAUSE', '因为'], ['IF', '如果']]],
  ['intensifier', [['VERY', '很'], ['MORE', '更']]],
  ['similarity', [['LIKE', '像']]],
];

/** 65 条：{ id, nsmId (1-based), zh, category } */
export const NSM_PRIMITIVES = NSM_GROUPS.flatMap(([category, items]) =>
  items.map(([id, zh]) => ({ id, zh, category })),
).map((p, i) => ({ ...p, nsmId: i + 1 }));

export const NSM_BY_ID = Object.fromEntries(NSM_PRIMITIVES.map((p) => [p.id, p]));
export const NSM_COUNT = NSM_PRIMITIVES.length; // 65

// ---------------------------------------------------------------------------
// S3b：25 个修饰标记 / 组合构式（带类型签名）
//   inputTypes: 参与合一的输入类型序列（BFO 节点名或 'Any'）
//   outputType: 合一成功后的输出类型
//   arity:      需要的输入个数
// 文档明文列出的语义：工具/手段、施事性、状态/结果、使役、被动、集合化、抽象化
// 其余 18 项已由 data/construction-axioms.json 公理化（source: axiomatized）
// ---------------------------------------------------------------------------
export const S3B_CONSTRUCTIONS = [
  { index: 0,  id: 'INSTRUMENT',  zh: '工具/手段',   en: 'instrument',   arity: 2, inputTypes: ['Occurrent', 'Object'], outputType: 'Occurrent', source: 'frozen' },
  { index: 1,  id: 'AGENTIVE',    zh: '施事性',      en: 'agentive',     arity: 2, inputTypes: ['Occurrent', 'Object'], outputType: 'Object',    source: 'frozen' },
  { index: 2,  id: 'RESULT',      zh: '状态/结果',   en: 'result-state', arity: 2, inputTypes: ['Occurrent', 'Quality'], outputType: 'Quality',  source: 'frozen' },
  { index: 3,  id: 'CAUSATIVE',   zh: '使役',        en: 'causative',    arity: 2, inputTypes: ['Object', 'Occurrent'], outputType: 'Occurrent', source: 'frozen' },
  { index: 4,  id: 'PASSIVE',     zh: '被动',        en: 'passive',      arity: 1, inputTypes: ['Occurrent'], outputType: 'Occurrent', source: 'frozen' },
  { index: 5,  id: 'COLLECTIVE',  zh: '集合化',      en: 'collective',   arity: 1, inputTypes: ['Object'], outputType: 'ObjectAggregate', source: 'frozen' },
  { index: 6,  id: 'ABSTRACTIVE', zh: '抽象化',      en: 'abstractive',  arity: 1, inputTypes: ['Any'], outputType: 'GenericallyDependentContinuant', source: 'frozen' },
  { index: 7,  id: 'CAUSAL',      zh: '因果',        en: 'causal',       arity: 2, inputTypes: ['Occurrent', 'Occurrent'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 8,  id: 'TEMPORAL',    zh: '时间',        en: 'temporal',     arity: 2, inputTypes: ['Any', 'TemporalRegion'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 9,  id: 'COMPARATIVE', zh: '比较',        en: 'comparative',  arity: 2, inputTypes: ['Quality', 'Quality'], outputType: 'Quality', source: 'axiomatized' },
  { index: 10, id: 'CONDITIONAL', zh: '条件',        en: 'conditional',  arity: 2, inputTypes: ['Any', 'Any'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 11, id: 'LOCATIVE',    zh: '地点',        en: 'locative',     arity: 2, inputTypes: ['Any', 'SpatialRegion'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 12, id: 'PURPOSIVE',   zh: '目的',        en: 'purposive',    arity: 2, inputTypes: ['Occurrent', 'Occurrent'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 13, id: 'BENEFACTIVE', zh: '受益',        en: 'benefactive',  arity: 2, inputTypes: ['Occurrent', 'Object'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 14, id: 'NEGATIVE',    zh: '否定',        en: 'negative',     arity: 1, inputTypes: ['Any'], outputType: 'Any', source: 'axiomatized' },
  { index: 15, id: 'ITERATIVE',   zh: '反复',        en: 'iterative',    arity: 1, inputTypes: ['Occurrent'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 16, id: 'INCEPTIVE',   zh: '起始',        en: 'inceptive',    arity: 1, inputTypes: ['Occurrent'], outputType: 'Process', source: 'axiomatized' },
  { index: 17, id: 'COMPLETIVE',  zh: '完成',        en: 'completive',   arity: 1, inputTypes: ['Occurrent'], outputType: 'ProcessBoundary', source: 'axiomatized' },
  { index: 18, id: 'CONTINUATIVE',zh: '持续',        en: 'continuative', arity: 1, inputTypes: ['Occurrent'], outputType: 'Process', source: 'axiomatized' },
  { index: 19, id: 'ABILITATIVE', zh: '可能',        en: 'abilitative',  arity: 1, inputTypes: ['Occurrent'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 20, id: 'DEONTIC',     zh: '义务',        en: 'deontic',      arity: 1, inputTypes: ['Occurrent'], outputType: 'Occurrent', source: 'axiomatized' },
  { index: 21, id: 'INTERROGATIVE',zh: '疑问',       en: 'interrogative',arity: 1, inputTypes: ['Any'], outputType: 'Any', source: 'axiomatized' },
  { index: 22, id: 'DEGREE',      zh: '程度',        en: 'degree',       arity: 2, inputTypes: ['Quality', 'Quality'], outputType: 'Quality', source: 'axiomatized' },
  { index: 23, id: 'PARTITIVE',   zh: '部分',        en: 'partitive',    arity: 2, inputTypes: ['Object', 'Object'], outputType: 'FiatObjectPart', source: 'axiomatized' },
  { index: 24, id: 'EQUATIVE',    zh: '等同',        en: 'equative',     arity: 2, inputTypes: ['Any', 'Any'], outputType: 'Quality', source: 'axiomatized' },
];

export const S3B_BY_INDEX = Object.fromEntries(S3B_CONSTRUCTIONS.map((c) => [c.index, c]));
export const S3B_BY_ID = Object.fromEntries(S3B_CONSTRUCTIONS.map((c) => [c.id, c]));

// 一致性断言（模块加载即失败，防止契约被悄悄改坏）
if (S1.length !== 45) throw new Error(`S1 必须 45 项，实为 ${S1.length}`);
if (NSM_PRIMITIVES.length !== 65) throw new Error(`NSM 必须 65 项，实为 ${NSM_PRIMITIVES.length}`);
if (S3B_CONSTRUCTIONS.length !== 25) throw new Error(`S3b 必须 25 项，实为 ${S3B_CONSTRUCTIONS.length}`);
if (S3B_CONSTRUCTIONS.some((c, i) => c.index !== i)) throw new Error('S3b index 必须 0..24 连续');
if (SYLLABLES.length !== 28) throw new Error(`音节必须 28 项，实为 ${SYLLABLES.length}`);
if (READING_ORDER.length !== 9) throw new Error('9 格读取顺序必须 9 项');
