// 方案A：金/bulk 候选库物理分离。
// gold（verified，source≠'1-D-curated'）→ data/zh-sense-candidates.json（162面/1024义，认证基准纯净）。
// bulk（待验，source='1-D-curated'）→ data/zh-sense-candidates-bulk.json（semanticApproval=false，逐步代批升级）。
// 概念全部保留在 roots.json（覆盖不丢）；分离仅影响候选索引层。
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const candPath = new URL('data/zh-sense-candidates.json', D);
const bulkPath = new URL('data/zh-sense-candidates-bulk.json', D);
const cand = JSON.parse(fs.readFileSync(candPath, 'utf8'));
const goldEntries = [], bulkEntries = [];
let goldSenses = 0, bulkSenses = 0;
for (const e of cand.entries) {
  const g = (e.senses || []).filter((s) => s.source !== '1-D-curated');
  const b = (e.senses || []).filter((s) => s.source === '1-D-curated');
  if (g.length) { goldEntries.push({ ...e, senses: g }); goldSenses += g.length; }
  if (b.length) { bulkEntries.push({ ...e, senses: b }); bulkSenses += b.length; }
}
const goldLib = { ...cand, entries: goldEntries };
const bulkLib = { format: 'diwen-zh-sense-candidates-bulk/1', sourceLanguage: 'zh', semanticApproval: false, note: '全覆盖扩容待验义（公理④verbatim+content草案），逐步代批升级；概念已在roots.json', entries: bulkEntries };
fs.writeFileSync(candPath, JSON.stringify(goldLib, null, 1) + '\n');
fs.writeFileSync(bulkPath, JSON.stringify(bulkLib, null, 1) + '\n');
console.log('GOLD:', goldEntries.length, 'surfaces', goldSenses, 'senses → zh-sense-candidates.json');
console.log('BULK:', bulkEntries.length, 'surfaces', bulkSenses, 'senses → zh-sense-candidates-bulk.json');