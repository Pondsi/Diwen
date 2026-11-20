// 迪文 WSD 增强层（round141）：对比式义项定义 + few-shot + 辨析注记 + 校准拒答。
// 数据 data/wsd-enhance.json（云端子代理生成、去 holdout 泄漏）。实测增益：decision+6.36pp / chat+8.18pp / cloud+2.73pp（holdout110）。
import fs from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../data-dir.js';
const ENH_PATH = join(dataDir(), 'wsd-enhance.json');
const ENH_VERIFIED_PATH = join(dataDir(), 'wsd-enhance-verified.json');
let _cache = null;
export function loadEnhance() {
  if (_cache) return _cache;
  let base = {};
  try { base = JSON.parse(fs.readFileSync(ENH_PATH, 'utf8')); } catch { base = {}; }
  // verified-bulk 增强第三层（round186-续 #102，对比定义+防火墙 few-shot）：存在则合并新面，gold 冻结面优先不覆盖。
  try {
    const v = JSON.parse(fs.readFileSync(ENH_VERIFIED_PATH, 'utf8'));
    const ve = v.entries || v;
    for (const [sf, e] of Object.entries(ve)) if (!base[sf]) base[sf] = e;
  } catch { /* 无 verified 增强层则 no-op */ }
  _cache = base;
  return _cache;
}
// 按域阈值表（data/wsd-thresholds.json：curated/real 全局 + perDomain 41 域，#59 真实域校准）。
const THRESH_PATH = join(dataDir(), 'wsd-thresholds.json');
let _threshCache = null;
export function loadThresholds() {
  if (_threshCache) return _threshCache;
  try { _threshCache = JSON.parse(fs.readFileSync(THRESH_PATH, 'utf8')); } catch { _threshCache = {}; }
  return _threshCache;
}
// 义项→语义域（所属概念的 field）；null/__none__/无概念/查无→'verbatim'。与 realdomain-47 domainOf 同口径。
// 推理时按**预测义项**取域：预测正确时与 gold 域一致（校准按 gold 域分组）；预测错误时 abstain 仅可能救 verbatim 边界。
export function domainOfSense(surface, senseKey, candBySurface, rootById) {
  if (senseKey == null || senseKey === '__none__') return 'verbatim';
  const s = (candBySurface.get(surface) || []).find((x) => x.sense_key === senseKey);
  if (!s || s.concept == null) return 'verbatim';
  const r = rootById.get(s.concept);
  return r ? r.field : 'verbatim';
}
// 按域取阈值：perDomain[domain].recommendedThreshold 优先；未知域（新扩样面）回退 fallback（调用者全局阈值，保守）。
export function resolveDomainThreshold(domain, thresholds, fallback) {
  const d = thresholds?.perDomain?.[domain];
  return d && typeof d.recommendedThreshold === 'number' ? d.recommendedThreshold : fallback;
}
export const ABSTAIN_THRESHOLD = 60;   // 自动校准最优（holdout）
// chat prompt 附加辨析参考（C1/C9/C10）
export function buildEnhanceAddon(surfaces, enh = loadEnhance()) {
  let a = '\n\n[义项辨析参考]\n';
  for (const sf of surfaces) {
    const e = enh[sf]; if (!e) continue;
    a += '「' + sf + '」: ' + Object.entries(e.contrastive || {}).map(([k, v]) => k + '=' + v).join('; ') + '。';
    if (e.notes) a += ' 注:' + e.notes;
    if (e.fewshot?.length) a += ' 例:' + e.fewshot.map((f) => `「${f.sentence}」→${f.sense_key}`).join('; ');
    a += '\n';
  }
  return a;
}
// decision 接口（--ask --choice）问题与选项（含 __none__ 守公理④）
export function buildDecisionPrompt(sentence, surface, senses, enh = loadEnhance()) {
  const e = enh[surface];
  let q = '';
  if (e?.fewshot?.length) q += '参考:' + e.fewshot.map((f) => `「${f.sentence}」→${f.sense_key}`).join(';') + '。';
  if (e?.notes) q += e.notes + '。';
  q += `句中「${surface}」的义项?`;
  const choices = senses.map((s) => ({ key: s.sense_key, desc: (e?.contrastive?.[s.sense_key] || s.definitionZh || s.sense_key).replace(/["\n\r]/g, ' ') }));
  choices.push({ key: '__none__', desc: '迪文无对应概念,如实保留原文' });
  return { question: q, choices };
}
// 校准拒答：conf 低于阈值→__none__（verbatim）
export function abstain(predKey, conf, threshold = ABSTAIN_THRESHOLD) {
  return (conf < threshold && predKey !== '__none__') ? '__none__' : predKey;
}
// 按域阈值自动校准：给定 [{gold, pred, conf, goldVerbatim, predVerbatim}] 扫阈值选 acc 最优（holdout60/真实域40 差异由此自适应）
export function calibrateThreshold(rows, candidates = [0, 40, 50, 60, 70, 80]) {
  let best = { threshold: ABSTAIN_THRESHOLD, acc: -1 };
  for (const t of candidates) {
    let ok = 0;
    for (const r of rows) {
      const key = abstain(r.pred, r.conf, t);
      const predV = key === '__none__' || r.predVerbatim;
      const good = r.goldVerbatim ? predV : (key === r.gold);
      if (good) ok++;
    }
    const acc = ok / rows.length;
    if (acc > best.acc) best = { threshold: t, acc: +acc.toFixed(4) };
  }
  return best;
}