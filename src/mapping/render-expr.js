// 公理①分层渲染（round186-续，docs/AXIOM1-QUOTIENT-RENDERING-PROOF.md）：规范层 + 表达层(A-F) + 调度(E)。
//
// 数学：商映射 q:N→S（自然语表达式模同义→概念），纤维 q⁻¹(s)=同义类；规范截面 r(s)=lemma_zh（公理①，确定函数）。
//   表达层 r_expr(s,语境)∈q⁻¹(s)∪定义∪组合，跨语境非唯一、给定语境确定；不违反公理①（公理①管 r 不管 r_expr）。
//
// 「实践中如何选方案」= 调度 dispatch：① 调用者意图(mode 显式) ② 语境(register/domain/audience) ③ 概念属性(纤维大小/有无定义/可组合)
//   ④ auto 策略组合三者，**规范层 canonical 恒为保底默认**（公理①保证 always available）。表达层是 opt-in 服务，非自主。
//
// 六方案：A 纤维枚举 / B 语境适配 / C 定义式 / D 组合(词级近似,T4a arg编码未做) / E 分层调度 / F 模板改写(词级,句级NLG未做)。
// semanticApproval=false 恒成立。
import { loadLexicon } from '../lexicon/index.js';
import { describeConcept, loadCandidates } from './pipeline.js';

// ── B 语体启发式（近似；精确需 register 标注策展）──
const LITERARY = new Set(['殁', '卒', '逝', '薨', '圆寂', '驾崩', '崩', '殂', '殒', '陨', '夭', '殇']);
const INFORMAL = /(挂了|没了|翘辫子|完蛋|嗝屁|歇菜|玩完|子$|儿$|头$)/;
const FORMAL = /(逝世|去世|死亡|牺牲|殉职|式$|性$|化$|主义$|机制$)/;
export function registerOf(surface) {
  if (LITERARY.has(surface)) return 'literary';
  if (INFORMAL.test(surface)) return 'informal';
  if (FORMAL.test(surface)) return 'formal';
  if ([...surface].length === 1) return 'literary';
  return 'neutral';
}
function registerScore(surface, register, ctx) {
  const reg = registerOf(surface);
  let score = reg === register ? 3 : (register === 'neutral' ? 1 : 0);
  if (reg === 'neutral' && register !== 'neutral') score += 1; // 中性词通用
  if (ctx && ctx.domain) score += 0; // 域同概念内不区分（纤维同概念同 field），保留接口
  return score;
}

// ── A 选取策略 ──
function pickVariant(fiber, lemma, pick) {
  const others = fiber.filter((s) => s !== lemma);
  const pool = others.length ? others : fiber;
  if (typeof pick === 'number') return fiber[((pick % fiber.length) + fiber.length) % fiber.length];
  if (pick === 'random') return pool[Math.floor(Math.random() * pool.length)];
  return pool[0]; // first：优先非 lemma 同义词
}

// ── D 组合渲染（词级近似：lemma 分解为已知子概念；T4a arg 编码未做，非完整组合代数）──
function composeRender(lemma, lex) {
  const lemmas = new Set(lex.roots.map((r) => r.lemma_zh));
  const chars = [...lemma];
  const parts = [];
  let i = 0;
  while (i < chars.length) {
    let matched = null;
    for (let len = Math.min(6, chars.length - i); len >= 2; len--) {
      const sub = chars.slice(i, i + len).join('');
      if (lemmas.has(sub)) { matched = sub; break; }
    }
    if (matched) { parts.push(matched); i += [...matched].length; }
    else { parts.push(chars[i]); i++; }
  }
  const known = parts.filter((p) => lemmas.has(p));
  if (known.length >= 2) return { text: parts.join('·'), parts, note: '组合渲染(词级分解近似;T4a arg编码未做)' };
  return { text: lemma, parts: [lemma], note: '不可分解→回退lemma(完整组合需T4a)' };
}

// ── F 模板改写（词级框架；句级 NLG 未做）──
function paraphraseFrames(lemma, def) {
  const frames = [lemma, '所谓的' + lemma, lemma + '这一概念', '称为「' + lemma + '」者'];
  if (def) frames.push(def);
  return frames;
}

// ── E 调度策略（auto）：意图+语境+概念属性 → 模式；canonical 保底 ──
export function dispatch(d, fiber, def, ctx, opts) {
  if (ctx && (ctx.register || ctx.audience)) return 'context';   // 有语体/受众 → B
  if (opts && opts.variety) return 'synonym';                    // 求多样 → A
  if (opts && opts.paraphrase) return 'paraphrase';              // 求改写 → F
  if (opts && opts.compose) return 'compose';                    // 求组合 → D
  if (fiber.length <= 1 && def) return 'definition';             // 无同义且有定义 → C（超自然语义倾向）
  return 'canonical';                                            // 默认规范层（公理①）
}

/**
 * 分层渲染概念。规范层 canonical=lemma_zh（公理①确定函数）；表达层 expressive=A-F（非唯一，语境/意图选取）。
 * @param {number} id 概念 id
 * @param {object} opts { mode:'auto'|'canonical'|'synonym'|'context'|'definition'|'compose'|'paraphrase',
 *   context:{register:'formal'|'informal'|'literary'|'neutral',domain,audience}, pick:'first'|'random'|number,
 *   variety,paraphrase,compose, lex, candidates }
 * @returns {{ok,conceptId,lemma_zh,mode,layer:'canonical'|'expressive',text,alternatives,definition,note,semanticApproval:false}}
 */
export function renderConcept(id, opts = {}) {
  const lex = opts.lex || loadLexicon();
  const candidates = opts.candidates || loadCandidates();
  const d = describeConcept(id, { lex, candidates });
  if (!d.ok) return { ok: false, error: d.error, semanticApproval: false };
  const lemma = d.lemma_zh;
  const fiber = [...new Set([lemma, ...(d.definitions || []).map((x) => x.surface).filter(Boolean)])];
  const def = ((d.definitions || []).find((x) => x.definitionZh) || {}).definitionZh || null;
  const ctx = opts.context || {};
  let mode = opts.mode || 'auto';
  if (mode === 'auto') mode = dispatch(d, fiber, def, ctx, opts);
  let text = lemma, alternatives = [], note;
  switch (mode) {
    case 'synonym': alternatives = fiber; text = pickVariant(fiber, lemma, opts.pick); note = 'A纤维枚举'; break;
    case 'context': {
      const reg = ctx.register || 'neutral';
      const ranked = fiber.map((s) => ({ s, score: registerScore(s, reg, ctx) })).sort((a, b) => b.score - a.score);
      alternatives = ranked.map((x) => x.s); text = ranked[0].s; note = 'B语境适配 register=' + reg; break;
    }
    case 'definition': text = def || lemma; note = def ? 'C定义式' : 'C无定义回退lemma'; break;
    case 'compose': { const c = composeRender(lemma, lex); text = c.text; alternatives = c.parts; note = 'D' + c.note; break; }
    case 'paraphrase': alternatives = paraphraseFrames(lemma, def); text = alternatives[(typeof opts.pick === 'number' ? opts.pick : 0) % alternatives.length]; note = 'F模板改写(词级)'; break;
    case 'canonical': default: text = lemma; mode = 'canonical'; note = 'E规范层(公理①截面)'; break;
  }
  return { ok: true, conceptId: id, lemma_zh: lemma, mode, layer: mode === 'canonical' ? 'canonical' : 'expressive', text, alternatives, definition: def, note, semanticApproval: false };
}

/** 文档级渲染：逐词 renderConcept 拼接。paraphrase 模式词级框架；句级 NLG 未做（F 限制）。 */
export function renderDoc(doc, opts = {}) {
  const words = (doc.words || []).map((w) => {
    const id = w.root && w.root.id != null ? w.root.id : null;
    if (id == null) return { surface: w.surface, text: w.surface, layer: 'verbatim' };
    const r = renderConcept(id, opts);
    return { surface: w.surface, conceptId: id, text: r.text, mode: r.mode, layer: r.layer };
  });
  return { words, text: words.map((w) => w.text).join(''), mode: opts.mode || 'auto', semanticApproval: false };
}