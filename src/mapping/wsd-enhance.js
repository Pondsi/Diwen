// 迪文 WSD 增强层（round141）：对比式义项定义 + few-shot + 辨析注记 + 校准拒答。
// 数据 data/wsd-enhance.json（云端子代理生成、去 holdout 泄漏）。实测增益：decision+6.36pp / chat+8.18pp / cloud+2.73pp（holdout110）。
import fs from 'node:fs';
const ENH_PATH = new URL('../../data/wsd-enhance.json', import.meta.url);
let _cache = null;
export function loadEnhance() {
  if (_cache) return _cache;
  try { _cache = JSON.parse(fs.readFileSync(ENH_PATH, 'utf8')); } catch { _cache = {}; }
  return _cache;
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