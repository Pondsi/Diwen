// 流程整改（2026-11-17 合规审核缺口1）：standalone 测试套件批量回归
// 用法：node tests/run-standalone.mjs ；全部通过 exit 0，任一失败 exit 1
// 背景：npm test 只跑 run-all.js（737项）；第103轮③落地后 standalone 套件隐性破损未被发现。
// 从第105轮起，每轮回归固定执行 npm test + 本脚本。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const skip = new Set(['run-all.js', 'run-standalone.mjs']);
const files = fs.readdirSync(dir)
  .filter((f) => /\.(mjs|js)$/.test(f) && !skip.has(f))
  .sort();

const results = [];
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8', timeout: 900000 }); // 规模感知：词库 21.8 万概念/79MB 后，KPI 类测试合法耗时 2–10 分钟（120s/600s 均出现过 SIGTERM 误判；并发负载下 zh-coverage-kpi 实测可超 600s）
  results.push({ file: f, exit: r.status, signal: r.signal });
  const mark = r.status === 0 ? 'PASS' : `FAIL(exit=${r.status},signal=${r.signal})`;
  console.log(`${mark}  ${f}`);
}
const failed = results.filter((r) => r.exit !== 0);
console.log(`\nstandalone: 通过 ${results.length - failed.length}/${results.length}`);
if (failed.length) {
  console.log('失败清单: ' + failed.map((r) => r.file).join(', '));
  process.exit(1);
}
