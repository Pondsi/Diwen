// GCF 会话去重收益报告：npm run gcf:dedup

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { benchmarkDedup, formatDedupReport } from '../src/codec/bench.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const W = (i) => ({ s1: 'S_A', s2: 'A', s3a: i % 60, s3b: i % 25, s4: 'OBS', s5: 'LG', s6: i === 0 ? 'PRED' : 'ARG', s7: 'N' });
const shared = Array.from({ length: 12 }, (_, i) => W(i));
const docs = Array.from({ length: 20 }, (_, k) => ({ reasoning: '第 ' + k + ' 份记录', pragmatics: { class: 'ASSERTIVE', force: 'high' }, words: shared }));

const r = benchmarkDedup(docs, { rounds: 5 });
fs.writeFileSync(join(ROOT, 'gcf-dedup-report.md'), formatDedupReport(r), 'utf8');
console.log(JSON.stringify({ jsonChars: r.jsonChars, first: r.firstRoundChars, last: r.lastRoundChars, saving: r.secondRoundSaving, stats: r.sessionStats }, null, 2));
