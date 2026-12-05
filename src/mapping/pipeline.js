// 端到端模型填空编排器（model-driven-architecture.md §1 步骤3-6，中文）。
//
// 公理②：自然语→迪文不唯一、不可机械一一映射；正确路径是"模型理解语义→迪文格式填空"。
//   机械 mapText 降级为三件事：列候选、保规范、当基线/兜底（§6）。准确率来自模型在义项表上的语义裁决。
// 公理④：迪文无对应概念→verbatim（uncovered），如实保留原文，不就近吞并、不伪造。
// 公理①：迪文→自然语唯一（describeConcept 给出权威 lemma_zh + 词典释义）。
// 语言独立映射硬规则：当前只做中文，不引入英文或任何枢轴中介。
//
// 分工：本模块只做**编排与机械规范**（候选列举/回填/契约重建/校验），不声称语义正确。
//   模型选义复用 selectSenses（本地 Ollama 优先 + 确定性离线保底）；sense_key→conceptId 经候选库查表，不编造。
//   semanticApproval=false：机械规范通过 ≠ 语义正确 ≠ 人工批准。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadLexicon } from '../lexicon/index.js';
import { mapText } from './index.js';
import { selectSenses, openAICompatibleTransport } from './model-adapter.js';
import { candidateIndex } from './sense-selection.js';
import { wrapAsFillContract, validateFillContract, rootIndex } from './fill-contract.js';
import { buildEnhanceAddon } from './wsd-enhance.js';
import { decisionSelect } from './decision-provider.js';
import { dataDir } from '../data-dir.js';
import { resolvePrivateDir, readInstalledPrivate, computeMergedPrivate, mergeCandidates } from '../lexicon/private-package.js';
import { loadRoots } from '../data-loader.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const CANDIDATES_PATH = join(dataDir(), 'zh-sense-candidates.json');

/** 加载候选义项表（独立快照语义：每次读文件解析，避免外部修改污染下次调用）。
 *  私有候选（DIWEN_PRIVATE_CANDIDATES）存在时按 surface 合并私有义项（标 private:true，sense_key 去重）。 */
export function loadCandidates(path = CANDIDATES_PATH) {
  const base = JSON.parse(readFileSync(path, 'utf8'));
  // verified-bulk 第三层（round186 Phase 2 代批跨家族共识升级，D-2）：存在则按 surface 合并（标 verified:true，sense_key 去重）。
  // gold 冻结基准不动；verified-bulk 供生产候选值域扩容。文件不存在时为 no-op。
  const verifiedPath = join(dataDir(), 'zh-sense-candidates-verified.json');
  if (existsSync(verifiedPath)) {
    const verified = JSON.parse(readFileSync(verifiedPath, 'utf8'));
    const vEntries = Array.isArray(verified) ? verified : (verified.entries || []);
    if (!Array.isArray(base.entries)) base.entries = [];
    const bySurface = new Map(base.entries.map((e) => [e.surface, e]));
    for (const ve of vEntries) {
      if (!ve || !ve.surface || !Array.isArray(ve.senses)) continue;
      const senses = ve.senses.map((s) => ({ ...s, verified: true }));
      const existing = bySurface.get(ve.surface);
      if (existing) {
        const keys = new Set((existing.senses || []).map((s) => s.sense_key));
        for (const s of senses) if (!keys.has(s.sense_key)) { existing.senses.push(s); keys.add(s.sense_key); }
      } else {
        const entry = { ...ve, senses, verified: true };
        base.entries.push(entry);
        bySurface.set(ve.surface, entry);
      }
    }
  }
  const privPath = process.env.DIWEN_PRIVATE_CANDIDATES;
  if (privPath && existsSync(privPath)) {
    const priv = JSON.parse(readFileSync(privPath, 'utf8'));
    const privEntries = Array.isArray(priv) ? priv : (priv.entries || []);
    if (!Array.isArray(base.entries)) base.entries = [];
    const bySurface = new Map(base.entries.map((e) => [e.surface, e]));
    for (const pe of privEntries) {
      if (!pe || !pe.surface || !Array.isArray(pe.senses)) continue;
      const senses = pe.senses.map((s) => ({ ...s, private: true }));
      const existing = bySurface.get(pe.surface);
      if (existing) {
        const keys = new Set((existing.senses || []).map((s) => s.sense_key));
        for (const s of senses) if (!keys.has(s.sense_key)) { existing.senses.push(s); keys.add(s.sense_key); }
      } else {
        const entry = { ...pe, senses, private: true };
        base.entries.push(entry);
        bySurface.set(pe.surface, entry);
      }
    }
  }
  // 私有包目录候选合并（方案B pristine+重算；基础键不动，私有键追加/覆盖）。
  const installed = readInstalledPrivate(resolvePrivateDir());
  if (installed.length) {
    let baseRoots = [];
    try { baseRoots = loadRoots(); } catch { /* 无基础词根则跳过 */ }
    const merged = computeMergedPrivate(baseRoots, installed, { candidates: base });
    return mergeCandidates(base, merged.candidates);
  }
  return base;
}

const isContentChar = (ch) => /\p{L}/u.test(ch);

// 自一致性投票的中性 id 前缀（K 个框架）。
// 根因（第120轮实测）：本地 8B 模型在 constrained-decoding 下，任意关联 id 的 token 会扰动义项决策，
//   对内容词退化为 null（例：一碗面 用 id=t1→null，用 id=w1→noodle；面对面 t1→null，t0→face）。
//   这不是语义判断，而是解码脆弱性。合法"无概念"由 verbatim 义项（如 measure_word）表达，而非 null。
// 缓解：跨 K 个中性 id 框架投票，边际化 id-token 扰动；聚合时优先非 null（null-于内容词视为退化），
//   只在候选义项内取模型自己提过的 sense_key，不发明概念。semanticApproval=false；全量准确率仍属未知。
const ID_SCHEMES = ['w', 't', 's'];

// 多数票聚合：优先非 null（内容词的 null 多为解码退化）；非 null 内部按票数，平票按候选表序。
// 全 null → verbatim（如实保留原文，公理④）。只在候选 senses 内查表，不编造。
function resolveVote(surface, voteKeys, candIdx) {
  const senses = candIdx.get(surface);
  const tally = new Map();
  for (const k of voteKeys) tally.set(k, (tally.get(k) || 0) + 1);
  const order = senses ? [...senses.keys()] : [];
  const keys = [...tally.keys()].sort((a, b) => {
    const ca = tally.get(a), cb = tally.get(b);
    const na = a === null ? 1 : 0, nb = b === null ? 1 : 0;
    if (na !== nb) return na - nb;        // 非 null 优先
    if (cb !== ca) return cb - ca;        // 票数多者优先
    return order.indexOf(a) - order.indexOf(b); // 平票按候选表序（确定性）
  });
  const best = keys.length ? keys[0] : null;
  if (best === null) return { conceptId: null, verbatim: true, sense_key: null };
  const sense = senses ? senses.get(best) : null;
  if (!sense) return { conceptId: null, verbatim: true, sense_key: best, invalid: true };
  return { conceptId: sense.concept, verbatim: !!sense.verbatim, sense_key: best };
}

/** 把 §5 契约的 words（大写槽位键）转成可渲染文档（小写 s1..s7），供 render/toSVG 消费。 */
export function fillContractToDoc(contract, reasoning = '') {
  const words = (contract.words || []).map((w) => ({
    s1: w.slots.S1, s2: w.slots.S2, s3a: w.slots.S3a, s3b: w.slots.S3b,
    s4: w.slots.S4, s5: w.slots.S5, s6: w.slots.S6, s7: w.slots.S7,
  }));
  return { reasoning, words };
}

/**
 * 中文文本 → 迪文 §5 填空契约（端到端，公理②核心路径）。
 *
 * 流水线：mapText 机械分词+候选列举 → 对候选表覆盖的 span/uncovered 生成选义用例
 *   → selectSenses 模型选义（本地模型+确定性保底）→ 按 span 回填（conceptId→root 查表 / null→verbatim）
 *   → 重建 §5 契约 → validateFillContract 机械规范校验。
 *
 * @param {string} text 原文（中文，可混排；非空）
 * @param {object} opts {
 *   model: 'auto'|'deterministic'|'off'（默认 'auto'：本地 qwen3:8b + 确定性离线保底；
 *          'deterministic'=零网络 MFS 基线；'off'=纯机械基线，阶段1），
 *   providers, transport, maxRetries, maxInvalidRate,   // 透传 selectSenses
 *   lex, candidates, lang='zh', minRoots, minCoverage, segmentZh
 * }
 * @returns {{contract, mechanical, tokens, selection, modelUsed, fallbackUsed, fallbackReason, validation, semanticApproval:false}}
 */
export async function mapChinese(text, opts = {}) {
  if (typeof text !== 'string' || text.length === 0) throw new RangeError('text 须为非空字符串');
  const lex = opts.lex || loadLexicon();
  const candidates = opts.candidates || loadCandidates();
  const lang = opts.lang || 'zh';
  const idx = rootIndex(lex);
  const candIdx = candidateIndex(candidates);                       // surface → Map<sense_key, sense>
  const candSensesBySurface = new Map(candidates.entries.map((e) => [e.surface, e.senses]));
  // 机械保底（第120轮审计修复）：只有候选表提供≥1个非null概念的 surface 才交模型裁决。
  //   若某 surface 候选全为 verbatim（如「折」候选全null，但词库实有概念1223），路由只会把合法机械概念
  //   摧毁为 verbatim——候选表对该 surface 不完整，模型无从选概念。此时保留机械匹配（机械保规范）。
  //   候选数据补全（折/fold→1223、开/1001 边界）属归类审计项，须取证+连锁评估，不在此静默改数据。
  const conceptSurfaces = new Set(candidates.entries.filter((e) => (e.senses || []).some((s) => s.concept !== null)).map((e) => e.surface));

  // 步骤2-3：机械分词 + 候选列举（mapText 产出 spans/uncovered/基线，不做最终裁决）
  const mechanical = mapText(text, lex, {
    lang, segmentZh: opts.segmentZh, minRoots: opts.minRoots, minCoverage: opts.minCoverage,
  });

  // 统一 token 列表（matched span + uncovered），按起点排序；候选表覆盖的 token 交模型裁决。
  const tokens = [];
  for (const sp of mechanical.spans || []) {
    tokens.push({ start: sp.start, end: sp.end, surface: sp.surface, root: sp.root, kind: 'matched', modelResolved: false });
  }
  for (const u of mechanical.uncovered || []) {
    tokens.push({ start: u.start, end: u.end, surface: u.surface, root: null, kind: 'uncovered', reason: u.reason || 'no-concept', detail: u.detail, modelResolved: false });
  }
  tokens.sort((a, b) => a.start - b.start);

  // 步骤3：候选表提供概念选择的 token 交模型裁决（只列举，不裁决）；其余 token 机械结果即最终。
  const candidateTokens = tokens.filter((t) => conceptSurfaces.has(t.surface));
  const baseCases = candidateTokens.map((t) => ({ surface: t.surface, sentence: text }));

  const modelMode = opts.model ?? 'auto';
  let selection = null;
  let modelUsed = false;
  let fallbackReason = null;

  if (modelMode === 'off') {
    fallbackReason = 'off';                       // 阶段1：纯机械基线，模型开关关
  } else if (candidateTokens.length === 0) {
    fallbackReason = 'no-candidate-spans';        // 无候选表覆盖的词，机械结果即最终
  } else {
    const providers = modelMode === 'deterministic' ? [] : (opts.providers || ['local']);
    const baseTransport = opts.transport || openAICompatibleTransport;
    const addon = opts.enhance ? buildEnhanceAddon([...new Set(baseCases.map((c) => c.surface))]) : '';
    const selOpts = { providers, transport: addon ? (p, s, c) => baseTransport(p + addon, s, c) : opts.transport, maxRetries: opts.maxRetries, maxInvalidRate: opts.maxInvalidRate };
    let predsByToken;

    if (modelMode === 'decision') {
      // 决策模型（ollama --ask --choice + __none__ + 校准拒答），本地实时路径。
      const sel = decisionSelect(baseCases, candidates, { model: opts.decisionModel, threshold: opts.threshold, perDomain: opts.perDomain !== false });
      selection = sel.audit; modelUsed = true; fallbackReason = null;
      predsByToken = candidateTokens.map((t, i) => sel.predictions[baseCases[i].id]);
    } else if (modelMode === 'deterministic') {
      // 确定性离线 MFS 基线（零网络、无 id 脆弱性）：providers=[] 触发 selectSenses 内置保底。
      const scoped = baseCases.map((c, i) => ({ id: 'd' + i, ...c }));
      const sel = await selectSenses(scoped, candidates, selOpts);
      selection = sel.audit;
      fallbackReason = sel.audit.fallback;
      predsByToken = candidateTokens.map((t, i) => sel.predictions['d' + i]);
    } else {
      // 步骤4：模型义项选择 + 自一致性投票（K 个中性 id 框架，边际化解码脆弱性）。
      const K = Math.max(1, Math.min(opts.votes ?? 3, ID_SCHEMES.length));
      const schemes = ID_SCHEMES.slice(0, K);
      const votes = candidateTokens.map(() => []);
      const audits = [];
      for (const scheme of schemes) {
        const scoped = baseCases.map((c, i) => ({ id: scheme + i, ...c }));
        const sel = await selectSenses(scoped, candidates, selOpts);
        audits.push(sel.audit);
        if (sel.audit.provider !== null) modelUsed = true;
        candidateTokens.forEach((t, i) => {
          const p = sel.predictions[scheme + i];
          votes[i].push(p ? p.sense_key : null);
        });
      }
      selection = { ...audits[audits.length - 1], votes: K, schemes, perTokenVotes: votes };
      fallbackReason = modelUsed ? null : 'deterministic';
      predsByToken = candidateTokens.map((t, i) => resolveVote(t.surface, votes[i], candIdx));
    }

    // 步骤5：按 span 回填模型预测（查表不编造；null/verbatim→uncovered；非法→确定性首义保底）。
    candidateTokens.forEach((t, i) => {
      let pred = predsByToken[i];
      if (!pred || pred.invalid || (pred.conceptId !== null && !idx.byId.get(pred.conceptId))) {
        const senses = candIdx.get(t.surface);
        const firstKey = senses && senses.size ? senses.keys().next().value : null;
        const sense = firstKey !== null ? senses.get(firstKey) : null;
        pred = { conceptId: sense ? sense.concept : null, verbatim: sense ? !!sense.verbatim : true, sense_key: firstKey };
      }
      if (pred.conceptId !== null && !pred.verbatim) {
        const root = idx.byId.get(pred.conceptId);
        if (root) {
          t.root = root; t.kind = 'matched'; t.modelResolved = true;
          t.senseKey = pred.sense_key; t.reason = undefined; t.detail = undefined;
        }
      } else {
        t.root = null; t.kind = 'uncovered'; t.modelResolved = true;
        t.senseKey = pred.sense_key; t.reason = 'no-concept'; t.detail = 'model-verbatim';
      }
    });
  }

  // 步骤5（续）：由回填后的 token 重建 §5 契约（复用 wrapAsFillContract 的槽位/coverage/三态逻辑）。
  const resolvedSpans = tokens.filter((t) => t.root).map((t) => ({ start: t.start, end: t.end, lemma: t.surface, surface: t.surface, root: t.root }));
  const resolvedUncovered = tokens.filter((t) => !t.root).map((t) => ({ start: t.start, end: t.end, surface: t.surface, reason: t.reason || 'no-concept', detail: t.detail }));
  const rootIdSet = new Set(resolvedSpans.map((s) => s.root.id)); // 身份锚点用 id（无字形概念共默认坐标）
  const contentChars = [...text].filter(isContentChar).length;
  const matchedChars = resolvedSpans.reduce((n, s) => n + (s.end - s.start), 0);
  const coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
  const minRoots = opts.minRoots ?? 1;
  const minCoverage = opts.minCoverage ?? 0.4;
  const status = rootIdSet.size === 0 ? 'REJECT'
    : (rootIdSet.size >= minRoots && coverage >= minCoverage) ? 'STRUCTURED' : 'FALLBACK_TEXT';
  const synth = { status, spans: resolvedSpans, uncovered: resolvedUncovered, contentChars, matchedChars, lang };
  const contract = wrapAsFillContract(synth, text, { lang });

  // 给模型裁决的 word 附证据（§5.1 evidence；可审计、可回溯到 sense_key）。
  const tokenByStart = new Map(tokens.map((t) => [t.start, t]));
  for (const w of contract.words) {
    const t = tokenByStart.get(w.span[0]);
    if (t && t.modelResolved) {
      w.evidence = '模型选义 sense_key=' + t.senseKey + (selection && selection.provider ? '（provider=' + selection.provider + '/' + selection.model + '）' : '（确定性保底）');
    }
  }

  // 步骤6：机械规范校验。候选值域约束只施加于「实际交模型裁决」的 surface（candidateTokens）；
  //   未路由 token（off 基线、或候选全verbatim而机械保底的 surface 如「折」）只受规范校验，不受候选值域约束，
  //   否则会把合法机械概念（折1223）误判为非法候选选择。
  const validationCandidates = new Map();
  if (modelMode !== 'off') {
    for (const t of candidateTokens) {
      if (!validationCandidates.has(t.surface)) validationCandidates.set(t.surface, candSensesBySurface.get(t.surface));
    }
  }
  const validation = validateFillContract(contract, { ...idx, candidates: validationCandidates });

  return {
    contract, mechanical, tokens, selection,
    modelUsed, fallbackUsed: !modelUsed, fallbackReason,
    validation, semanticApproval: false,
  };
}

/**
 * 迪文概念 → 中文唯一释义（公理①：迪文→自然语唯一）。
 * lemma_zh 是权威表面词；候选库 definitionZh 提供词典释义/读音/例句/来源（同体系来源不互证，仅呈现）。
 * @param {number} id 概念 id
 * @returns {{ok, id, coord, lemma_zh, field, bfo_type, nsm, pinyin, definitions, slots, semanticApproval:false}}
 */
export function describeConcept(id, opts = {}) {
  const lex = opts.lex || loadLexicon();
  const candidates = opts.candidates || loadCandidates();
  const idx = rootIndex(lex);
  let root = idx.byId.get(id);
  if (!root) return { ok: false, error: '概念不存在:' + id, semanticApproval: false };
  // round266：合并桩解引用——问的是桩（mergedInto），描述落到存活概念，
  // 并如实带 resolvedFrom（你问的原始 id）；getId 语义不受影响（桩仍可查原始记录）。
  let resolvedFrom = null;
  if (root.mergedInto != null && typeof lex.resolveConcept === 'function') {
    const target = lex.resolveConcept(id);
    if (target && target.id !== id) { resolvedFrom = id; root = target; }
  }
  const definitions = [];
  for (const e of candidates.entries || []) {
    for (const s of e.senses || []) {
      if (s.concept === root.id) {
        definitions.push({ surface: e.surface, sense_key: s.sense_key, pinyin: s.pinyin || null, definitionZh: s.definitionZh || null, example: s.example || null, source: s.source || null });
      }
    }
  }
  const slots = (root.place || [{ role: 'C', type: root.bfo_type }]).map((p) => ({
    s1: p.role + '_U', s2: 'A', s3a: root.s3a, s3b: root.s3b,
    s4: 'INF', s5: 'LG', s6: p.role === 'C' ? 'PRED' : 'ARG', s7: 'N',
  }));
  return {
    ok: true, id: root.id, s3a: root.s3a, s3b: root.s3b, coord: (root.s3a != null && root.s3b != null) ? root.s3a + ':' + root.s3b : null,
    ...(resolvedFrom != null ? { resolvedFrom } : {}),
    lemma_zh: root.lemma_zh, field: root.field, bfo_type: root.bfo_type, nsm: root.nsm,
    pinyin: root.pinyin || null, definitions, slots, semanticApproval: false,
  };
}