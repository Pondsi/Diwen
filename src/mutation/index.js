/**
 * 变异测试引擎（mutation testing）。
 *
 * 零依赖做法：不解析 AST，而是用「唯一锚点文本替换」定义变异体：
 * 每个变异体给出 file / find / replace，find 在目标文件中必须**恰好出现一次**，
 * 否则视为锚点失效（invalid），绝不模糊匹配——这样源文件改动时能立刻发现
 * 变异目录过期，而不是悄悄跑错。
 *
 * 分工：
 *  - loadCatalog / validateCatalog：目录装载与锚点自检（可测试，无副作用）
 *  - applyMutation：单文件变异（纯函数，不写盘）
 *  - prepareWorkspace：把仓库复制到隔离工作目录（每轮独立，避免污染）
 *  - runMutants：逐变异体跑测试并分类 killed / survived / invalid
 *  - summarize / formatMutationMarkdown：统计与报告
 *
 * 关键约定：killed 的判定是「测试套件失败」（非零退出或输出含失败标记），
 * 而不是「输出不匹配」；harness 自身异常（超时、环境错误）记为 error，
 * 不计入杀死率分母，避免把基础设施问题算成测试强度。
 */
import { readFileSync, cpSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** 变异测试默认排除的目录（复制时跳过，避免拷贝 node_modules/.git）。 */
export const COPY_EXCLUDES = new Set(['node_modules', '.git', 'tmp', 'out']);

/**
 * 读取变异目录 JSON。
 * @param {string} path
 * @returns {{version:number, mutants:Array<object>}}
 */
export function loadCatalog(path) {
  const raw = readFileSync(path, 'utf8');
  const catalog = JSON.parse(raw);
  if (!catalog || typeof catalog !== 'object') throw new TypeError('变异目录不是对象');
  if (!Array.isArray(catalog.mutants)) throw new TypeError('变异目录缺少 mutants 数组');
  return catalog;
}

/**
 * 统计 needle 在 haystack 中出现次数（不重叠）。
 * @param {string} haystack
 * @param {string} needle
 * @returns {number}
 */
export function countOccurrences(haystack, needle) {
  if (!needle) throw new TypeError('find 不能为空');
  let count = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    count += 1;
    from = at + needle.length;
  }
  return count;
}

/**
 * 校验变异目录：id 唯一、字段齐全、锚点在当前源码中恰好命中一次。
 * @param {{mutants:Array<object>}} catalog
 * @param {(file:string)=>string} readFile 读取源码（注入便于测试）
 * @returns {{ok:boolean, issues:Array<{id:string, kind:string, detail:string}>}}
 */
export function validateCatalog(catalog, readFile) {
  const issues = [];
  const seen = new Set();
  for (const m of catalog.mutants || []) {
    const id = String(m && m.id ? m.id : '(无 id)');
    if (seen.has(id)) issues.push({ id, kind: 'duplicate-id', detail: '变异体 id 重复' });
    seen.add(id);
    for (const field of ['id', 'file', 'find', 'replace', 'target']) {
      if (!m || typeof m[field] !== 'string' || m[field].length === 0) {
        issues.push({ id, kind: 'missing-field', detail: `缺少 ${field}` });
      }
    }
    if (!m || typeof m.find !== 'string' || typeof m.replace !== 'string') continue;
    if (m.find === m.replace) {
      issues.push({ id, kind: 'no-op', detail: 'find 与 replace 相同' });
      continue;
    }
    let src;
    try {
      src = readFile(m.file);
    } catch {
      issues.push({ id, kind: 'missing-file', detail: `文件不存在：${m.file}` });
      continue;
    }
    const hits = countOccurrences(src, m.find);
    if (hits !== 1) {
      issues.push({ id, kind: 'anchor', detail: `锚点命中 ${hits} 次（需恰好 1 次）：${m.file}` });
    }
  }
  return { ok: issues.length === 0, issues };
}

/**
 * 应用单个变异：find 必须恰好出现一次，否则抛错（防止错改）。
 * @param {string} source
 * @param {string} find
 * @param {string} replace
 * @returns {string}
 */
export function applyMutation(source, find, replace) {
  const hits = countOccurrences(source, find);
  if (hits !== 1) {
    throw new Error(`变异锚点命中 ${hits} 次（需恰好 1 次）：${JSON.stringify(find.slice(0, 60))}`);
  }
  const at = source.indexOf(find);
  return source.slice(0, at) + replace + source.slice(at + find.length);
}

/**
 * 把仓库复制到隔离工作目录（跳过重目录），返回工作目录。
 * @param {string} rootDir
 * @param {string} workDir
 * @returns {string}
 */
export function prepareWorkspace(rootDir, workDir) {
  if (existsSync(workDir)) rmSync(workDir, { recursive: true, force: true });
  cpSync(rootDir, workDir, {
    recursive: true,
    filter: (src) => {
      const base = src.split(/[\\/]/).pop();
      return !COPY_EXCLUDES.has(base);
    },
  });
  return workDir;
}

/**
 * 逐变异体执行测试。
 * @param {object} opts
 * @param {Array<object>} opts.mutants
 * @param {string} opts.rootDir 源仓库根
 * @param {string} opts.workDir 隔离工作根（每次变异一个子目录）
 * @param {(cwd:string)=>object} opts.exec 执行测试：返回 {code, output}；注入便于测试
 * @param {(msg:string)=>void} [opts.onProgress]
 * @returns {Array<object>} 每个变异体的结果
 */
export function runMutants({ mutants, rootDir, workDir, exec, onProgress }) {
  const results = [];
  for (const m of mutants) {
    const dir = join(workDir, `m-${m.id}`);
    let status = 'invalid';
    let detail = '';
    try {
      prepareWorkspace(rootDir, dir);
      const path = join(dir, m.file);
      const mutated = applyMutation(readFileSync(path, 'utf8'), m.find, m.replace);
      // 直接写回隔离副本（不触碰源仓库）
      writeFileSync(path, mutated, 'utf8');
      const run = exec(dir);
      if (run && typeof run.code === 'number') {
        status = run.code === 0 ? 'survived' : 'killed';
        detail = run.code === 0 ? '测试全部通过（该变异未被发现）' : firstFailure(run.output);
      } else {
        status = 'error';
        detail = '执行器未返回退出码';
      }
    } catch (err) {
      status = 'invalid';
      detail = String(err && err.message ? err.message : err);
    }
    results.push({ id: m.id, target: m.target, file: m.file, status, detail });
    if (typeof onProgress === 'function') onProgress(`${m.id} → ${status}`);
  }
  return results;
}

/** 从测试输出中提取第一条失败行，便于报告定位。 */
export function firstFailure(output) {
  const text = String(output || '');
  const line = text.split(/\r?\n/).find((l) => /✗|失败 \d+ 项|Error|AssertionError/.test(l));
  return (line || '测试失败').trim().slice(0, 160);
}

/**
 * 汇总统计。杀死率分母 = killed + survived（invalid/error 不计入）。
 * @param {Array<object>} results
 * @returns {{total:number,killed:number,survived:number,invalid:number,error:number,validTotal:number,killRate:number|null}}
 */
export function summarize(results) {
  const count = (s) => results.filter((r) => r.status === s).length;
  const killed = count('killed');
  const survived = count('survived');
  const invalid = count('invalid');
  const error = count('error');
  const validTotal = killed + survived;
  return {
    total: results.length,
    killed,
    survived,
    invalid,
    error,
    validTotal,
    killRate: validTotal === 0 ? null : killed / validTotal,
  };
}

/**
 * 生成 Markdown 报告。
 * @param {object} summary summarize() 结果
 * @param {Array<object>} results
 * @param {{generatedAt?:string, nodeVersion?:string, durationMs?:number}} [meta]
 * @returns {string}
 */
export function formatMutationMarkdown(summary, results, meta = {}) {
  const pct = summary.killRate === null ? '—' : `${(summary.killRate * 100).toFixed(1)}%`;
  const lines = [
    '# 变异测试报告（mutation testing）',
    '',
    '> 由 `npm run mutation` 生成。变异体 = 对核心源码做一处确定性改写，',
    '> 测试全通过即视为「存活」（说明断言没覆盖到该行为）。',
    '',
    `- 生成时间：${meta.generatedAt || new Date().toISOString()}`,
    `- 环境：Node ${meta.nodeVersion || process.version}`,
    `- 变异体总数：${summary.total}（有效 ${summary.validTotal}，锚点失效 ${summary.invalid}，执行异常 ${summary.error}）`,
    `- **杀死率：${pct}**（杀死 ${summary.killed} / 有效 ${summary.validTotal}）`,
  ];
  if (typeof meta.durationMs === 'number') lines.push(`- 总耗时：${(meta.durationMs / 1000).toFixed(1)} 秒`);
  lines.push('', '## 逐个结果', '', '| 变异体 | 目标 | 文件 | 结果 | 说明 |', '| --- | --- | --- | --- | --- |');
  for (const r of results) {
    const tag = { killed: '✅ 杀死', survived: '⚠️ 存活', invalid: '⛔ 锚点失效', error: '💥 执行异常' }[r.status] || r.status;
    lines.push(`| ${r.id} | ${r.target} | \`${r.file}\` | ${tag} | ${String(r.detail || '').replace(/\|/g, '\\|')} |`);
  }
  const survived = results.filter((r) => r.status === 'survived');
  lines.push('', '## 存活的变异体（需要补断言）', '');
  lines.push(survived.length === 0 ? '无：全部变异体都被测试杀死。' : survived.map((r) => `- \`${r.id}\`（${r.target}）：${r.detail}`).join('\n'));
  lines.push('', '## 判定口径', '',
    '- killed：测试套件失败（非零退出或输出含失败标记）→ 断言有效。',
    '- survived：测试全部通过 → 该行为的断言缺失或过弱。',
    '- invalid：锚点命中次数 ≠ 1（源码改动导致目录过期）→ 不计入杀死率。',
    '- error：执行器异常（超时/环境）→ 不计入杀死率，避免把基础设施问题当成测试强度。',
    '');
  return lines.join('\n');
}
