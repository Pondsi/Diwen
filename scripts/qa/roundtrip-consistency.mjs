// 往返一致性验证（MATH-REVIEW §5.5）：把"迪文→自然语唯一"公理变成验证器。
//
// 公理：迪文→自然语**唯一** ⇒ 填空结果可确定性渲染回释义。
// 本脚本做**机械可证**的那一侧：
//   (1) 概念身份往返：id → renderConcept → 按 id / 按码位(s3a:s3b) 反查 → 必须回到同一 id。
//   (2) 渲染确定性：同一概念渲染两次逐字节相同。
//   (3) 生成"蕴含检查包"：把 gold 概念渲染释义 + 原句配对，供**模型**判断"释义是否被原句蕴含"。
//
// 引证纪律：蕴含判断（entailment）是**模型语义判断**，本脚本不冒充——只产出待判包，
//   entailment 字段置 null（model-phase），semanticApproval=false。
//   不要求往返逐字相等：信息损失由 uncovered 如实承担，只要求迪文表达的部分被原句蕴含（§5.5）。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';

const here = (f) => new URL(f, import.meta.url);

/** 概念 → 确定性释义渲染（仅用 roots 既有字段，不引入外部释义库） */
export function renderConcept(root) {
  return {
    id: root.id,
    s3a: root.s3a,
    s3b: root.s3b,
    lemma_zh: root.lemma_zh,
    field: root.field,
    bfo_type: root.bfo_type,
    nsm: Array.isArray(root.nsm) ? [...root.nsm] : [],
  };
}

/** 全词库概念身份往返 + 渲染确定性。返回 {total, identityFailures, determinismFailures, failures[]} */
export function roundtripAll(lex = loadLexicon()) {
  const byId = new Map(lex.roots.map((r) => [r.id, r]));
  const byCoord = new Map(lex.roots.filter((r) => r.s3a != null && r.s3b != null).map((r) => [r.s3a + ':' + r.s3b, r]));
  const failures = [];
  let identityFailures = 0, determinismFailures = 0;
  for (const r of lex.roots) {
    const rendered = renderConcept(r);
    const again = renderConcept(r);
    if (JSON.stringify(rendered) !== JSON.stringify(again)) {
      determinismFailures += 1;
      failures.push({ id: r.id, kind: 'DETERMINISM' });
    }
    const backById = byId.get(rendered.id);
    // 无字形概念（s3a/s3b=null）只走 byId 身份腿（共默认坐标，坐标腿会张冠李戴）。
    const glyphless = r.s3a == null && r.s3b == null;
    const backByCoord = glyphless ? backById : byCoord.get(rendered.s3a + ':' + rendered.s3b);
    if (!backById || backById.id !== r.id || !backByCoord || backByCoord.id !== r.id) {
      identityFailures += 1;
      failures.push({ id: r.id, kind: 'IDENTITY', byId: backById?.id ?? null, byCoord: backByCoord?.id ?? null });
    }
  }
  return { total: lex.roots.length, identityFailures, determinismFailures, failures };
}

/**
 * 生成蕴含检查包（待模型判断）。每条非 verbatim gold → {id, text, surface, span, rendered, entailment:null}。
 * verbatim 条目不需要蕴含检查（迪文无概念，如实保留原文）。
 */
export function buildEntailmentPacket(gold, lex = loadLexicon()) {
  const byId = new Map(lex.roots.map((r) => [r.id, r]));
  const items = [];
  for (const e of gold.entries) {
    if (e.verbatim || e.conceptId === null) continue;
    const root = byId.get(e.conceptId);
    if (!root) continue;
    items.push({
      id: e.id,
      text: e.text,
      surface: e.surface,
      span: e.span,
      sense_key: e.sense_key,
      rendered: renderConcept(root),
      entailment: null, // model-phase：模型判断"rendered 释义是否被 text 蕴含"，不蕴含→回退/降级/verbatim
      question: `原句「${e.text}」中「${e.surface}」的用法，是否蕴含迪文概念「${root.lemma_zh}」(NSM:${(root.nsm || []).join(',')}) 的释义？`,
    });
  }
  return { format: 'diwen-zh-entailment-packet/1', semanticApproval: false, modelPhase: true, items };
}

/**
 * 决策7（第113轮自行裁定，方案A）：把闭环蕴含验证纳入验收口径（机械脚手架）。
 * 解析模型对蕴含检查包的判断 JSON {"results":[{"id","entails":bool}]}。
 * 与 sense-selection 同口径：null 原型防污染；非法输出 ok:false 不产出假分数。
 */
export function parseEntailmentResponse(text) {
  let obj = null;
  try { obj = JSON.parse(text); } catch {
    const a = text.indexOf('{'), b = text.lastIndexOf('}');
    if (a >= 0 && b > a) { try { obj = JSON.parse(text.slice(a, b + 1)); } catch { obj = null; } }
  }
  if (!obj || !Array.isArray(obj.results)) return { ok: false, error: '无 results 数组', judgments: null };
  const judgments = Object.create(null);
  for (const r of obj.results) {
    if (!r || typeof r.id !== 'string') continue;
    judgments[r.id] = r.entails === true;
  }
  return { ok: true, judgments };
}

/**
 * 给蕴含检查包打分：entailmentRate + 未蕴含项（→回退/降级/verbatim 候选）。
 * judgments 缺某 id 视为未判（不计入分母），与 sense-gold missingPredictions 同口径。
 * 机械统计，不冒充语义批准；semanticApproval=false。
 */
export function scoreEntailment(packet, judgments) {
  let judged = 0, entails = 0;
  const notEntailed = [];
  const missing = [];
  for (const it of packet.items) {
    if (!Object.prototype.hasOwnProperty.call(judgments, it.id)) { missing.push(it.id); continue; }
    judged += 1;
    if (judgments[it.id]) entails += 1;
    else notEntailed.push({ id: it.id, surface: it.surface, conceptId: it.rendered.id, lemma_zh: it.rendered.lemma_zh });
  }
  return {
    total: packet.items.length, judged, entails,
    entailmentRate: judged === 0 ? 0 : Number((entails / judged).toFixed(4)),
    notEntailed, missing, semanticApproval: false,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lex = loadLexicon();
  const rt = roundtripAll(lex);
  const outDir = here('../../tmp/research-20261117/round108-gold/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('roundtrip-report.json', outDir), JSON.stringify(rt, null, 2) + '\n', 'utf8');
  console.log('概念身份往返', rt.total, '条；identity 失败', rt.identityFailures, '；确定性失败', rt.determinismFailures);
  const goldPath = here('../../data/zh-sense-gold-draft.json');
  if (fs.existsSync(goldPath)) {
    const gold = JSON.parse(fs.readFileSync(goldPath, 'utf8'));
    const packet = buildEntailmentPacket(gold, lex);
    fs.writeFileSync(new URL('entailment-packet.json', outDir), JSON.stringify(packet, null, 2) + '\n', 'utf8');
    console.log('蕴含检查包', packet.items.length, '条（待模型判断，entailment=null，semanticApproval=false）');
  }
}