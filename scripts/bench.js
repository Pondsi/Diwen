// 基准运行器：node scripts/bench.js → 生成 bench.md（深度/宽度增长曲线）
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBenchmark, formatBenchMarkdown } from '../src/compose/bench.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const result = runBenchmark({ iterationsDepth: 500, iterationsWidth: 100 });
const md = formatBenchMarkdown(result, {
  at: new Date().toISOString(),
  node: process.version,
});
writeFileSync(join(ROOT, 'bench.md'), md, 'utf8');
console.log('bench.md 已生成');
console.log(`深度档 ${result.depth.length} 行 / 宽度档 ${result.width.length} 行`);
