#!/usr/bin/env node
// 类型自检脚本：tsc --strict 校验 types/index.d.ts（typescript 可用时）。
// 零依赖仓库中 typescript 为可选 devDependency；未安装则跳过并提示。
// 运行：npm run typecheck
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(import.meta.url);
let tscBin = null;
try { tscBin = join(dirname(req.resolve('typescript')), '..', 'bin', 'tsc'); } catch { /* 未安装 */ }
if (!tscBin || !existsSync(tscBin)) {
  console.log('typescript 未安装，跳过类型编译校验（可选：npm i -D typescript 后重跑）');
  process.exit(0);
}
const r = spawnSync(process.execPath, [tscBin, '-p', join(ROOT, 'types', 'tsconfig.json')], { cwd: ROOT, stdio: 'inherit', timeout: 120000 });
process.exit(r.status === null ? 1 : r.status);
