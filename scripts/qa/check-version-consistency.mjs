// 版本一致性门禁（round175，防复发）：发布/同步前校验文档版本表 == packages/*/package.json，
// 且共享文档 docs/ 与 public/docs/ 同文。只读，失败 exit 1（在 sync-repos 任何写操作之前）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJ = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const readT = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const pkgs = {
  diwen: 'packages/diwen/package.json',
  'diwen-mcp': 'packages/diwen-mcp/package.json',
  'diwen-dsh': 'packages/diwen-dsh/package.json',
};
const errors = [];
const versions = {};
for (const [name, p] of Object.entries(pkgs)) versions[name] = readJ(p).version;
function parseTable(txt) {
  const v = {};
  for (const name of Object.keys(pkgs)) {
    const re = new RegExp('\\|\\s*' + name.replace(/[-]/g, '\\-') + '\\s*\\|\\s*\\*\\*([0-9]+\\.[0-9]+\\.[0-9]+)\\*\\*');
    const m = txt.match(re);
    if (m) v[name] = m[1];
  }
  return v;
}
for (const doc of ['docs/PACKAGE-USAGE.md', 'public/docs/PACKAGE-USAGE.md']) {
  const v = parseTable(readT(doc));
  for (const name of Object.keys(pkgs)) {
    if (!v[name]) errors.push(`${doc}: 版本表缺 ${name} 行`);
    else if (v[name] !== versions[name]) errors.push(`${doc}: ${name} 表版本 ${v[name]} ≠ package.json ${versions[name]}`);
  }
}
for (const d of ['PACKAGE-USAGE.md', 'DSH-FORCE-USAGE.md']) {
  if (readT('docs/' + d) !== readT('public/docs/' + d)) errors.push(`docs/${d} 与 public/docs/${d} 不一致（共享文档须同文）`);
}
if (errors.length) {
  console.error('版本一致性门禁 FAIL:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log('版本一致性门禁 PASS:', JSON.stringify(versions), '+ 共享文档同文');