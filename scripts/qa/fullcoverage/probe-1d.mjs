// 1-D 端点健康探针（key 仅内存，绝不打印 key）：单发 1 词测延迟/状态。
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
const txt = fs.readFileSync('C:/Users/p/.openclaw/workspace/大龙虾互动区/12-D.txt', 'utf8');
const keys = {}; let cur = null, base = null;
for (const l of txt.split('\n')) { const t = l.trim(); if (!t) continue; if (/^[^:：]+[:：]\s*$/.test(t)) cur = t.replace(/[:：]\s*$/, ''); else if (t.startsWith('sk-')) keys[cur] = t; else if (t.startsWith('http')) base = t; }
const cfg = resolveProvider({ name: 'probe', baseURL: base || 'https://8888ok.cc/v1', model: 'deepseek-v4-flash', schemaMode: 'strict', think: false, apiKeyEnv: null });
cfg.apiKey = keys['1-D']; cfg.hasKey = true;
const schema = { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, sense_key: { type: ['string', 'null'] } }, required: ['id', 'sense_key'] } } }, required: ['results'] };
const prompt = '[p1] 句子：一碗面\n目标词：面\n候选义项：\n  - noodle：面条 ［迪文概念359］\n  - face：脸 ［迪文概念958］\n严格输出 JSON：{"results":[{"id":"p1","sense_key":"..."}]}';
const t0 = Date.now();
try {
  const raw = await Promise.race([openAICompatibleTransport(prompt, schema, cfg), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout60s')), 60000))]);
  console.log('1-D flash OK latency=' + (Date.now() - t0) + 'ms resp=' + String(raw).slice(0, 120));
} catch (e) { console.log('1-D flash FAIL latency=' + (Date.now() - t0) + 'ms err=' + String(e.message || e).slice(0, 100)); }