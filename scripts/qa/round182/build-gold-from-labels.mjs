// 从真实域 cases + pro/flash 盲标一致票构建 gold_A（义项级，含span/conceptId/domain）。
// 仅取 pro+flash 完全一致(unanimous)的例为 gold；分歧例剔除并计 pending（诚实留痕）。
// 用法：node tmp/goal-work/build-gold-from-labels.mjs <casesFile> <labelsDir> <outGold>
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const CASES = process.argv[2], LDIR = process.argv[3], OUT = process.argv[4];
if (!CASES || !LDIR || !OUT) { console.error('usage: build-gold-from-labels.mjs <casesFile> <labelsDir> <outGold>'); process.exit(1); }
const raw = readJ(CASES);
const cases = (Array.isArray(raw) ? raw : raw.cases).map((c) => ({ id: String(c.id), surface: c.surface, sentence: c.sentence || c.text, domain: c.domain || 'real' }));
const cand = readJ('data/zh-sense-candidates.json');
const idx = new Map(); for (const e of cand.entries) { const m = new Map(); for (const s of e.senses || []) m.set(s.sense_key, { concept: s.concept, verbatim: !!s.verbatim }); idx.set(e.surface, m); }
const dir = new URL(LDIR.endsWith('/') ? LDIR : LDIR + '/', D);
const files = fs.readdirSync(dir).filter((f) => f.startsWith('label-') && f.endsWith('.json'));
const sets = files.map((f) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')).labels || {});
const entries = []; let pending = 0, noSurface = 0;
for (const c of cases) {
  const votes = sets.map((s) => s[c.id]).filter((v) => v !== undefined);
  if (votes.length < sets.length || !votes.every((v) => v === votes[0])) { pending++; continue; }
  const sk = votes[0];
  const start = c.sentence.indexOf(c.surface);
  if (start < 0) { noSurface++; continue; }
  const span = [start, start + c.surface.length];
  let conceptId = null, verbatim = true;
  if (sk != null) { const hit = idx.get(c.surface)?.get(sk); if (hit) { conceptId = hit.concept == null ? null : hit.concept; verbatim = conceptId == null; } }
  entries.push({ id: c.id, text: c.sentence, surface: c.surface, sense_key: sk == null ? 'verbatim' : sk, span, conceptId, verbatim, domain: c.domain, polysemyDegree: (idx.get(c.surface)?.size || 1) });
}
const gold = { format: 'diwen-zh-sense-gold/1', sourceLanguage: 'zh', independentGold: true, semanticApproval: false, frozen: false,
  provenance: { source: raw.source || CASES, goldMethod: 'unanimous-consensus(' + files.map((f) => f.replace(/^label-|\.json$/g, '')).join('+') + ')', models: files, pendingDisagreement: pending, surfaceNotFound: noSurface, semanticApproval: false }, entries };
fs.writeFileSync(new URL(OUT, D), JSON.stringify(gold, null, 1));
console.log('gold_A entries=', entries.length, 'pending(分歧剔除)=', pending, 'surfaceNotFound=', noSurface, '/ total', cases.length);