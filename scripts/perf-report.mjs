import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runPerfSuite, formatPerfReport } from '../src/bench/perf.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const r = runPerfSuite({ iterations: 20, sizes: [20, 100, 300, 1000], edgeCounts: [10, 100, 500] });
fs.writeFileSync(join(ROOT, 'perf-report.md'), formatPerfReport(r), 'utf8');
console.log(JSON.stringify({ rows: r.rows.length, heap: r.memoryMb }, null, 2));
