// 迪文好处实测（真实 cl100k_base BPE token，gpt-tokenizer devDep；可复现，禁虚构）。
// 用法：npm run benefits  → 打印并写 tmp/benefits-data.json。
// 口径：概念引用紧凑度（多智能体/知识库以坐标/id 引用概念 vs 自然语释义）；句子级诚实对照。
// 注意：token 节约是相对「自然语释义/消歧」而言，非相对裸中文词（中文本身 token 密集）。
import { encode } from 'gpt-tokenizer';
import fs from 'node:fs';
import { loadLexicon } from '../../src/lexicon/index.js';
import { mapText } from '../../src/mapping/index.js';
const tok = (s) => encode(String(s)).length;
const roots = JSON.parse(fs.readFileSync(new URL('../../data/roots.json', import.meta.url), 'utf8'));
const cand = JSON.parse(fs.readFileSync(new URL('../../data/zh-sense-candidates.json', import.meta.url), 'utf8'));
const byId = new Map(roots.map((r) => [r.id, r]));
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const rows = [];
for (const e of cand.entries) for (const s of e.senses) {
  if (s.concept == null || !s.definitionZh) continue;
  const r = byId.get(s.concept); if (!r) continue;
  const nl = (r.lemma_zh || '') + '：' + s.definitionZh;
  rows.push({ nl: tok(nl), coord: tok(r.s3a + ':' + r.s3b), id: tok(r.id), lemma: tok(r.lemma_zh || '') });
}
const nlAvg = avg(rows.map((x) => x.nl)), coordAvg = avg(rows.map((x) => x.coord)), idAvg = avg(rows.map((x) => x.id)), lemmaAvg = avg(rows.map((x) => x.lemma));
const kbLemma = roots.reduce((a, r) => a + tok(r.lemma_zh || ''), 0);
const kbCoord = roots.reduce((a, r) => a + tok(r.s3a + ':' + r.s3b), 0);
const kbId = roots.reduce((a, r) => a + tok(r.id), 0);

const lex = loadLexicon();
const samples = ['学校明天开运动会。', '这家银行营业所早上九点开门。', '他干了一辈子革命工作。', '请把窗户打开，让空气流通。'];
const sent = samples.map((t) => {
  const m = mapText(t, lex, { segmentZh: false });
  return { text: t, rawTok: tok(t), coordTok: tok(m.roots.join(' ')), roots: m.roots.length, coverage: +m.coverage.toFixed(2) };
});

const out = {
  tokenizer: 'cl100k_base (gpt-tokenizer)',
  semanticApproval: false,
  conceptReference: {
    n: rows.length,
    avgTokens: { nlDefinition: +nlAvg.toFixed(2), coordinate: +coordAvg.toFixed(2), id: +idAvg.toFixed(2), lemmaZh: +lemmaAvg.toFixed(2) },
    medianNlTokens: median(rows.map((x) => x.nl)),
    savingsVsNlDefinition: { coordinate: +(1 - coordAvg / nlAvg).toFixed(3), id: +(1 - idAvg / nlAvg).toFixed(3) },
  },
  knowledgeBaseAggregate: {
    concepts: roots.length,
    totalTokens: { lemmaZh: kbLemma, coordinate: kbCoord, id: kbId },
    savingsIdVsLemma: +(1 - kbId / kbLemma).toFixed(3),
    note: '坐标相对裸中文词不更紧凑（中文 token 密集）；节约相对自然语释义而言。',
  },
  sentenceLevel: sent,
};
fs.writeFileSync(new URL('../../tmp/benefits-data.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));