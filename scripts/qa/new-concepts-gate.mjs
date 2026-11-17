import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rootDir = resolve(import.meta.dirname, '..', '..');
const roots = JSON.parse(readFileSync(resolve(rootDir, 'data', 'roots.json'), 'utf8'));
const draft = JSON.parse(readFileSync(resolve(rootDir, 'tmp', 'new-concepts.json'), 'utf8'));
const validFields = new Set(roots.map((x) => x.field));
const validBfo = new Set(roots.map((x) => x.bfo_type));
const validFieldBfo = new Set(roots.map((x) => `${x.field}\u0000${x.bfo_type}`));
const validNsm = new Set(roots.flatMap((x) => x.nsm ?? []));
const rootIds = new Set(roots.map((x) => x.id));
const rootPairs = new Set(roots.map((x) => `${x.s3a}:${x.s3b}`));
const rootLemmaEn = new Set(roots.map((x) => x.lemma_en));
const rootLemmaZh = new Set(roots.map((x) => x.lemma_zh));
const orderedDraft = [...draft].sort((a, b) => a.id - b.id);
const lastRoot = roots.reduce((a, b) => (a.id > b.id ? a : b));
const seenDraftPairs = new Set();
const seenDraftLemmaEn = new Set();
const seenDraftLemmaZh = new Set();

const errors = [];
for (let index = 0; index < orderedDraft.length; index += 1) {
  const item = orderedDraft[index];
  const expectedId = lastRoot.id + index + 1;
  const linearPair = lastRoot.s3a * 25 + lastRoot.s3b + index + 1;
  const expectedS3a = Math.floor(linearPair / 25);
  const expectedS3b = linearPair % 25;
  if (item.id !== expectedId) errors.push({ id: item.id, code: 'ID_DISCONTIGUOUS', value: item.id, expected: expectedId });
  if (item.s3a !== expectedS3a || item.s3b !== expectedS3b) {
    errors.push({ id: item.id, code: 'PAIR_DISCONTIGUOUS', value: `${item.s3a}:${item.s3b}`, expected: `${expectedS3a}:${expectedS3b}` });
  }
  const pair = `${item.s3a}:${item.s3b}`;
  if (rootPairs.has(pair) || seenDraftPairs.has(pair)) errors.push({ id: item.id, code: 'PAIR_DUPLICATE', value: pair });
  if (rootIds.has(item.id)) errors.push({ id: item.id, code: 'ID_DUPLICATE', value: item.id });
  if (rootLemmaEn.has(item.lemma_en) || seenDraftLemmaEn.has(item.lemma_en)) errors.push({ id: item.id, code: 'LEMMA_EN_DUPLICATE', value: item.lemma_en });
  if (rootLemmaZh.has(item.lemma_zh) || seenDraftLemmaZh.has(item.lemma_zh)) errors.push({ id: item.id, code: 'LEMMA_ZH_DUPLICATE', value: item.lemma_zh });
  seenDraftPairs.add(pair);
  seenDraftLemmaEn.add(item.lemma_en);
  seenDraftLemmaZh.add(item.lemma_zh);
  if (!validFields.has(item.field)) errors.push({ id: item.id, code: 'FIELD_UNKNOWN', value: item.field });
  if (!validBfo.has(item.bfo_type)) errors.push({ id: item.id, code: 'BFO_UNKNOWN', value: item.bfo_type });
  if (validFields.has(item.field) && validBfo.has(item.bfo_type)
      && !validFieldBfo.has(`${item.field}\u0000${item.bfo_type}`)) {
    errors.push({ id: item.id, code: 'FIELD_BFO_UNSEEN', value: `${item.field} × ${item.bfo_type}` });
  }
  for (const primitive of item.nsm ?? []) {
    if (!validNsm.has(primitive)) errors.push({ id: item.id, code: 'NSM_UNKNOWN', value: primitive });
  }
}

const nonObject = draft.filter((x) => x.bfo_type !== 'Object').length;
const informativeNsm = draft.filter((x) => !(x.nsm?.length === 1 && x.nsm[0] === 'SOMETHING')).length;
if (draft.length >= 20 && nonObject === 0) errors.push({ code: 'BFO_COLLAPSE', detail: 'all draft concepts are Object' });
if (draft.length >= 20 && informativeNsm / draft.length < 0.1) {
  errors.push({ code: 'NSM_COLLAPSE', detail: 'fewer than 10% use an informative NSM set' });
}

const report = {
  draftCount: draft.length,
  valid: errors.length === 0,
  counts: {
    totalErrors: errors.length,
    unknownField: errors.filter((x) => x.code === 'FIELD_UNKNOWN').length,
    unknownBfo: errors.filter((x) => x.code === 'BFO_UNKNOWN').length,
    unknownNsm: errors.filter((x) => x.code === 'NSM_UNKNOWN').length,
    unseenFieldBfo: errors.filter((x) => x.code === 'FIELD_BFO_UNSEEN').length,
    discontinuousIds: errors.filter((x) => x.code === 'ID_DISCONTIGUOUS').length,
    discontinuousPairs: errors.filter((x) => x.code === 'PAIR_DISCONTIGUOUS').length,
    duplicateIds: errors.filter((x) => x.code === 'ID_DUPLICATE').length,
    duplicatePairs: errors.filter((x) => x.code === 'PAIR_DUPLICATE').length,
    duplicateLemmaEn: errors.filter((x) => x.code === 'LEMMA_EN_DUPLICATE').length,
    duplicateLemmaZh: errors.filter((x) => x.code === 'LEMMA_ZH_DUPLICATE').length,
    nonObject,
    informativeNsm,
  },
  sampleErrors: errors.slice(0, 20),
};
console.log(JSON.stringify(report, null, 2));
const expectInvalid = process.argv.includes('--expect-invalid');
if (expectInvalid) {
  if (report.valid) process.exitCode = 3;
} else if (!report.valid) {
  process.exitCode = 2;
}
