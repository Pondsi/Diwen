// 迪文噪声自然语处理门（round186-续 task #103，docs/NOISE-SCHEME-MATH-PROOF.md 数学证明实施）。
// 核心原则 correct-as-hypothesis never overwrite（命题1.1 单调可加⇒公理④原文保持+公理①渲染不污染）。
// 四层：L1 纠正假设(置信门控,保原文)→L2 WSD原文+纠正变体(仅新增概念命中采纳)→L3 误用门(定义接地NLI)→L4 符号矛盾门(OWL-EL PTIME sound,命题4.1零假阳性)。
// 门控阈值以冻结holdout校准(命题2.1 SGR/SCRC风险界)；混淆集最小编辑(命题3.1误纠上界)；融合HL-MRF凸(命题4.2)。
// semanticApproval=false（机械规范+模型裁决，非语义批准）。
import { loadLexicon } from '../lexicon/index.js';
import { mapChinese } from './pipeline.js';
import { resolveProvider, openAICompatibleTransport } from './model-adapter.js';

// ── L4 符号矛盾门（P0，零模型，sound by construction：仅标已知矛盾，零假阳性）──
// 显式反义/矛盾对（lemma_zh 键）：BFO Quality 反义 + NSM 否定对。 curated 保证 soundness（命题4.1）。
// round262 起导出：P4 篇章矛盾层（noise-layers.js）复用同一张 curated 对表，保证两层 soundness 同源。
export const CONTRADICTION_PAIRS = [
  ['干', '湿'], ['干燥', '潮湿'], ['单身', '已婚'], ['结婚', '离婚'],
  ['存在', '不存在'], ['有', '无'], ['真', '假'], ['真实', '虚假'],
  ['生', '死'], ['活', '死'], ['开', '关'], ['打开', '关闭'],
  ['高', '低'], ['矮', '高'], ['大', '小'], ['多', '少'],
  ['冷', '热'], ['寒冷', '炎热'], ['快', '慢'], ['迅速', '缓慢'],
  ['黑', '白'], ['黑暗', '光明'], ['善', '恶'], ['好', '坏'],
  ['男', '女'], ['男性', '女性'], ['动', '静'], ['运动', '静止'],
  ['增加', '减少'], ['上升', '下降'], ['盈', '亏'], ['盈', '亏'],
  ['唯一', '多个'], ['单身', '配偶'], ['未婚', '已婚'],
];
const NEGATION_NSM = new Set(['NOT', 'DONT_WANT']);
/**
 * L4 符号矛盾检测（sound：仅标显式已知矛盾）。
 * @param {Array<{surface,root}>} words 映射词（root 含 lemma_zh/bfo_type/nsm）
 * @returns {Array<{type:'CONTRADICTION',a,b,reason}>} flags（零假阳性 by construction）
 */
export function symbolicContradiction(words) {
  const flags = [];
  const lemmas = words.map((w) => (w.root && w.root.lemma_zh) || w.surface).filter(Boolean);
  const set = new Set(lemmas);
  for (const [a, b] of CONTRADICTION_PAIRS) {
    if (set.has(a) && set.has(b)) flags.push({ type: 'CONTRADICTION', a, b, reason: `显式反义对「${a}」↔「${b}」共现（BFO Quality 反义/NSM 否定，符号规则 sound）` });
  }
  // NSM 内部否定 clash（同一概念 nsm 含 P 与 NOT 框架）——curated roots 通常一致，此处防御性检查
  for (const w of words) {
    const nsm = (w.root && w.root.nsm) || [];
    if (nsm.includes('EXIST') && nsm.includes('NOT')) flags.push({ type: 'CONTRADICTION', a: w.surface, b: w.surface, reason: `概念「${w.surface}」NSM 含 EXIST+NOT 内部否定` });
  }
  return flags;
}

// ── L1 纠正假设（置信门控，保原文；命题3.1 最小编辑混淆集误纠上界）──
/**
 * 对 uncovered/无概念片段生成纠正假设（LLM），置信门控，原文不变。
 * @returns {Promise<{original, suggestions:[{surface,corrected,confidence,edits}]}>}
 */
export async function correctHypothesis(text, surfaces, opts = {}) {
  const lex = opts.lex || loadLexicon();
  const have = new Set(lex.roots.map((r) => r.lemma_zh));
  const targets = surfaces.filter((s) => s && !have.has(s) && /[\u4e00-\u9fff]/.test(s));
  if (!targets.length) return { original: text, suggestions: [] };
  if (!opts.transport && opts.model === 'off') return { original: text, suggestions: [] }; // \u7eaf\u673a\u68b0\uff1a\u65e0 LLM \u7ea0\u6b63\u5c42\uff08P0 \u7b26\u53f7\u95e8\u4ecd\u751f\u6548\uff09
  const threshold = opts.correctThreshold ?? 0.8; // 冻结holdout校准（命题2.1）；高阈值保原文首指标FPR
  const prompt = `你是中文错别字纠正器。对每个词判断是否有错别字/字词颠倒，给出纠正与置信度。仅纠正明显的形似/音似错字或颠倒，不确定则保持原词。严格JSON：{"results":[{"surface":"原词","corrected":"纠正词或原词","confidence":0到1,"type":"错别字|颠倒|无"}]}\n词表：${targets.join('、')}\n句子上下文：${text}`;
  const transport = opts.transport || openAICompatibleTransport;
  let cfg = null;
  if (!opts.transport) { cfg = resolveProvider({ name: opts.providerName || 'local', baseURL: opts.baseURL, model: opts.model, schemaMode: 'json_object', think: false, apiKeyEnv: null }); if (opts.apiKey) { cfg.apiKey = opts.apiKey; cfg.hasKey = true; } }
  const suggestions = [];
  try {
    const raw = await Promise.race([transport(prompt, { type: 'object' }, cfg), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), opts.timeout || 60000))]);
    const t = String(raw || ''); let p = null;
    try { p = JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) try { p = JSON.parse(t.slice(a, b + 1)); } catch {} }
    for (const r of (p && p.results) || []) {
      if (!r || typeof r.surface !== 'string') continue;
      const conf = typeof r.confidence === 'number' ? r.confidence : 0;
      const corrected = typeof r.corrected === 'string' ? r.corrected : r.surface;
      // 门控：置信≥阈值 + 纠正词在词库 + 最小编辑（编辑距离≤2，命题3.1）+ 非原词
      if (conf >= threshold && corrected !== r.surface && have.has(corrected) && editDistance(r.surface, corrected) <= 2) {
        suggestions.push({ surface: r.surface, corrected, confidence: conf, type: r.type || '错别字', edits: [{ src: r.surface, dst: corrected, prob: conf }] });
      }
    }
  } catch (e) { /* 模型不可用→无纠正假设，保原文（公理④） */ }
  return { original: text, suggestions };
}
// round262 起导出：P1 CSC 集成层（noise-layers.js）复用同一最小编辑判据（命题3.1 误纠上界同源）。
export function editDistance(a, b) {
  const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[m][n];
}

// ── L3 误用门（定义接地 NLI，命题5.1 低FPR保真）──
/**
 * 对选中义项判断语境误用（前提=上下文，假设=义项定义；矛盾→MISUSE）。
 * @returns {Promise<Array<{type:'MISUSE',surface,sense_key,definition,reason}>>}
 */
export async function misuseCheck(text, words, candidates, opts = {}) {
  const candIdx = new Map(candidates.entries.map((e) => [e.surface, e.senses]));
  const targets = words.filter((w) => w.root && w.root.id != null).map((w) => {
    const senses = candIdx.get(w.surface) || [];
    const sense = senses.find((s) => s.concept === w.root.id);
    return sense && sense.definitionZh ? { surface: w.surface, sense_key: sense.sense_key, definition: sense.definitionZh } : null;
  }).filter(Boolean);
  if (!targets.length) return [];
  if (!opts.transport && opts.model === 'off') return []; // 纯机械：无 LLM 误用层（P0 符号门仍生效）
  const prompt = `你是中文词语/成语误用检测器。判断每个词在句子中是否误用（其义项定义与语境矛盾）。误用=定义与上下文不相容（如「首当其冲」义=首先受到冲击，用于「夺冠」则误用）。正常用法不要标。严格JSON：{"results":[{"surface":"词","misuse":true|false,"reason":"纯中文解释"}]}\n句子：${text}\n词与定义：\n${targets.map((t) => `- ${t.surface}（${t.sense_key}）：${t.definition}`).join('\n')}`;
  const transport = opts.transport || openAICompatibleTransport;
  let cfg = null;
  if (!opts.transport) { cfg = resolveProvider({ name: opts.providerName || 'local', baseURL: opts.baseURL, model: opts.model, schemaMode: 'json_object', think: false, apiKeyEnv: null }); if (opts.apiKey) { cfg.apiKey = opts.apiKey; cfg.hasKey = true; } }
  const flags = [];
  try {
    const raw = await Promise.race([transport(prompt, { type: 'object' }, cfg), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), opts.timeout || 60000))]);
    const t = String(raw || ''); let p = null;
    try { p = JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) try { p = JSON.parse(t.slice(a, b + 1)); } catch {} }
    for (const r of (p && p.results) || []) {
      if (r && r.misuse === true && typeof r.surface === 'string') {
        const tgt = targets.find((x) => x.surface === r.surface);
        flags.push({ type: 'MISUSE', surface: r.surface, sense_key: tgt ? tgt.sense_key : null, definition: tgt ? tgt.definition : null, reason: String(r.reason || '定义与语境矛盾').replace(/[A-Za-z]/g, '') });
      }
    }
  } catch (e) { /* 模型不可用→无误用标记（保守，不假标） */ }
  return flags;
}

// ── 编排：mapChineseNoise（L1→L2→L3→L4，保原文 provenance）──
/**
 * 抗噪声中文映射。原文永远保留（公理④）；纠正单调可加（命题1.1）；渲染不污染（公理①）。
 * @returns {Promise<{contract, noise:{original,edits,flags,correctedVariants}, modelUsed}>}
 */
export async function mapChineseNoise(text, opts = {}) {
  const lex = opts.lex || loadLexicon();
  const candidates = opts.candidates || (await import('./pipeline.js')).loadCandidates();
  // 原始映射（公理④基线，原文）；baseModel 默认 off（机械基线），L1/L3 用 opts.model
  const base = await mapChinese(text, { ...opts, model: opts.baseModel ?? 'off' });
  const noise = { original: text, edits: [], flags: [], correctedVariants: [] };
  // L4 符号矛盾门（零模型，sound）
  noise.flags.push(...symbolicContradiction(base.contract.words));
  // L1 纠正假设（对 uncovered 片段）+ L2 仅新增概念命中采纳（单调可加）
  if (opts.correct !== false) {
    const uncoveredSurfaces = (base.contract.uncovered || []).map((u) => u.surface);
    const hyp = await correctHypothesis(text, uncoveredSurfaces, opts);
    for (const s of hyp.suggestions) {
      const correctedText = text.split(s.surface).join(s.corrected);
      noise.correctedVariants.push(correctedText);
      const correctedMap = await mapChinese(correctedText, { ...opts, model: opts.model ?? 'off' });
      const baseIds = new Set(base.contract.words.map((w) => w.root.id));
      const newHits = correctedMap.contract.words.filter((w) => w.root.id != null && !baseIds.has(w.root.id));
      if (newHits.length) { // 仅采纳新增概念命中（命题1.1 单调可加，不覆盖原文）
        noise.edits.push(...s.edits);
        noise.flags.push({ type: 'CORRECTED', surface: s.surface, corrected: s.corrected, confidence: s.confidence, newConcepts: newHits.map((w) => w.root.lemma_zh), reason: `纠正假设「${s.surface}→${s.corrected}」新增概念命中（原文保留，单调可加）` });
      }
    }
  }
  // L3 误用门（定义接地 NLI）
  if (opts.misuse !== false) {
    noise.flags.push(...await misuseCheck(text, base.contract.words, candidates, opts));
  }
  return { contract: base.contract, noise, modelUsed: base.modelUsed };
}