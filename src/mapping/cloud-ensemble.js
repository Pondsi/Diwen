// 迪文云端 ensemble / 云内级联（round144，C3/C14）。多家族投票去单模型偏差；级联=小云易例/大云难例。
// key 仅内存读取（12-D.txt / mimoapi.txt），严禁 cc key / ultraspeed 模型；不打印/不提交密钥。
import fs from 'node:fs';
import { openAICompatibleTransport, resolveProvider } from './model-adapter.js';
import { buildSenseSelectionPrompt, parseSenseSelectionResponse, senseSelectionPredictions } from './sense-selection.js';
// 密钥文件路径可由 DIWEN_KEYS_FILE 覆盖（接收者用自己的密钥）；默认作者机路径。base 可由 DIWEN_CLOUD_BASE 覆盖。
const KEY_PATH = process.env.DIWEN_KEYS_FILE || 'C:/Users/p/.openclaw/workspace/大龙虾互动区/12-D.txt';
function loadKeys() {
  if (!fs.existsSync(KEY_PATH)) throw new Error('云端密钥文件不存在: ' + KEY_PATH + '。请设环境变量 DIWEN_KEYS_FILE 指向你的密钥文件（格式：标签: 换行 sk-… 换行 http… base），或经 ensembleSelect opts.specs 自带 key/base。');
  const txt = fs.readFileSync(KEY_PATH, 'utf8');
  const keys = {}; let cur = null, base = null;
  for (const l of txt.split('\n')) { const t = l.trim(); if (!t) continue;
    if (/^[^:：]+[:：]\s*$/.test(t)) cur = t.replace(/[:：]\s*$/, '');
    else if (t.startsWith('sk-')) keys[cur] = t;
    else if (t.startsWith('http')) base = t; }
  return { keys, base: process.env.DIWEN_CLOUD_BASE || base || 'https://8888ok.cc/v1' };
}
// 归一化 sense_key：模型可能附加拼音/括号（如 "former (lǎo)"），剥离后匹配候选键
function normalizeKey(raw, senses) {
  if (raw == null) return null;
  const keys = senses.map((s) => s.sense_key);
  if (keys.includes(raw)) return raw;
  const stripped = String(raw).split(/[\s(（[]/)[0];
  if (keys.includes(stripped)) return stripped;
  const hit = keys.find((k) => String(raw).startsWith(k + ' ') || String(raw).startsWith(k + '(') || String(raw).startsWith(k + '（'));
  return hit || null;
}
// 单模型选义（分块20/调用，归一化 sense_key）；返回 preds{id→{conceptId,verbatim,sense_key}}。
async function selectWithModel(cases, candidates, sp, keys, base) {
  if (sp.key === 'cc') return {};                      // 严禁 cc
  if (/ultraspeed/i.test(sp.model)) return {};         // 严禁 ultraspeed
  const cfg = resolveProvider({ name: 'ens', baseURL: base, model: sp.model, schemaMode: 'strict', think: false, apiKeyEnv: null });
  cfg.apiKey = keys[sp.key]; cfg.hasKey = true;
  const preds = {};
  for (let i = 0; i < cases.length; i += 20) {
    const chunk = cases.slice(i, i + 20);
    const prompt = buildSenseSelectionPrompt(chunk, candidates);
    const schema = { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, sense_key: { type: ['string', 'null'] } }, required: ['id', 'sense_key'] } } }, required: ['results'] };
    try {
      const raw = await openAICompatibleTransport(prompt, schema, cfg);
      const parsed = parseSenseSelectionResponse(raw);
      if (parsed.ok) {
        const norm = {};
        for (const c of chunk) {
          const senses = candidates.entries.find((e) => e.surface === c.surface)?.senses || [];
          norm[c.id] = normalizeKey(parsed.selections[c.id], senses);
        }
        Object.assign(preds, senseSelectionPredictions(chunk, norm, candidates));
      }
    } catch (e) { /* 单模型失败跳过 */ }
  }
  return preds;
}
// C3 多家族 ensemble：对每例用多个模型选义，多数表决
export async function ensembleSelect(cases, candidates, opts = {}) {
  const { keys, base } = loadKeys();
  const specs = opts.specs || [
    { key: '2-D', model: 'deepseek-v4-pro' },
    { key: '2-D', model: 'glm-5.3' },
    { key: '2-D', model: 'kimi-k3.1-pro' },
  ];
  const perModel = [];
  for (const sp of specs) {
    const preds = await selectWithModel(cases, candidates, sp, keys, base);
    perModel.push({ model: sp.model, preds, weight: opts.weights?.[sp.model] ?? 1 });
  }
  const predictions = {};
  for (const c of cases) {
    const votes = perModel.map((m) => m.preds[c.id]?.sense_key ?? null);
    const cnt = {};
    perModel.forEach((m, i) => { const v = votes[i]; cnt[v] = (cnt[v] || 0) + m.weight; }); // C3 加权投票（opts.weights 按模型赋权，默认等权）
    const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
    const sense = (candidates.entries.find((e) => e.surface === c.surface)?.senses || []).find((s) => s.sense_key === best);
    predictions[c.id] = { conceptId: sense && !sense.verbatim ? sense.concept : null, verbatim: !sense || !!sense.verbatim || best === null, sense_key: best, votes };
  }
  return { predictions, models: perModel.map((m) => m.model), weights: perModel.map((m) => m.weight), semanticApproval: false };
}
// C14 云内级联：小云模型跑全部易例，难例（小云判 verbatim/null 或低置信）升级大云模型复核。
// 成本/精度平衡：多数易例由便宜小模型处理，仅难例付大模型成本。
export async function cascadeSelect(cases, candidates, opts = {}) {
  const { keys, base } = loadKeys();
  const small = opts.small || { key: '2-D', model: 'deepseek-v4-flash' };
  const large = opts.large || { key: '2-D', model: 'deepseek-v4-pro' };
  const tier1 = await selectWithModel(cases, candidates, small, keys, base);
  // 难例判定：小云判 verbatim/null（潜在未覆盖或拒答）→ 升级大云。
  const hard = cases.filter((c) => { const p = tier1[c.id]; return !p || p.verbatim || p.sense_key == null; });
  const tier2 = hard.length ? await selectWithModel(hard, candidates, large, keys, base) : {};
  const predictions = {}; let escalated = 0;
  for (const c of cases) {
    if (tier2[c.id]) { predictions[c.id] = { ...tier2[c.id], escalated: true }; escalated++; }
    else predictions[c.id] = tier1[c.id] || { conceptId: null, verbatim: true, sense_key: null };
  }
  return { predictions, models: [small.model, large.model], escalated, total: cases.length, semanticApproval: false };
}