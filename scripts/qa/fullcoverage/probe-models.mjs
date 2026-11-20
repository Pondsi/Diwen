// 端点模型探针（key 仅 env 传入，绝不写盘/打印 key）：列 /models + 单发测试。
// 用法：node scripts/qa/fullcoverage/probe-models.mjs <baseURL> <keyEnvVar> [model]
//   仅列模型：node ... <baseURL> <keyEnvVar>
//   单发测试：node ... <baseURL> <keyEnvVar> <model>
const BASE = process.argv[2];
const KEY = process.env[process.argv[3]];
const MODEL = process.argv[4];
if (!BASE || !KEY) { console.error('need baseURL + keyEnvVar (key in env)'); process.exit(1); }
const H = { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
async function main() {
  // list models
  try {
    const r = await fetch(BASE.replace(/\/$/, '') + '/models', { headers: H, signal: AbortSignal.timeout(30000) });
    const j = await r.json().catch(() => ({}));
    const ids = (j.data || []).map((m) => m.id);
    console.log('MODELS HTTP', r.status, 'count', ids.length);
    console.log(ids.filter((x) => /flash|deepseek|mimo|qwen/i.test(x)).slice(0, 40).join(', '));
  } catch (e) { console.log('MODELS FAIL', String(e.message).slice(0, 80)); }
  if (!MODEL) return;
  // single chat test
  const t0 = Date.now();
  try {
    const r = await fetch(BASE.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: H, body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: '回复" ok"两个字' }], max_tokens: 10, stream: false }), signal: AbortSignal.timeout(60000) });
    const j = await r.json().catch(() => ({}));
    const txt = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    console.log('CHAT', MODEL, 'HTTP', r.status, 'latency', Date.now() - t0 + 'ms', 'resp', JSON.stringify(txt || j).slice(0, 100));
  } catch (e) { console.log('CHAT', MODEL, 'FAIL latency', Date.now() - t0 + 'ms', String(e.message).slice(0, 80)); }
}
main();