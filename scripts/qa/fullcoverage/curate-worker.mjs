// 全覆盖 1-D 策展 worker（仅 1-D 模型工作，主人令）。读词表分片，批量调 1-D 生成迪文概念草案。
// 分类：content→立概念（义项 sense_key/中文定义/BFO/NSM/逐字拼音）；function/proper→verbatim（公理④）。
// 增量持久化+断点续跑+超时守卫+失败拆小重试。key 仅内存。草案 semanticApproval=false 待验证。
// 用法：node scripts/qa/fullcoverage/curate-worker.mjs <shardId> [batch=8] [conc=1] [timeout=120000] [model=deepseek-v4-flash]
import fs from 'node:fs';
import { resolveProvider, openAICompatibleTransport } from '../../../src/mapping/model-adapter.js';
const D = new URL('../../../', import.meta.url);
const SHARD = parseInt(process.argv[2] || '0', 10);
const BATCH = parseInt(process.argv[3] || '4', 10);
const CONC = parseInt(process.argv[4] || '1', 10);
const TIMEOUT = parseInt(process.argv[5] || '180000', 10);
const MODEL = process.argv[6] || 'deepseek-v4-flash';
const KEY_PATH = process.env.DIWEN_KEYS_FILE || 'C:/Users/p/.openclaw/workspace/大龙虾互动区/12-D.txt';
function loadKeys() {
  const txt = fs.readFileSync(KEY_PATH, 'utf8');
  const keys = {}; let cur = null, base = null;
  for (const l of txt.split('\n')) { const t = l.trim(); if (!t) continue;
    if (/^[^:：]+[:：]\s*$/.test(t)) cur = t.replace(/[:：]\s*$/, '');
    else if (t.startsWith('sk-')) keys[cur] = t;
    else if (t.startsWith('http')) base = t; }
  return { keys, base: process.env.DIWEN_CLOUD_BASE || base || 'https://8888ok.cc/v1' };
}
const { keys, base } = loadKeys();
if (!keys['1-D']) { console.error('NO_1-D_KEY'); process.exit(1); }
const shard = JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/shard-' + SHARD + '.json', D), 'utf8'));
const words = shard.words.map((w) => w.word);
const outPath = new URL('tmp/fullcoverage/drafts-shard-' + SHARD + '.json', D);
const drafts = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')).results : {};
function save() { fs.writeFileSync(outPath, JSON.stringify({ format: 'diwen-fullcoverage-drafts/1', shard: SHARD, model: MODEL, keyLabel: '1-D', semanticApproval: false, n: Object.keys(drafts).length, results: drafts }, null, 1) + '\n'); }
const BFO = ['Object', 'Process', 'Quality', 'Site', 'TemporalRegion', 'SpatialRegion', 'Disposition', 'ObjectAggregate', 'ProcessBoundary', 'Role', 'GenericallyDependentContinuant'];
const NSM = ['SOMETHING', 'DO', 'PEOPLE', 'PLACE', 'LIVE', 'FEEL', 'BODY', 'KNOW', 'GOOD', 'TIME', 'THINK', 'SAY', 'SEE', 'HAPPEN', 'MOVE', 'HAVE', 'NOT', 'BAD', 'WORDS', 'CAN', 'WANT', 'MANY', 'NOW', 'THE_SAME', 'ONE', 'AFTER', 'TRUE', 'OTHER', 'EXIST', 'INSIDE', 'TWO', 'THIS', 'FOR_SOME_TIME', 'SOME', 'ALL', 'VERY', 'MAYBE', 'DIE', 'BEFORE', 'LIKE', 'MORE', 'SMALL', 'BIG', 'NEAR', 'DONT_WANT', 'LITTLE', 'BELOW', 'SIDE', 'HEAR'];
function buildPrompt(batch) {
  const L = [];
  L.push('你是迪文概念策展器。迪文是机器沟通的概念坐标系统（非翻译器）。对每个中文词，判定类型并策展：');
  L.push('规则：');
  L.push('1) type=content（有实在词汇义的内容词）：列出义项 senses，每项给 sense_key(英文小写下划线)、lemma_zh(该义项的规范中文词：单义词=词本身；多义词各义项用互异的规范近义词，如「高兴」happy义→愉快、willing义→乐意)、definitionZh(简洁中文定义,辞书风格)、bfo_type、nsm(语义基元数组)、pinyin(逐字音节数组,带声调如["běi","jīng"])。多义词分列义项，lemma_zh 须互异且为真实中文词。');
  L.push('2) type=function（语法化虚词/助词/介词/连词/代词/量词/词缀,如"一个/这个/如果/因为/可以/进行/起来"）：senses=[]，reason 说明语法化（公理④ verbatim）。');
  L.push('3) type=proper（专有名词/地名/人名/机构,如"北京/美国/天安门"）：senses=[]，reason 说明专名（公理④ verbatim 或后续专名立项）。');
  L.push('bfo_type 取值：' + BFO.join('/') + '。');
  L.push('nsm 取值（语义基元,选最贴切的1-4个）：' + NSM.join('/') + '。');
  L.push('field：给一个语义场标签(如 food/transport/emotion/tech/body/nature/social/abstract 等)。');
  L.push('严格输出 JSON：{"results":[{"word":"...","type":"content|function|proper","senses":[{"sense_key":"...","definitionZh":"...","bfo_type":"...","nsm":["..."],"pinyin":["..."]}],"field":"...","reason":"..."}]}，不要解释。');
  L.push('');
  L.push('词表：' + batch.join('、'));
  return L.join('\n');
}
const schema = { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { word: { type: 'string' }, type: { type: 'string' }, senses: { type: 'array' }, field: { type: 'string' }, reason: { type: 'string' } }, required: ['word', 'type'] } } }, required: ['results'] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function callBatch(batch) {
  const cfg = resolveProvider({ name: 'fullcov', baseURL: base, model: MODEL, schemaMode: 'strict', think: false, apiKeyEnv: null });
  cfg.apiKey = keys['1-D']; cfg.hasKey = true;
  cfg.timeoutMs = TIMEOUT; // 透传超时：transport 默认 AbortSignal.timeout(60000) 会在 60s 提前中断（1-D 聚合器 TTFT ~50s，批量策展 >60s）。
  let lastErr = '';
  for (let a = 0; a < 2; a++) {
    try {
      const raw = await withTimeout(openAICompatibleTransport(buildPrompt(batch), schema, cfg), TIMEOUT);
      const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      if (Array.isArray(parsed.results)) { const out = {}; for (const r of parsed.results) if (r && r.word) out[r.word] = r; return out; }
      lastErr = 'no-results';
    } catch (e) { lastErr = String(e && e.message || e).slice(0, 100); }
    await sleep(2000 * (a + 1));
  }
  console.log('BATCH_FAIL shard', SHARD, 'n=' + batch.length, 'first=' + batch[0], 'err=' + lastErr);
  return null;
}
const todo = words.filter((w) => !(w in drafts) || drafts[w].type === 'error' || drafts[w].type === 'unknown');
const batches = []; for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
console.log('start shard', SHARD, 'model', MODEL, '| total', words.length, 'done', Object.keys(drafts).length, 'todo', todo.length, 'batches', batches.length);
let idx = 0, done = 0, failed = 0;
async function worker() {
  while (idx < batches.length) {
    const b = batches[idx++];
    const res = await callBatch(b);
    if (res) { for (const w of b) drafts[w] = res[w] || { word: w, type: 'unknown', senses: [], reason: 'model-missing' }; save(); done++; }
    else { failed++; for (const w of b) drafts[w] = { word: w, type: 'error', senses: [], reason: 'batch-failed' }; save(); }
    if (done % 20 === 0) console.log('shard', SHARD, 'progress done', done, 'failed', failed, 'total drafts', Object.keys(drafts).length, '/', words.length);
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
save();
const content = Object.values(drafts).filter((d) => d.type === 'content').length;
console.log('DONE shard', SHARD, 'drafts', Object.keys(drafts).length, '/', words.length, 'content', content, 'failed', failed);