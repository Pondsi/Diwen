// 概念扩容：1403 -> 3000
// 1) 读取现有 roots.json，收集已用 (s3a,s3b) 与已用词形
// 2) 按语义场写入人工整理的候选概念（en/zh/bfo/nsm）
// 3) 分配空码位（优先复用已有 s3b，再铺新 s3a 60..127）
import fs from 'node:fs';

const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));

const usedPairs = new Set(roots.map((r) => r.s3a + ':' + r.s3b));
const usedEn = new Set(roots.map((r) => r.lemma_en.toLowerCase()));
const usedZh = new Set(roots.map((r) => r.lemma_zh));

const candidates = JSON.parse(fs.readFileSync(D + 'tmp/concept-candidates.json', 'utf8'));

const BFO_OK = new Set(['Entity','Continuant','Occurrent','IndependentContinuant','SpecificallyDependentContinuant',
  'GenericallyDependentContinuant','MaterialEntity','Object','ObjectAggregate','FiatObjectPart','Site','Quality',
  'Disposition','Role','Function','Process','ProcessBoundary','TemporalRegion','SpatiotemporalRegion','SpatialRegion']);
const NSM_OK = new Set('I,YOU,SOMEONE,PEOPLE,SOMETHING,BODY,THIS,THE_SAME,OTHER,ELSE,ANOTHER,ONE,TWO,SOME,ALL,MUCH,MANY,LITTLE,FEW,GOOD,BAD,BIG,SMALL,THINK,KNOW,WANT,DONT_WANT,FEEL,SEE,HEAR,SAY,WORDS,TRUE,DO,HAPPEN,MOVE,EXIST,HAVE,LIVE,DIE,TIME,NOW,BEFORE,AFTER,A_LONG_TIME,A_SHORT_TIME,FOR_SOME_TIME,MOMENT,PLACE,HERE,ABOVE,BELOW,FAR,NEAR,SIDE,INSIDE,TOUCH,NOT,MAYBE,CAN,BECAUSE,IF,VERY,MORE,LIKE'.split(','));

// 码位分配顺序：先在既有 s3b 上找空 s3a（0..127），再全域扫描
const s3bOrder = [];
for (let b = 0; b <= 24; b += 1) s3bOrder.push(b);
const freeSlots = [];
for (let a = 60; a <= 127; a += 1) for (const b of s3bOrder) if (!usedPairs.has(a + ':' + b)) freeSlots.push([a, b]);
for (let a = 0; a <= 127; a += 1) for (const b of s3bOrder) if (!usedPairs.has(a + ':' + b) && !(a >= 60)) freeSlots.push([a, b]);

let id = Math.max(...roots.map((r) => r.id));
const added = [];
const skipped = [];

for (const c of candidates) {
  const en = String(c.en || '').trim();
  const zh = String(c.zh || '').trim();
  const field = String(c.field || '').trim();
  const bfo = String(c.bfo || c.bfo_type || '').trim();
  if (!en || !zh) { skipped.push([en, zh, 'empty']); continue; }
  if (usedEn.has(en.toLowerCase())) { skipped.push([en, zh, 'dup-en']); continue; }
  if (usedZh.has(zh)) { skipped.push([en, zh, 'dup-zh']); continue; }
  if (!BFO_OK.has(bfo)) { skipped.push([en, zh, 'bad-bfo:' + bfo]); continue; }
  if (!field) { skipped.push([en, zh, 'no-field']); continue; }
  const slot = freeSlots.shift();
  if (!slot) { skipped.push([en, zh, 'no-slot']); continue; }
  const nsm = Array.isArray(c.nsm) && c.nsm.length ? c.nsm.filter((n) => NSM_OK.has(n)) : ['SOMETHING'];
  usedPairs.add(slot[0] + ':' + slot[1]);
  usedEn.add(en.toLowerCase());
  usedZh.add(zh);
  id += 1;
  added.push({
    id,
    s3a: slot[0],
    s3b: slot[1],
    field,
    lemma_en: en,
    lemma_zh: zh,
    bfo_type: bfo,
    place: [{ role: 'C', type: bfo }],
    nsm,
  });
}

const out = roots.concat(added);
out.forEach((r, i) => { r.id = i + 1; });
fs.writeFileSync(D + 'data/roots.json', JSON.stringify(out, null, 2) + '\n', 'utf8');

const fields = new Set(out.map((r) => r.field));
process.stdout.write(JSON.stringify({
  before: roots.length, after: out.length, added: added.length, skipped: skipped.length,
  fields: fields.size, maxS3a: Math.max(...out.map((r) => r.s3a)), sampleSkipped: skipped.slice(0, 8),
}, null, 2) + '\n');
