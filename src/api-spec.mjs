// api-spec.mjs —— 字义服务的接口契约唯一来源
//
// server.mjs 的 / 帮助文本与 docs/api/index.html 都从这里生成，
// 避免「代码改了文档没改」。新增端点只改这一处。

export const SERVICE = {
  name: 'diwen-char-service',
  title: '迪文字义服务（L0 字义层）',
  description:
    '把 L0 字义层的四张档（释义 / 义类 / 构形 / 六书）暴露为 HTTP 接口，供外部按字查询与按轴检索。' +
    '默认只绑 127.0.0.1，不对外网暴露。义阙字只返回字形档与古籍页码，不回退成猜测（semanticApproval=false）。',
  disclaimer:
    '释义覆盖率是古籍事实；语义锚点=释义∪部首义类，不等于释义。义类一致率 78.30% [75.89, 80.70]，' +
    '构形描述实测准确率与六书准确率各自单列在响应的 reliability 字段里——三者都不是释义，不能当结论用。',
};

// 响应契约版本。每个 JSON 响应体的第一个字段就是它，响应头另有 x-schema-version。
//
// 递增规则（只有破坏性变更才动主版本）：
//   +1 主版本：删字段 / 改字段类型 / 改字段语义（同名不同义）
//   次版本：新增可选字段、新增可选参数（客户端忽略未知字段即可继续工作）
//   修订号：修文档错误、修实现与契约不一致（响应形状不变）
// 也就是说，只要客户端忽略未知字段并按主版本兜底，字段演进不会突然打断它们。
// 冻结的字段形状由 tests/api-snapshot.mjs 把关，改了形状必须同步 tests/snapshots/。
//
// 1.0.0 → 1.1.0：/find 的 groupBy 响应新增 sample（每组例字个数）与每组可选的 sample 数组。
// 1.1.0 → 1.2.0：/find 新增 sort 参数与响应里的 sort 回显；同轴参数支持逗号分隔多值（或）。
// 1.2.0 → 1.3.0：/find 新增 fields= 行投影、after= 排序键游标（与 offset 互斥），
//                响应新增 nextCursor（游标模式下 nextOffset 为 null）。可选参数与可选字段 = 次版本。
// 1.3.0 → 1.4.0：nextCursor 的字形段从原字改为 U+XXXX 码位（纯 ASCII）——游标要塞进
//                x-next-cursor 响应头，而响应头含中文会直接抛 ERR_INVALID_CHAR。
//                解析端同时接受旧的原字形形式，8.18.0 发出的游标仍可继续用。
export const SCHEMA_VERSION = '1.6.0';

export const SCHEMA_POLICY =
  '响应体恒带 schemaVersion（含错误响应）。新增字段递增次版本，删字段或改类型递增主版本；' +
  '客户端应忽略未知字段，并在主版本不匹配时显式报错而不是猜。';

// 响应字段自述（/schema 端点与文档共用）。
//
// 为什么手写而不是从响应里推断：字段的类型不能从一次响应里看出来——`composition`
// 在「水」上是 null，在「江」上是对象；`meaning` 在有义字上是字符串、义阙字上是 null。
// 从单次响应推断只会得到 `null` 这种假类型。所以类型手写，测试再用实测形状快照
// 反过来核对「实际观测到的类型必须落在声明的联合类型里」。两边互相钉住。
//
// type 记法：`string` / `number` / `boolean` / `object` / `array`，`|` 表示可空或多种。
// 键的查法：先精确路径，再「命名空间.字段」，最后只按字段名。命名空间是数据里真实存在的
// 那一层（main / extension / cache / chars[] / groups[] …），不是随手造的别名。
export const RESPONSE_FIELDS = {
  // ── 通用 ──
  schemaVersion: { type: 'string', desc: '响应契约版本。字段增删类型变化都体现在这里' },
  error: { type: 'string', desc: '错误说明；只在 4xx 响应里出现' },
  available: { type: 'array', desc: '该接口可接受的取值/参数清单，便于调用方自纠' },
  see: { type: 'string', desc: '404 时给出的入口路径' },
  note: { type: 'string', desc: '口径说明（覆盖率是古籍事实、语义锚点不等于释义等）' },

  // ── /health ──
  ok: { type: 'boolean', desc: '探活结果，恒为 true' },
  service: { type: 'string', desc: '服务标识' },
  l0Chars: { type: 'number', desc: '字级基规模（Unihan 收字）' },
  charMeanings: { type: 'number', desc: '释义表规模（主表 + 扩展档）' },
  semanticApproval: { type: 'boolean', desc: '恒为 false：机械共识不等于语义批准' },
  cache: { type: 'object', desc: '进程内 LRU 的实时计数' },
  findIndex: { type: 'object', desc: '检索倒排索引的状态（懒建，首次 /find 才建）' },
  compositions: { type: 'object', desc: '构形描述的覆盖与置信分布' },
  liushu: { type: 'object', desc: '六书判定的两轨对照' },
  'liushu.resolvedFrom': { type: 'object', desc: '冲突消解时各轨道被采纳的次数' },
  'liushu.resolvedFrom.shuowen': { type: 'number', desc: '冲突时采纳「说文直读」的次数' },
  'liushu.resolvedFrom.structural': { type: 'number', desc: '冲突时采纳「结构规则」的次数' },
  'liushu.resolvedFrom.composition': { type: 'number', desc: '冲突时采纳「构形描述」的次数' },
  semanticAnchor: { type: 'object', desc: '语义锚点（释义 ∪ 部首义类）的覆盖统计' },
  'cache.entries': { type: 'number', desc: '当前缓存条目数' },
  'cache.bytes': { type: 'number', desc: '当前缓存占用字节' },
  'cache.hits': { type: 'number', desc: '累计命中次数' },
  'cache.misses': { type: 'number', desc: '累计回源次数' },
  'cache.evictions': { type: 'number', desc: '累计淘汰次数' },
  'cache.hitRate': { type: 'number', desc: '命中率（0–1）' },
  'cache.maxEntries': { type: 'number', desc: '条目上限' },
  'cache.maxBytes': { type: 'number', desc: '字节上限' },
  'findIndex.built': { type: 'boolean', desc: '检索倒排索引是否已建（懒建：首次 /find 才建）' },
  'findIndex.buildMs': { type: 'number', mayBeAbsent: true, desc: '建表耗时；索引未建时不出现' },
  'findIndex.records': { type: 'number', desc: '索引覆盖的记录数' },
  'findIndex.classKeys': { type: 'number', desc: '义类桶个数（该轴有多少个不同取值）' },
  'findIndex.radicalKeys': { type: 'number', desc: '部首桶个数' },
  'findIndex.phoneticKeys': { type: 'number', desc: '声旁桶个数' },
  'findIndex.compositionKeys': { type: 'number', desc: '构形形旁桶个数' },
  'findIndex.liushuKeys': { type: 'number', desc: '六书类型桶个数' },
  'findIndex.gapChars': { type: 'number', desc: '义阙字条数（该桶的规模）' },
  'findIndex.meaningChars': { type: 'number', desc: '有释义字条数' },
  'findIndex.mainChars': { type: 'number', desc: '主表条数' },
  'findIndex.extChars': { type: 'number', desc: '扩展档条数' },

  // ── /stats ──
  main: { type: 'object', desc: '主表口径（基本区 + 扩展A）' },
  extension: { type: 'object', desc: '扩展档口径（扩B 及以后），与主表分开报，不合并' },
  'main.total': { type: 'number', desc: '该范围内的字数' },
  'extension.total': { type: 'number', desc: '该范围内的字数' },
  'main.coverageByMeaning': { type: 'number', desc: '该范围内有释义的比例（0–1）' },
  'extension.coverageByMeaning': { type: 'number', desc: '该范围内有释义的比例（0–1）' },
  // round268：数据质量披露（since 1.5.0）——「缺证据」状态对外可查
  dataQuality: { type: 'object', since: '1.5.0', desc: '数据质量披露（诚实口径的对外可查面，恒随数据实测计算）' },
  'dataQuality.unihanKdefOnGaps': { type: 'object', since: '1.5.0', desc: 'Unihan kDefinition 英文注对义阙字的覆盖披露' },
  'dataQuality.unihanKdefOnGaps.covered': { type: 'number', since: '1.5.0', desc: '义阙字中带 kDefinition 英文注的字数' },
  'dataQuality.unihanKdefOnGaps.total': { type: 'number', since: '1.5.0', desc: '义阙字总数（义阙判据 = isGapSource，全仓库单源）' },
  'dataQuality.unihanKdefOnGaps.note': { type: 'string', since: '1.5.0', desc: '口径说明：英文注不是中文辞书释义，不计入释义覆盖率（缺证据状态披露）' },
  // round273 P2：Merkle 收据（哈希链包含证明）
  merkle: { type: 'object', since: '1.6.0', desc: 'Merkle 根与工件可用性（/merkle）' },
  'merkle.available': { type: 'boolean', since: '1.6.0', desc: '工件是否可用（npm 包内 data.enc 只装 .json，故为 false）' },
  'merkle.algo': { type: 'string', since: '1.6.0', desc: '哈希算法（sha256）' },
  'merkle.construction': { type: 'string', since: '1.6.0', desc: '树构造（RFC6962 式域分隔）' },
  'merkle.leafCount': { type: 'number', since: '1.6.0', desc: '叶子数（= 概念数）' },
  'merkle.capacity': { type: 'number', since: '1.6.0', desc: '补齐后的容量（2 的幂）' },
  'merkle.height': { type: 'number', since: '1.6.0', desc: '树高（收据路径长度）' },
  'merkle.rootHash': { type: 'string', since: '1.6.0', desc: '根哈希（hex）' },
  'merkle.source': { type: 'string', since: '1.6.0', desc: '叶序来源文件' },
  'merkle.builtAt': { type: 'string', since: '1.6.0', desc: '构建时间（ISO8601）' },
  'merkle.reason': { type: 'string', since: '1.6.0', desc: '不可用原因（available=false 时）' },
  conceptId: { type: 'number', since: '1.6.0', desc: '概念 ID（/receipt/{id}）' },
  index: { type: 'number', since: '1.6.0', desc: '该概念在 Merkle 叶序中的下标（= conceptId − 1）' },
  leafCount: { type: 'number', since: '1.6.0', desc: '叶子总数' },
  height: { type: 'number', since: '1.6.0', desc: '树高（= 路径长度）' },
  rootHash: { type: 'string', since: '1.6.0', desc: '根哈希（hex）' },
  path: { type: 'array', since: '1.6.0', desc: '兄弟哈希链（hex，自底向上），长度 = height' },
  verify: { type: 'string', since: '1.6.0', desc: '验证调用说明（verifyProof 用法）' },
  // round273 P8：非标量一致性向量（硬失败不可补偿）
  conformance: { type: 'object', since: '1.6.0', desc: '一致性向量（带硬失败；不是分数）' },
  'conformance.allHardPass': { type: 'boolean', since: '1.6.0', desc: '全部硬检查通过（任一 false 即 false）' },
  'conformance.checks': { type: 'array', since: '1.6.0', desc: '硬检查列表' },
  'conformance.checks[].id': { type: 'string', since: '1.6.0', desc: '硬检查标识' },
  'conformance.checks[].ok': { type: 'boolean', since: '1.6.0', desc: '该项是否通过' },
  'conformance.checks[].detail': { type: 'string', since: '1.6.0', desc: '判据说明' },
  'conformance.informational': { type: 'array', since: '1.6.0', desc: '参考量（不参与硬判定，禁止用于补偿）' },
  'conformance.informational[].id': { type: 'string', since: '1.6.0', desc: '参考量标识' },
  'conformance.informational[].ok': { type: 'boolean', mayBeAbsent: true, since: '1.6.0', desc: '参考量状态（部分条目无此键）' },
  'conformance.informational[].value': { type: 'number', mayBeAbsent: true, since: '1.6.0', desc: '参考量取值（部分条目无此键）' },
  'conformance.informational[].detail': { type: 'string', since: '1.6.0', desc: '参考量说明' },
  'conformance.note': { type: 'string', since: '1.6.0', desc: '口径说明：硬失败不可被软指标补偿' },
  'semanticAnchor.anchorRate': { type: 'number', desc: '语义锚点覆盖率（释义 ∪ 部首义类）' },
  'semanticAnchor.anchored': { type: 'number', desc: '有锚点的字数' },
  'semanticAnchor.withClass': { type: 'number', desc: '有义类的字数' },
  'semanticAnchor.noRadical': { type: 'number', desc: '既无释义也无部首义类的字数' },
  'compositions.total': { type: 'number', desc: '参与构形描述统计的字数' },
  'compositions.coverage': { type: 'number', desc: '构形描述覆盖率（0–1）' },
  'compositions.high': { type: 'number', desc: '高置信构形描述条数' },
  'compositions.medium': { type: 'number', desc: '中置信构形描述条数' },
  'compositions.noCandidate': { type: 'number', desc: '无候选构件的字数' },
  'compositions.skippedLowConfidence': { type: 'number', desc: '因低置信被跳过的字数' },
  'compositions.skippedPhoneticIsRadical': { type: 'number', desc: '声旁即部首而被跳过的字数' },
  'liushu.agreed': { type: 'number', desc: '两轨一致的六书判定数' },
  'liushu.conflicts': { type: 'number', desc: '两轨冲突数（冲突时以 liushuFinal 为准）' },

  // ── /char ──
  char: { type: 'string', desc: '该字的字符本身' },
  cp: { type: 'string', desc: '码位，形如 U+6C34' },
  scope: { type: 'string', enum: ['main', 'ext', 'extension', 'l0-only', 'unknown'], desc: '该字来自主表 (main) 还是扩展档 (ext / extension)；只在字级基里有记录时为 l0-only' },
  form: { type: 'object', desc: '字形档：部首、笔画、读音、六书' },
  'form.radical': { type: 'string', desc: '康熙部首' },
  'form.strokes': { type: 'number', desc: '笔画数' },
  'form.pinyin': { type: 'string', desc: '拼音（带声调数字）' },
  'form.liushu_v6': { type: 'string', desc: '六书（v6 口径，历史字段，保留兼容）' },
  meaning: { type: 'string', nullable: true, desc: '释义原文；义阙字恒为 null，绝不回退成猜测' },
  meaningSource: { type: 'string', desc: '释义来源层（shuowen / kangxi / 集韻 …）' },
  gap: { type: 'boolean', desc: '是否义阙（古籍只记读音未给训释）' },
  gapNote: { type: 'string', nullable: true, desc: '义阙时给的可查证说明' },
  grounding: { type: 'string', enum: ['MEANING_GROUNDED', 'MEANING_UNGROUNDED', 'STRUCTURAL_ONLY'], desc: '字义接地状态：释义触及原语 / 释义未触及原语 / 只有字形档（义阙）' },
  primitives: { type: 'array', desc: '释义中触及的 NSM 原语' },
  semanticClass: { type: 'object', nullable: true, desc: '语义锚点：由部首推出的义类（不是释义）' },
  'semanticClass.class': { type: 'string', desc: '义类名（17 类之一）' },
  'semanticClass.radical': { type: 'string', desc: '推出该义类的部首' },
  'semanticClass.radicalMeaning': { type: 'string', desc: '部首义的原文' },
  'semanticClass.radicalSource': { type: 'string', desc: '部首义的出处' },
  ids: { type: 'object', nullable: true, desc: 'IDS 构形分解（客观字形事实）' },
  'ids.primary': { type: 'string', desc: 'IDS 主分解式' },
  'ids.structure': { type: 'string', nullable: true, desc: '结构描述（IDS 主分解式已含结构时可能为 null）' },
  'ids.components': { type: 'array', desc: '构件字符列表' },
  'ids.radicalInComponents': { type: 'boolean', desc: '部首是否出现在构件里（义类证据）' },
  composition: { type: 'object', nullable: true, desc: '构形描述（从 X，Y声），带实测准确率' },
  'composition.text': { type: 'string', desc: '构形描述正文，如「从丨，人声」' },
  'composition.radical': { type: 'string', desc: '描述里用到的形旁字' },
  'composition.phonetic': { type: 'string', desc: '描述里用到的声旁字' },
  'composition.confidence': { type: 'string', enum: ['high', 'medium', 'low'], desc: '描述的置信档' },
  'composition.measuredAccuracy': { type: 'number', desc: '该置信档的实测准确率' },
  liushuClass: { type: 'object', nullable: true, desc: '六书判定（结构规则层），带来源与实测准确率' },
  'liushuClass.type': { type: 'string', enum: ['形声', '会意', '象形', '指事', '转注', '假借'], desc: '六书类型（当前数据里出现的是形声/会意/象形/指事）' },
  'liushuClass.source': { type: 'string', enum: ['structural-rule-v3', 'shuowen-marker'], desc: '判定来源层：结构规则推断 / 说文直接标注' },
  'liushuClass.confidence': { type: 'string', enum: ['high', 'medium', 'low'], desc: '置信档' },
  'liushuClass.measuredAccuracy': { type: 'number', desc: '该来源层的实测准确率' },
  'liushuClass.reason': { type: 'string', desc: '判定理由' },
  phoneticCandidate: { type: 'object', nullable: true, desc: '声旁候选，带方法与实测精确率' },
  'phoneticCandidate.char': { type: 'string', desc: '声旁候选字' },
  'phoneticCandidate.method': { type: 'string', enum: ['phonetic-series', 'pinyin-identical', 'series+pinyin'], desc: '推断方法：声旁系列 / 同音 / 两者结合' },
  'phoneticCandidate.confidence': { type: 'string', enum: ['high', 'medium', 'low'], desc: '置信档' },
  'phoneticCandidate.measuredPrecision': { type: 'number', desc: '该方法的实测精确率' },
  refs: { type: 'object', desc: '古籍页码引用，义阙字也照样给，供自己去查原书' },
  'refs.kangxi': { type: 'string', desc: '康熙字典卷次·部首' },
  'refs.kangxiPath': { type: 'string', nullable: true, desc: '康熙字典条目路径' },
  'refs.hanyuDazidian': { type: 'string', desc: '汉语大字典页码' },
  reliability: { type: 'object', desc: '三张推断档各自的实测准确率——都不是释义' },
  'reliability.semanticClassAccuracy': { type: 'number', desc: '义类一致率' },
  'reliability.compositionAccuracy': { type: 'number', nullable: true, desc: '构形描述准确率' },
  'reliability.liushuAccuracy': { type: 'number', nullable: true, desc: '六书准确率' },
  'reliability.note': { type: 'string', desc: '口径提醒：三者都不是释义，不可当结论' },

  // ── /find 行 ──
  chars: { type: 'array', desc: '命中的字档案（slim 视图，列定义与 CLI 导出共用）' },
  'chars[].char': { type: 'string', desc: '单字' },
  'chars[].cp': { type: 'string', desc: '码位' },
  'chars[].radical': { type: 'string', nullable: true, desc: '部首' },
  'chars[].strokes': { type: 'number', nullable: true, desc: '笔画数（排序键）' },
  'chars[].pinyin': { type: 'string', nullable: true, desc: '拼音' },
  'chars[].meaning': { type: 'string', nullable: true, desc: '释义；义阙字恒为 null' },
  'chars[].meaningSource': { type: 'string', desc: '释义来源层' },
  'chars[].gap': { type: 'boolean', desc: '是否义阙' },
  'chars[].semanticClass': { type: 'object', nullable: true, desc: '语义锚点（部首义类）' },
  'chars[].ids': { type: 'object', nullable: true, desc: 'IDS 构形分解' },
  'chars[].composition': { type: 'object', nullable: true, desc: '构形描述' },
  'chars[].liushu': { type: 'object', nullable: true, desc: '六书判定（结构规则层）' },
  'chars[].liushu.type': { type: 'string', enum: ['形声', '会意', '象形', '指事', '转注', '假借'], desc: '六书类型' },
  'chars[].liushu.source': { type: 'string', enum: ['structural-rule-v3', 'shuowen-marker'], desc: '判定来源层' },
  'chars[].liushu.confidence': { type: 'string', enum: ['high', 'medium', 'low'], desc: '置信档' },
  'chars[].liushu.measuredAccuracy': { type: 'number', desc: '该来源层的实测准确率' },
  'chars[].liushu.reason': { type: 'string', desc: '判定理由' },
  'chars[].liushuFinal': { type: 'object', nullable: true, desc: '六书定论（两轨冲突消解后）' },
  'chars[].liushuFinal.type': { type: 'string', enum: ['形声', '会意', '象形', '指事', '转注', '假借'], desc: '消解后的六书类型' },
  'chars[].liushuFinal.from': { type: 'string', enum: ['structural', 'composition', 'shuowen'], desc: '定论采纳自哪条轨道：结构规则 / 构形描述 / 说文直读' },
  'chars[].phoneticCandidate': { type: 'object', nullable: true, desc: '声旁候选' },
  'chars[].kangxiRef': { type: 'string', nullable: true, desc: '康熙字典卷次·部首' },
  'chars[].hanyuDazidianRef': { type: 'string', nullable: true, desc: '汉语大字典页码' },

  // ── /find 分页与聚合 ──
  total: { type: 'number', desc: '命中总数（不随 limit 变化）' },
  offset: { type: 'number', desc: '本页起始游标' },
  limit: { type: 'number', nullable: true, desc: '本页条数上限；导出格式未给 limit 时为 null（表示全部）' },
  returned: { type: 'number', desc: '本页实际返回条数' },
  hasMore: { type: 'boolean', desc: '是否还有下一页' },
  nextOffset: { type: 'number', nullable: true, desc: '行号游标：下一页的 offset；没有下一页、或正在用 after 游标时为 null' },
  nextCursor: { type: 'string', nullable: true, since: '1.3.0', desc: '排序键游标：传回 after 即可取下一页；没有下一页时为 null。形如 strokes|4|U+6C34（字形段是码位，保证能放进响应头），前缀锁定排序键' },
  // 同名两义，故合并成一条并写清两种含义：/find 的投影回显（给了 fields 参数才出现），
  // 与 /schema 的响应字段表。为一个名字造端点级查找机制不值当，这里写明即可。
  fields: {
    type: 'array', mayBeAbsent: true, since: '1.3.0',
    desc: '在 /find 是本次投影请求的行键（给了 fields 参数才出现，顺序即响应里的键顺序）；在 /schema 是响应字段表（每项含 path/type/since/usedIn/description）',
  },
  filters: { type: 'object', desc: '服务端实际生效的筛选条件（规范化之后）' },
  // 轴的筛选回显：单值回字符串、多值回数组（同轴「或」）。这种「一个字段两种形态」
  // 不写成 type: 'string|array' —— 那会让客户端又得去 split('|')，正是这轮要消掉的东西。
  // 改成类型 + 一个布尔位，语义一样但可解析。
  'filters.class': { type: 'string', mayBeArray: true, desc: '按义类筛选；多值时是数组（同轴「或」）' },
  'filters.radical': { type: 'string', mayBeArray: true, desc: '按部首筛选；多值时是数组' },
  'filters.liushuSource': { type: 'string', mayBeArray: true, desc: '按六书来源层筛选；多值时是数组' },
  'filters.scope': { type: 'string', enum: ['main', 'ext', 'all'], desc: '限定主表或扩展档' },
  'filters.gap': { type: 'boolean', desc: '只看义阙字' },
  groupBy: { type: 'string', enum: ['class', 'radical', 'phonetic', 'compositionFrom', 'liushu', 'liushuSource', 'scope', 'gap'], desc: '本次聚合用的轴；只在聚合响应里出现' },
  sample: { type: 'number', since: '1.1.0', desc: '每组例字个数；0 表示不带例字' },
  sort: { type: 'string', since: '1.2.0', enum: ['strokes', 'char', 'cp', 'meaning-first'], desc: '本次使用的排序键（回显请求值，默认 strokes）' },
  groups: { type: 'array', desc: '聚合结果：每组一条 { value, count, sample? }' },
  'groups[].value': { type: 'string', nullable: true, desc: '该组的取值；字段缺失的字归入 null 组，永远排在最后' },
  'groups[].count': { type: 'number', desc: '该组命中数' },
  'groups[].sample': { type: 'array', mayBeAbsent: true, since: '1.1.0', desc: '该组例字（只在 sample>0 时出现）' },

  // ── /schema 自述结构（schema 描述 schema，到这里就闭包了）──
  endpoints: { type: 'array', desc: '端点清单' },
  'endpoints[].method': { type: 'string', enum: ['GET'], desc: 'HTTP 方法（本服务只提供读接口）' },
  'endpoints[].path': { type: 'string', desc: '路径模板，{汉字} 表示占位' },
  'endpoints[].summary': { type: 'string', desc: '一句话说明' },
  'endpoints[].params': { type: 'array', desc: '该端点的参数清单' },
  'endpoints[].snapshots': { type: 'array', desc: '覆盖该端点的形状快照 id' },
  'params[].name': { type: 'string', desc: '参数名' },
  'params[].in': { type: 'string', enum: ['path', 'query'], desc: '参数位置' },
  'params[].type': { type: 'string', enum: ['string', 'int', 'bool', 'enum'], desc: '参数类型' },
  'params[].required': { type: 'boolean', desc: '是否必填' },
  'params[].description': { type: 'string', desc: '参数说明' },
  'params[].enum': { type: 'array', mayBeAbsent: true, desc: '枚举取值（仅 type=enum 时出现）' },
  'fields[].path': { type: 'string', desc: '字段路径，嵌套用点号，数组用 []' },
  'fields[].type': { type: 'string', desc: '声明类型（null 不混在这里，见 nullable）' },
  'fields[].nullable': { type: 'boolean', mayBeAbsent: true, desc: '该字段可能为 null（只有可空字段才出现这个键）' },
  'fields[].mayBeAbsent': { type: 'boolean', mayBeAbsent: true, desc: '该键在某些响应里可能整个不出现（与「出现但为 null」是两件事）' },
  'fields[].mayBeArray': { type: 'boolean', mayBeAbsent: true, desc: '该字段单值是字符串、多值（同轴「或」）时是数组' },
  'fields[].since': { type: 'string', desc: '该字段首次出现在哪个 schemaVersion（1.0.0 表示初版即有，含未单列的历史字段）' },
  'fields[].enum': { type: 'array', mayBeAbsent: true, desc: '闭集取值（只有枚举字段才出现这个键）' },
  'fields[].usedIn': {
    type: 'array',
    desc: '实测快照观测到该字段的端点路径模板清单（与 endpoints[].path 同键，可直接联查）；是下界——未被快照覆盖的端点也可能返回该字段。空数组表示只出现在无法归属端点的响应里（如未知路径的 404 体）。客户端可按它把平铺字段表分组到各端点',
  },
  'fields[].description': { type: 'string', desc: '字段含义' },

  // ── /schema 的行键↔导出列映射（fields= 与 columns= 是两套键，这里给换算表）──
  exportColumns: {
    type: 'object',
    desc: '「行键 → 导出列」换算表：/find 的 fields= 用 JSON 行键，columns= 用导出列名（可能取嵌套值，如 class ← semanticClass.class）。想要「JSON 里要 meaning、semanticClass，导出对应 meaning、class 两列」的客户端查这里换算，不用猜嵌套路径',
  },
  'exportColumns.note': { type: 'string', desc: '换算说明' },
  'exportColumns.columns': { type: 'array', desc: '导出列清单（顺序即导出表头列序，与 columns= 的可用取值一致）' },
  'exportColumns.columns[].key': { type: 'string', desc: '导出列名（columns= 参数的取值）' },
  'exportColumns.columns[].label': { type: 'string', desc: '导出表头的中文列名' },
  'exportColumns.columns[].from': { type: 'string', desc: '该列的取值来源：JSON 行里的点路径（如 semanticClass.class）' },
  'exportColumns.rowToColumns': { type: 'array', desc: '反向映射：每个 JSON 行键（fields= 的取值）对应哪些导出列；空数组表示该行键没有导出列' },
  'exportColumns.rowToColumns[].rowKey': { type: 'string', desc: 'JSON 行键（fields= 参数的取值）' },
  'exportColumns.rowToColumns[].columns': { type: 'array', desc: '该行键对应的导出列名列表（可能多个，如 liushu → liushuClass,liushuSource）' },
};

// type: 'string' | 'int' | 'bool' | 'enum'
export const ENDPOINTS = [
  {
    method: 'GET',
    path: '/',
    summary: '接口说明（纯文本）',
    description: '返回本服务的端点清单。',
    params: [],
    responseType: 'text/plain',
    example: '/',
  },
  {
    method: 'GET',
    path: '/health',
    summary: '健康检查 + 数据版本',
    description: '探活与口径确认。l0Chars 是字级基规模，charMeanings 是释义表规模（主表+扩展档）。',
    params: [],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      ok: true,
      service: 'diwen-char-service',
      l0Chars: 55000,
      charMeanings: 55000,
      semanticApproval: false,
      cache: { entries: 2, hits: 0, misses: 1, evictions: 0, hitRate: 0, bytes: 1444, maxEntries: 4096, maxBytes: 33554432 },
    },
    example: '/health',
    notes: [
      'cache 是进程内 LRU 的实时计数，只统计 /char 与 /find 两个可缓存端点。',
      'findIndex 是检索倒排索引的状态：首次 /find 之前是 { built: false }，建好后给出各轴分桶规模与建表耗时。',
    ],
  },
  {
    method: 'GET',
    path: '/schema',
    summary: '机器可读的契约自述',
    description:
      '返回全部端点、每个端点的参数，以及响应里每个字段的类型与含义。' +
      '字段表带 usedIn（哪些端点实测出现过该字段），exportColumns 给出 fields= 行键与 columns= 导出列的换算表。' +
      '客户端可以据此自校验，不必把文档抄进代码。字段类型手写声明，再由实测形状快照反向核对（tests/snapshots/api/）——' +
      '缺说明或类型与实际响应不符，生成脚本会直接失败，所以这里的内容不会悄悄过期。',
    params: [],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      service: 'diwen-char-service',
      note: '（生成说明）',
      endpoints: [{ method: 'GET', path: '/health', summary: '健康检查 + 数据版本', params: [], snapshots: ['health'] }],
      fields: [{ path: 'schemaVersion', type: 'string', since: '1.0.0', usedIn: ['/health', '/schema'], description: '响应契约版本' }],
      exportColumns: {
        note: '（换算说明）',
        columns: [{ key: 'class', label: '义类', from: 'semanticClass.class' }],
        rowToColumns: [{ rowKey: 'semanticClass', columns: ['class'] }],
      },
    },
    example: '/schema',
    notes: [
      '字段表由 scripts/gen-response-schema.mjs 生成到 src/response-schema.mjs，不要手改生成物。',
      'exportColumns 由 src/find-view.mjs 的 FIND_COLUMNS 生成——导出列的取值路径只在那里定义一次。',
    ],
  },
  {
    method: 'GET',
    path: '/merkle',
    summary: 'Merkle 根与工件可用性',
    description:
      '返回概念数据的 Merkle 根、规模与树高，供客户端自证数据完整性。' +
      'npm 包内不含 merkle 工件（data.enc 只装 .json），此时 available=false 并给出 reason；自托管/仓库内可用。',
    params: [],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      merkle: { available: true, algo: 'sha256', construction: 'RFC6962-style with domain separation', leafCount: 218365, capacity: 262144, height: 18, rootHash: '（hex）', source: 'data/roots.json', builtAt: '（ISO8601）' },
      note: 'Merkle 根与规模。收据见 /receipt/{概念ID}。npm 包内不含 merkle 工件（data.enc 只装 .json），自托管/仓库内可用。',
    },
    example: '/merkle',
  },
  {
    method: 'GET',
    path: '/receipt/{概念ID}',
    summary: '单概念包含证明（哈希链收据）',
    description:
      '返回该概念在 Merkle 树中的包含证明：index + 18 个兄弟哈希 + 根哈希。' +
      '客户端拿到概念记录与 path 后，用 verifyProof(index, entry, proof, rootHash) 即可离线自证，无需信任服务端。' +
      '叶序 = roots 数组序 = id 升序连续 1..N，故 index = id − 1；Id 越界返回 404，工件缺失返回 503。',
    params: [{ name: '概念ID', in: 'path', type: 'string', required: true, description: '十进制概念 ID；非数字返回 400，越界返回 404。' }],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      conceptId: 1662,
      index: 1661,
      leafCount: 218365,
      height: 18,
      rootHash: '（hex）',
      path: ['（32 字节 hex）× 18'],
      verify: 'verifyProof(index, entry, proof, rootHash)',
    },
    example: '/receipt/1662',
  },
  {
    method: 'GET',
    path: '/stats',
    summary: '覆盖率与统计口径',
    description:
      '主表与扩展档分开报。主表收现代汉语实际用字（基本区+扩展A，26,720 字，释义覆盖 99.57%）；' +
      '扩展档收扩B及以后的生僻字（28,280 字，释义覆盖 60.45%）。合成一个总覆盖率会被生僻字稀释，误导性。' +
      'dataQuality 是数据质量披露（如义阙字的 Unihan 英文注覆盖）——「缺证据」状态对外可查。',
    params: [],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      semanticApproval: false,
      main: { scope: 'main', total: 26720, coverageByMeaning: 0.9957, semanticAnchor: { anchorRate: 1 }, compositions: {}, liushu: {} },
      extension: { scope: 'extension', total: 28280, coverageByMeaning: 0.6045, semanticAnchor: { anchorRate: 1 }, compositions: {}, liushu: {} },
      dataQuality: { unihanKdefOnGaps: { covered: 72, total: 11300, note: '（口径说明）' } },
      conformance: { allHardPass: true, checks: [{ id: 'gapCoverageConsistency', ok: true, detail: '（判据）' }], informational: [{ id: 'merkleAvailable', ok: true, detail: '（说明）' }], note: '（口径）' },
      note: '释义覆盖率是古籍事实；语义锚点=释义∪部首义类，不等于释义。',
    },
    example: '/stats',
  },
  {
    method: 'GET',
    path: '/char/{汉字}',
    summary: '单字档案',
    description:
      '一个字一条档案：字形档、释义、字义接地、语义锚点、IDS 构形、构形描述、六书、声旁候选、古籍页码。' +
      '义阙字（gap=true）的 meaning 恒为 null，同时给出 gapNote 与康熙/汉语大字典页码，供自己去查原书。',
    params: [{ name: '汉字', in: 'path', type: 'string', required: true, description: '单个汉字，多字返回 400。' }],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      char: '水',
      cp: 'U+6C34',
      scope: 'main',
      form: { radical: '水', strokes: 4, pinyin: 'shui3', liushu_v6: '象形' },
      meaning: '（释义原文）',
      meaningSource: 'shuowen',
      gap: false,
      gapNote: null,
      grounding: 'MEANING_GROUNDED',
      primitives: ['水'],
      semanticClass: { class: '自然·水火', radical: '水', radicalMeaning: '形旁义的原文' },
      ids: { primary: '⿻...', structure: null, components: [] },
      composition: { text: '从X，Y声', confidence: 'high', measuredAccuracy: 0.8 },
      liushuClass: { type: '形声', source: 'structural-rule-v3', measuredAccuracy: 0.6563 },
      phoneticCandidate: { char: 'X', method: 'ids-rightmost', measuredPrecision: 0.6961, confidence: 'medium' },
      refs: { kangxi: '卷十一·水部', kangxiPath: '...', hanyuDazidian: '...' },
      reliability: {
        semanticClassAccuracy: 0.783, compositionAccuracy: 0.8, liushuAccuracy: 0.6563,
        note: '义类/构形/六书都不是释义，各有实测准确率，不可当结论。',
      },
    },
    example: '/char/' + encodeURIComponent('水'),
    notes: [
      '义阙样例：/char/𠀓 → gap=true、meaning=null、refs.kangxi 非空。',
      '不在 L0 字级基内的字符返回 404。',
    ],
  },
  {
    method: 'GET',
    path: '/find',
    summary: '按轴检索（含按轴聚合）',
    description:
      '六轴筛选（义类 / 部首 / 声旁 / 构形形旁 / 六书类型 / 六书来源），另加义阙与有释义两个开关。' +
      '结果按笔画升序稳定排序，offset 是稳定排序后的游标位置，total 不随 limit 变化而改变。' +
      '传 groupBy 则改为返回该轴的分组计数，不返回行——省掉「拉 500 条自己数」这一步。',
    params: [
      { name: 'class', in: 'query', type: 'string', description: '义类；逗号分隔多个即「或」（如 自然·水火,植物）' },
      { name: 'radical', in: 'query', type: 'string', description: '康熙部首字；逗号分隔多个即「或」' },
      { name: 'phonetic', in: 'query', type: 'string', description: '声旁候选字；逗号分隔多个即「或」' },
      { name: 'from', in: 'query', type: 'string', description: '构形描述里的形旁字；逗号分隔多个即「或」' },
      { name: 'liushu', in: 'query', type: 'enum', enum: ['形声', '会意', '象形', '指事', '转注', '假借'], description: '六书类型；逗号分隔多个即「或」' },
      { name: 'liushuSource', in: 'query', type: 'string', description: '六书判定的来源层（如 structural-rule-v3 / shuowen-marker），与 CLI 的 --liushu-source 同义' },
      { name: 'gap', in: 'query', type: 'bool', description: '只取义阙字（康熙与韵书均只注音）' },
      { name: 'meaning', in: 'query', type: 'bool', description: '只取有释义的字' },
      { name: 'scope', in: 'query', type: 'enum', enum: ['main', 'ext', 'all'], description: '限定主表 / 扩展档，默认 all' },
      { name: 'sort', in: 'query', type: 'enum', enum: ['strokes', 'char', 'cp', 'meaning-first'], description: '排序键：笔画升序（默认）/ 字序 / 码位 / 有义优先' },
      { name: 'fields', in: 'query', type: 'string', description: '行投影：逗号分隔的行键（如 char,pinyin,meaning），只回这些键且按给定顺序；仅限 format=json' },
      { name: 'columns', in: 'query', type: 'string', description: '导出列裁剪：逗号分隔的列名（FIND_COLUMNS 的 key，如 char,class,meaning），表头与数据列同步收窄；仅限导出格式' },
      { name: 'after', in: 'query', type: 'string', description: '排序键游标：传上一页的 nextCursor，从该键之后继续；与 offset 互斥' },
      { name: 'limit', in: 'query', type: 'int', description: '每页条数，默认 50，上限 500（超出被夹紧）' },
      { name: 'offset', in: 'query', type: 'int', description: '游标位置，配合 nextOffset 翻页' },
      { name: 'format', in: 'query', type: 'enum', enum: ['json', 'tsv', 'csv', 'jsonl'], description: '返回格式，非 json 时改为附件下载' },
      { name: 'groupBy', in: 'query', type: 'enum', enum: ['class', 'radical', 'phonetic', 'compositionFrom', 'liushu', 'liushuSource', 'scope', 'gap'], description: '改为按该轴聚合：只回分组计数，不回行' },
      { name: 'sample', in: 'query', type: 'int', description: '聚合时每组带几个例字，默认 0（不带），上限 10' },
      { name: 'pretty', in: 'query', type: 'bool', description: 'JSON 缩进输出。默认 0（紧凑）；传 1 得两空格缩进版，便于人读' },
    ],
    responseType: 'application/json',
    response: {
      schemaVersion: SCHEMA_VERSION,
      total: 1639, offset: 0, limit: 500, returned: 500, hasMore: true, nextOffset: 500,
      filters: { radical: '水' },
      chars: [{ char: '氹', cp: 'U+6C39', radical: '水', strokes: 5, pinyin: 'dang4', meaning: '（释义）', meaningSource: 'kangxi', gap: false, semanticClass: { class: '自然·水火' }, ids: { primary: '⿱' }, composition: null, liushu: null, liushuFinal: null, phoneticCandidate: null, kangxiRef: '...', hanyuDazidianRef: null }],
    },
    example: '/find?class=' + encodeURIComponent('自然·水火') + '&gap=1&scope=ext&limit=5',
    notes: [
      '至少给一个筛选条件，否则 400 并回 available 列表。',
      'limit 上限 500；越界 offset 返回空页且 hasMore=false、nextOffset=null。',
      'format=csv/tsv/jsonl 时返回附件（text/csv、text/tab-separated-values、application/x-ndjson），列定义与 CLI 的 diwen find --format 完全一致。',
      'liushuSource 的取值以数据为准：当前是 structural-rule-v3（53,545 字，结构规则推断）与 shuowen-marker（1,455 字，说文直接标注），后者不该混进前者的准确率里宣传。',
      'groupBy 与 format/limit/offset 互斥：给了 groupBy 就只回计数，忽略分页与导出格式。',
      '聚合响应的 sample 字段是「每组带几个例字」的请求值；sample=0 时每组对象里没有 sample 数组，省掉成千上万个空数组。',
      '例字按与 /find 行相同的顺序取最先遇到的几个——两处不会给出不同的「前三个」。',
      '同一个轴可以给逗号分隔的多个值表示「或」（class=甲,乙）；跨轴仍是「且」。多值结果的顺序仍是全局排序（笔画升序），翻页游标照常可用。',
      'sort 换成非默认键时，每次查询要在该顺序的全局数组上过一遍谓词（实测约 0.6ms，O(55,000)）；备用顺序首次用到才建（7–14ms，之后 O(1) 取用）。默认的 strokes 走索引桶，不做额外排序（0.005ms 量级）。',
      '分页有两种游标：offset（第几行）与 after（上一页最后一条的排序键）。after 对数据变动更稳——新字入库不会让行号指错位置；两者互斥，混用返回 400。游标模式下 nextOffset 为 null、改用 nextCursor。',
      'after 可以与导出格式（tsv/csv/jsonl）一起用。导出响应的体里没有地方放游标，所以游标走响应头 x-next-cursor（json 响应里体和头都有）。跨页拼接时客户端要去掉第 2 页起的表头——每一页都带表头。',
      'fields 只回请求的键、按请求的顺序，且只对 format=json 生效；导出格式的列由共享列定义定死，传 fields 会 400。',
      'columns 与 fields 是两套键：fields 用行键（JSON 顶层字段名），columns 用导出列名（FIND_COLUMNS 的 key，可能取嵌套值如 class ← semanticClass.class）。导出格式要少几列就用 columns，表头与数据列同步收窄；默认仍是全列（导出列契约不变）。',
      'groupBy 的 sort 只影响每组例字 sample 的取样顺序，**不影响分组排序**——分组恒按 count 降序（同数按 value 升序，缺值最后）。',
    ],
  },
];

export function helpText() {
  const lines = [`${SERVICE.title}`];
  for (const e of ENDPOINTS) lines.push(`${e.method} ${e.path}`);
  const find = ENDPOINTS.find(e => e.path === '/find');
  const q = find.params.filter(p => p.in === 'query').map(p => {
    if (p.type === 'bool') return `${p.name}=1`;
    return `${p.name}=<${p.type === 'enum' ? p.enum.join('|') : p.type}>`;
  }).join('&');
  lines.push(`  /find?${q}`);
  lines.push(`响应契约版本 schemaVersion=${SCHEMA_VERSION}（响应体首字段，另见响应头 x-schema-version）`);
  return lines.join('\n') + '\n';
}
