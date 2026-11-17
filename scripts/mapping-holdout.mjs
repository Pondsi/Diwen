// 留出集评测：检验别名/守卫是否过拟合到调参集。npm run mapping:holdout

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { evaluateMapping, formatMappingReport } from '../src/mapping/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(fs.readFileSync(join(ROOT, 'data', 'mapping-holdout.json'), 'utf8'));
const r = evaluateMapping(spec.cases, { lang: 'zh' });
fs.writeFileSync(join(ROOT, 'mapping-holdout-report.md'), formatMappingReport(r).replace('真实映射评测报告（基线）', '留出集评测报告（基线）'), 'utf8');
console.log(JSON.stringify({ cases: r.cases, p: r.precision, rec: r.recall, f1: r.f1, exact: r.exact, status: r.statusRate }, null, 2));
