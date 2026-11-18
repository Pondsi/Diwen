// 迪文 decision-model provider（round141）：ollama 决策模型（clef/clef-flash/d3/tev1）经 `run --ask --choice` 选义。
// 决策模型不支持 chat/generate；--choice 为多分类决策接口；必带 __none__ 守公理④；校准拒答60。
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildDecisionPrompt, abstain, ABSTAIN_THRESHOLD, loadThresholds, domainOfSense, resolveDomainThreshold } from './wsd-enhance.js';
import { checkModelCapacity, requiredChoices, classifyModelError } from './model-capacity.js';
import { loadLexicon } from '../lexicon/index.js';
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').replace(/[⠀-⣿─-╿]/g, ' ');
const _cache = new Map();   // C13 缓存：同 model+threshold+surface+sentence 不重复调用
export function clearDecisionCache() { _cache.clear(); }
export function decisionSelect(cases, candidates, opts = {}) {
  const model = opts.model || 'd3:4b';
  const threshold = opts.threshold ?? ABSTAIN_THRESHOLD;
  const useCache = opts.cache !== false;
  // 按域阈值（#59 方案A）：opts.perDomain=true 启用；按预测义项所属语义场取校准阈值，未知域回退 threshold。
  // opts.thresholds 可覆盖表（验证用 scratch，不必先改生产 data/wsd-thresholds.json）。
  const perDomain = opts.perDomain === true;
  const thresholds = perDomain ? (opts.thresholds || loadThresholds()) : null;
  const rootById = perDomain ? new Map(loadLexicon().roots.map((r) => [r.id, r])) : null;
  // 选项容量（round148）：**不禁止任何模型**，由使用者自判；仅附建议性提示 capacity.warn。
  //   若使用时模型报错（如选项超上限），catch 内 classifyModelError 给出错误反馈，标明是模型能力问题。
  const required = requiredChoices(cases, candidates);
  const capacity = checkModelCapacity(model, required, opts.caps);
  const candBySurface = new Map(candidates.entries.map((e) => [e.surface, e.senses]));
  const tmp = path.join(os.tmpdir(), 'diwen-decision-' + process.pid + '.txt');
  const predictions = {};
  const attempts = [];
  for (const c of cases) {
    const senses = candBySurface.get(c.surface) || [];
    if (!senses.length) { predictions[c.id] = { conceptId: null, verbatim: true, sense_key: null }; continue; }
    const ck = model + '|' + threshold + '|' + (perDomain ? 'pd' : 'g') + '|' + c.surface + '|' + c.sentence;
    if (useCache && _cache.has(ck)) { predictions[c.id] = _cache.get(ck); attempts.push({ id: c.id, ok: true, cached: true }); continue; }
    const { question, choices } = buildDecisionPrompt(c.sentence, c.surface, senses);
    fs.writeFileSync(tmp, c.sentence, 'utf8');
    const args = choices.map((ch) => `--choice ${ch.key}="${ch.desc}"`).join(' ');
    let out = '';
    try { out = execSync(`ollama run ${model} --ask "${question}" ${args} < "${tmp}"`, { encoding: 'utf8', timeout: opts.timeout ?? 60000, stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch (e) {
      const fb = classifyModelError(e);   // 错误反馈：标明是模型能力问题（如选项超上限），使用者自行调整。
      attempts.push({ id: c.id, ok: false, reason: fb.kind, hardMax: fb.hardMax, detail: fb.message });
      predictions[c.id] = { conceptId: null, verbatim: true, sense_key: null, invalid: true, errorKind: fb.kind, modelError: fb.message };
      continue;
    }
    const m = strip(out).match(/(__none__|[a-z][a-z0-9_]*)\s+(\d+)%/i);
    let key = m ? m[1] : null; const conf = m ? +m[2] : 0;
    let effThreshold = threshold; let domain = null;
    if (perDomain) {
      domain = domainOfSense(c.surface, key, candBySurface, rootById);
      effThreshold = resolveDomainThreshold(domain, thresholds, threshold);
    }
    key = abstain(key, conf, effThreshold);
    const sense = senses.find((s) => s.sense_key === key);
    const verbatim = key === '__none__' || !sense || !!sense.verbatim;
    predictions[c.id] = { conceptId: verbatim ? null : sense.concept, verbatim, sense_key: key === '__none__' ? null : key, conf };
    if (useCache) _cache.set(ck, predictions[c.id]);
    attempts.push({ id: c.id, ok: true, key, conf, ...(perDomain ? { domain, effThreshold } : {}) });
  }
  try { fs.unlinkSync(tmp); } catch {}
  return { predictions, audit: { provider: 'decision', model, threshold, perDomain, required, capacity, attempts }, semanticApproval: false };
}