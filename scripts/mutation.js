#!/usr/bin/env node
/**
 * 变异测试入口：npm run mutation
 *
 * 流程：校目录锚点 → 逐变异体复制仓库、改写一处、跑 tests/run-all.js
 *      → 统计杀死率 → 写 mutation.md → 打印摘要。
 * 退出码：全部有效变异体都被杀死（killRate === 1）才返回 0，否则 1（便于 CI 门禁）。
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  loadCatalog, validateCatalog, runMutants, summarize, formatMutationMarkdown,
} from '../src/mutation/index.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = join(ROOT, 'data', 'mutants.json');
const WORK = join(tmpdir(), `diwen-mutation-${process.pid}`);
const REPORT = join(ROOT, 'mutation.md');

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const catalog = loadCatalog(CATALOG);

const validation = validateCatalog(catalog, read);
if (!validation.ok) {
  console.error('变异目录校验失败：');
  for (const issue of validation.issues) console.error(`  - [${issue.kind}] ${issue.id}: ${issue.detail}`);
  process.exitCode = 2;
} else {
  const started = Date.now();
  const results = runMutants({
    mutants: catalog.mutants,
    rootDir: ROOT,
    workDir: WORK,
    exec: (cwd) => {
      const run = spawnSync(process.execPath, ['tests/run-all.js'], {
        cwd, encoding: 'utf8', timeout: 300_000,
      });
      const output = `${run.stdout || ''}${run.stderr || ''}`;
      const code = typeof run.status === 'number' ? run.status : 1;
      return { code, output };
    },
    onProgress: (line) => console.log(line),
  });
  const summary = summarize(results);
  const durationMs = Date.now() - started;
  const markdown = formatMutationMarkdown(summary, results, {
    generatedAt: new Date().toISOString(),
    nodeVersion: process.version,
    durationMs,
  });
  const { writeFileSync, mkdirSync } = await import('node:fs');
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, markdown, 'utf8');
  rmSync(WORK, { recursive: true, force: true });
  console.log('');
  console.log(`有效 ${summary.validTotal} / 总数 ${summary.total}，杀死 ${summary.killed}，存活 ${summary.survived}，锚点失效 ${summary.invalid}，异常 ${summary.error}`);
  console.log(`杀死率 ${summary.killRate === null ? '—' : (summary.killRate * 100).toFixed(1) + '%'}，耗时 ${(durationMs / 1000).toFixed(1)} 秒 → ${REPORT}`);
  process.exitCode = summary.survived === 0 && summary.invalid === 0 && summary.error === 0 ? 0 : 1;
}
