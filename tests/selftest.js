// 轻量自检入口：只跑核心不变式（图案库 / 词典 / 9 格往返），供 CI 快速门禁用。
// 全量检查见 tests/run-all.js。
import { verifyConstraints } from '../src/glyph/primitives.js';
import { loadLexicon } from '../src/lexicon/index.js';
import { roundTripWord } from '../src/render/index.js';
import { verifyS8 } from '../src/core/s8.js';
import { validateDocument } from '../src/schema/index.js';

const word = { s1: 'C_A', s2: 'A', s3a: 0, s3b: 0, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' };
const doc = { reasoning: '自检', words: [word] };

const results = [];

const gc = verifyConstraints();
results.push(['图案库约束', gc.ok && gc.minS3A >= 6 && gc.minS3B >= 6, `S3a=${gc.minS3A} S3b=${gc.minS3B}`]);

const lex = loadLexicon();
results.push(['词根词典', lex.size === 3046 && lex.fields().length === 194, `${lex.size} 条 / ${lex.fields().length} 场`]); // round132 虚增(3045)：3044→3045（T36）

const rt = roundTripWord(word);
results.push(['9 格往返', rt.ok && JSON.stringify(rt.word) === JSON.stringify(word), rt.errors.join('; ')]);

results.push(['S8 视觉校验', verifyS8(rt.cells?.[2]?.[2] ?? [], word), '']) ;

results.push(['Schema', validateDocument(doc).valid, '']);

let failed = 0;
for (const [name, ok, detail] of results) {
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed += 1;
}
if (failed > 0) {
  console.log(`\n失败 ${failed} 项`);
  process.exitCode = 1;
} else {
  console.log('\nSELFTEST OK');
}
