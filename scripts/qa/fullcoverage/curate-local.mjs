// 本地 ollama 单模型策展 worker（主人令：本地可用，但不可并发，始终单线程）。
// 读 local.json 词表，顺序调 ollama /api/chat 生成草案，归一化+纯中文质量门，增量持久化+断点续跑。
// 用法：node curate-local.mjs [model=qwen3:8b] [batch=4] [sliceFile=local.json] [outFile=drafts-local.json]
import fs from 'node:fs';
import { writeAtomic } from './safe-io.mjs';
import { normKey } from './word-key.mjs';
const D = new URL('../../../', import.meta.url);
const MODEL = process.argv[2] || 'qwen3.8-27b:iq3-128K';
const BATCH = parseInt(process.argv[3] || '4', 10);
const SLICE = process.argv[4] || 'local.json';
const OUT = process.argv[5] || 'drafts-local.json';
const NSM = new Set('SOMETHING DO PEOPLE PLACE LIVE FEEL BODY KNOW GOOD TIME THINK SAY SEE HAPPEN MOVE HAVE NOT BAD WORDS CAN WANT MANY NOW THE_SAME ONE AFTER TRUE OTHER EXIST INSIDE TWO THIS FOR_SOME_TIME SOME ALL VERY MAYBE DIE BEFORE LIKE MORE SMALL BIG NEAR DONT_WANT LITTLE BELOW SIDE HEAR'.split(' '));
const BFO = new Set(['Object','Process','Quality','Site','TemporalRegion','SpatialRegion','Disposition','ObjectAggregate','ProcessBoundary','Role','GenericallyDependentContinuant']);
// 语义场粗标签（与 curate-worker 一致；merge FIELD_MAP 映射到现有 194 场）。缺 field 曾致 abstract1 塌缩（2026-11-22 缺陷修复）。
const FIELDS = new Set(['food','transport','emotion','tech','body','nature','social','health','education','commerce','city','media','speech','perception','time','space','quantity','evaluation','governance','office','everyday','family','animal','plant','abstract']);
const slice = JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/' + SLICE, D), 'utf8'));
const words = slice.words;
const outPath = new URL('tmp/fullcoverage/' + OUT, D);
const drafts = fs.existsSync(outPath) ? JSON.parse(fs.readFileSync(outPath, 'utf8')).results : {};
function save() { writeAtomic(outPath, JSON.stringify({ format: 'diwen-fullcoverage-drafts/1', shard: 'local', model: MODEL, curator: 'ollama-local', semanticApproval: false, n: Object.keys(drafts).length, results: drafts }) + '\n'); }
function buildPrompt(batch) {
  return ['你是迪文概念策展器（机器沟通概念坐标,非翻译器）。对每个中文词判定类型策展：',
  '1) type=content（内容词）：senses 每项给 sense_key(英文小写下划线)、lemma_zh(规范中文词,多义互异)、definitionZh(纯中文辞书定义≥4字,严禁英文字母)、bfo_type(Object/Process/Quality/Site/TemporalRegion/SpatialRegion/Disposition/ObjectAggregate/ProcessBoundary/Role/GenericallyDependentContinuant之一)、nsm(恰好4个互异基元)。',
  'definitionZh 含英文字母者会被整条丢弃：公式、符号、单位一律用中文转述（如「乘方」写「求一个数的若干个相同因数的积的运算」，不写 x 的 n 次方）。',
  '2) type=function（虚词/代词/量词/能愿动词）：senses=[],reason纯中文。',
  '3) type=proper（专名/地名/人名/机构/书名/朝代/品牌/碎片词）：senses=[],reason纯中文。',
  'nsm 只能取这65个：SOMETHING DO PEOPLE PLACE LIVE FEEL BODY KNOW GOOD TIME THINK SAY SEE HAPPEN MOVE HAVE NOT BAD WORDS CAN WANT MANY NOW THE_SAME ONE AFTER TRUE OTHER EXIST INSIDE TWO THIS FOR_SOME_TIME SOME ALL VERY MAYBE DIE BEFORE LIKE MORE SMALL BIG NEAR DONT_WANT LITTLE BELOW SIDE HEAR。',
  'field：给每个词一个语义场标签，只能取：food/transport/emotion/tech/body/nature/social/health/education/commerce/city/media/speech/perception/time/space/quantity/evaluation/governance/office/everyday/family/animal/plant/abstract（拿不准填 abstract）。',
  'type 只能是 content/function/proper 三者之一（不是 BFO 型）。严格输出 JSON：{"results":[{"word":"...","type":"content|function|proper","field":"语义场标签","senses":[{"sense_key":"...","lemma_zh":"...","definitionZh":"...","bfo_type":"...","nsm":["..."]}],"reason":"..."}]}。',
  '词表：' + batch.join('、')].join('\n');
}
function normalize(r, word) {
  let type = r.type;
  const fld = FIELDS.has(r.field) ? r.field : 'abstract';
  const senses = Array.isArray(r.senses) ? r.senses : [];
  if (!['content','function','proper'].includes(type)) type = senses.length > 0 ? 'content' : 'proper';
  if (type !== 'content') return { word, type, field: fld, senses: [], reason: (r.reason || '公理④').replace(/[A-Za-z]/g, '') || '公理④' };
  const clean = [];
  for (const s of senses) {
    const def = String(s.definitionZh || '');
    if (/[A-Za-z]/.test(def) || def.length < 4) continue; // 纯中文质量门：英文泄漏/过短拒
    let key = String(s.sense_key || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!key) continue;
    let nsm = [...new Set((Array.isArray(s.nsm) ? s.nsm : []).map((x) => String(x).toUpperCase()).filter((x) => NSM.has(x)))].slice(0, 4);
    if (nsm.length === 0) nsm = ['SOMETHING'];
    const bfo = BFO.has(s.bfo_type) ? s.bfo_type : 'Quality';
    const lz = word; // lemma_zh 锚定输入词（防模型错配幻觉污染词库；验证100%匹配，门控兜底）
    clean.push({ sense_key: key, lemma_zh: lz, definitionZh: def, bfo_type: bfo, nsm });
  }
  if (clean.length === 0) return { word, type: 'error', field: fld, senses: [], reason: 'quality-gate-rejected' };
  return { word, type: 'content', field: fld, senses: clean };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callBatch(batch) {
  for (let a = 0; a < 2; a++) {
    try {
      const r = await fetch('http://localhost:11434/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, stream: false, think: false, format: 'json', options: { temperature: 0.2, num_predict: 1600, num_ctx: 4096 }, messages: [{ role: 'user', content: buildPrompt(batch) }] }), signal: AbortSignal.timeout(240000) });
      const j = await r.json(); const txt = (j.message && j.message.content) || '';
      const p = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
      if (Array.isArray(p.results)) {
        // 模型常把含标点词形回显成变体（「一丝不线，单木不林」→ 去逗号/拆条），按全等匹配会整词误判漏答；
        // 故同时建原文键与去标点归一化键，取到后一律用输入词做 lemma_zh 锚定。
        const raw = new Map(), rawNorm = new Map();
        for (const rr of p.results) {
          if (!rr || !rr.word) continue;
          if (!raw.has(rr.word)) raw.set(rr.word, rr);
          const k = normKey(rr.word);
          if (!rawNorm.has(k)) rawNorm.set(k, rr);
        }
        return (w) => (raw.has(w) ? { rr: raw.get(w), via: 'exact' } : rawNorm.has(normKey(w)) ? { rr: rawNorm.get(normKey(w)), via: 'norm' } : null);
      }
    } catch (e) { /* retry */ }
    await sleep(1500);
  }
  return null;
}
const todo = [
  ...words.filter((w) => !(w in drafts)),
  ...words.filter((w) => (w in drafts) && (drafts[w].type === 'error' || drafts[w].type === 'unknown')),
];
const batches = []; for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
console.log('start local', MODEL, '| total', words.length, 'done', Object.keys(drafts).length, 'todo', todo.length, 'batches', batches.length, '(单线程顺序)');
let done = 0, failed = 0, normHits = 0, anchorHits = 0;
for (const b of batches) { // 严格顺序，无并发（主人令：本地不可并发）
  const res = await callBatch(b);
  if (res) {
    for (const w of b) {
      const g = res(w);
      if (!g) { drafts[w] = { word: w, type: 'unknown', senses: [], reason: 'model-missing' }; continue; }
      if (g.via === 'norm') normHits++;
      if (g.rr.word !== w) anchorHits++; // 回显词形与输入不同：lemma_zh 一律锚定输入词
      drafts[w] = normalize(g.rr, w);
    }
    save(); done++;
  } else { failed++; for (const w of b) drafts[w] = { word: w, type: 'error', senses: [], reason: 'batch-failed' }; save(); }
  if (done % 10 === 0) console.log('local progress done', done, 'failed', failed, 'drafts', Object.keys(drafts).length, '/', words.length);
}
save();
const content = Object.values(drafts).filter((d) => d.type === 'content').length;
console.log('DONE local', MODEL, 'drafts', Object.keys(drafts).length, '/', words.length, 'content', content, 'failed', failed, '| 归一化词形补救', normHits, '回显异体锚定', anchorHits);