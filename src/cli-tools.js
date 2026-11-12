// 迪文 CLI 增强工具：batch（目录批量）/ diff（文档差异）/ watch（目录监视）
// 设计要点：
//   - 纯函数为主，文件系统访问集中在小函数里，方便测试（临时目录）；
//   - watch 用轮询快照（mtime+size）而非 fs.watch —— 跨平台稳定、可注入 sleep 与有限轮次；
//   - 所有返回结构为普通对象，便于 CLI 打印与断言。
import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, resolve, dirname, extname, sep } from 'node:path';
import { validateDocument } from './schema/index.js';
import { checkTypes } from './validate/l2.js';
import { loadLexicon } from './lexicon/index.js';
import { loadFrames } from './frames/index.js';
import { renderDocument, toSVG } from './render/index.js';
import { diffDocument } from './codec/patch.js';

// ---------------------------------------------------------------------------
// batch
// ---------------------------------------------------------------------------

/**
 * 递归列出目录下的 JSON 文档文件（跳过 node_modules / .git / 输出目录）。
 * @param {string} dir 根目录
 * @param {object} [opts]
 * @param {string} [opts.ext='.json'] 扩展名过滤
 * @param {boolean} [opts.recursive=true] 是否递归
 * @param {string[]} [opts.skipDirs] 额外跳过的目录名
 * @returns {string[]} 绝对路径数组（按字典序）
 */
export function listJsonFiles(dir, opts = {}) {
  const ext = (opts.ext || '.json').toLowerCase();
  const recursive = opts.recursive !== false;
  const skip = new Set(['node_modules', '.git', ...(opts.skipDirs || [])]);
  const out = [];
  const walk = (d) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if (skip.has(e.name)) continue;
        if (recursive) walk(p);
      } else if (e.isFile() && extname(e.name).toLowerCase() === ext) {
        out.push(p);
      }
    }
  };
  walk(resolve(dir));
  return out.sort();
}

/**
 * 批量校验 + 渲染目录内文档。
 * @param {string} dir 输入目录
 * @param {object} [opts]
 * @param {string} [opts.outDir] 输出目录（写 SVG）；不传则不写盘
 * @param {string} [opts.ext='.json'] 扩展名
 * @param {boolean} [opts.recursive=true] 递归
 * @param {string} [opts.titlePrefix=''] SVG 标题前缀
 * @returns {{ok: boolean, rows: Array<object>, total: number, passed: number, failed: number}} 批量结果
 */
export function runBatch(dir, opts = {}) {
  const files = listJsonFiles(dir, opts);
  const outDir = opts.outDir ? resolve(opts.outDir) : null;
  const root = resolve(dir);
  const lex = loadLexicon();
  const frames = loadFrames().frames;
  const rows = [];

  for (const file of files) {
    const row = { file: relative(root, file).split(sep).join('/'), abs: file, ok: false, words: 0, bytes: 0, svg: null, errors: [] };
    let doc;
    try {
      doc = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    } catch (e) {
      row.errors.push(`JSON 解析失败: ${e.message}`);
      rows.push(row);
      continue;
    }
    const schema = validateDocument(doc);
    if (!schema.valid) {
      row.errors.push(...schema.errors.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
    }
    if (Array.isArray(doc?.words)) {
      const l2 = checkTypes(doc.words, { lexicon: lex, frames });
      if (!l2.ok) row.errors.push(...l2.violations.map((v) => `${v.type}${v.message ? ` ${v.message}` : ''}`));
      row.words = doc.words.length;
    } else {
      row.errors.push('words 必须是数组');
    }
    if (row.errors.length === 0) {
      const rendered = renderDocument(doc, { title: `${opts.titlePrefix || ''}${row.file}` });
      const svg = toSVG(doc, { title: `${opts.titlePrefix || ''}${row.file}` });
      row.svg = svg;
      row.bytes = svg.length;
      row.columns = rendered.layout.columns;
      row.rows = rendered.layout.rows;
      row.ok = true;
      if (outDir) {
        const target = join(outDir, `${row.file.replace(/\.json$/i, '')}.svg`);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, svg, 'utf8');
        row.out = target;
      }
    }
    rows.push(row);
  }

  const passed = rows.filter((r) => r.ok).length;
  return { ok: passed === rows.length, rows, total: rows.length, passed, failed: rows.length - passed };
}

/**
 * 批量结果 → 文本表格。
 * @param {{rows: Array<object>, total: number, passed: number, failed: number}} report runBatch 结果
 * @returns {string} 多行文本
 */
export function formatBatchTable(report) {
  const rows = (report && report.rows) || [];
  if (rows.length === 0) return '（目录内没有 .json 文档）';
  const nameW = Math.max(4, ...rows.map((r) => r.file.length));
  const head = `状态  ${'文件'.padEnd(nameW, ' ')}  词数  字节  说明`;
  const lines = [head, '-'.repeat(head.length)];
  for (const r of rows) {
    const status = r.ok ? 'OK  ' : 'FAIL';
    const note = r.ok ? `${r.columns ?? '?'}列×${r.rows ?? '?'}行` : r.errors.join('; ').slice(0, 80);
    lines.push(`${status}  ${r.file.padEnd(nameW, ' ')}  ${String(r.words).padStart(4, ' ')}  ${String(r.bytes).padStart(4, ' ')}  ${note}`);
  }
  lines.push('');
  lines.push(`合计 ${report.total} 个：通过 ${report.passed}，失败 ${report.failed}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// diff
// ---------------------------------------------------------------------------

/**
 * 两版文档差异：字段级变更 + 词级增删改，人类可读。
 * @param {object} prev 旧文档
 * @param {object} next 新文档
 * @returns {{changed: boolean, patch: object, ops: {mod: number, ins: number, del: number, doc: number}, lines: string[]}} 差异结果
 */
export function docDiff(prev, next) {
  const patch = diffDocument(prev, next);
  const w = patch.words || {};
  const mod = (w.mod || []).length;
  const ins = (w.ins || []).length;
  const del = (w.del || []).length;
  const docKeys = Object.keys(patch).filter((k) => k !== 'v' && k !== 'words');
  const lines = [];

  if (docKeys.length) {
    for (const k of docKeys) {
      if (patch[k] && typeof patch[k] === 'object' && 'set' in patch[k]) {
        lines.push(`文档字段 ${k}: ${JSON.stringify(patch[k].prev)} → ${JSON.stringify(patch[k].set ?? patch[k].next)}`);
      } else if (patch[k] && typeof patch[k] === 'object' && 'del' in patch[k]) {
        lines.push(`文档字段 ${k}: 删除（原 ${JSON.stringify(patch[k].del)}）`);
      } else {
        lines.push(`文档字段 ${k}: ${JSON.stringify(patch[k])}`);
      }
    }
  }
  for (const [idx, change] of w.mod || []) {
    const setObj = change.set || {};
    const parts = Object.entries(setObj).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
    const prevWord = Array.isArray(prev?.words) ? (prev.words[idx] || {}) : {};
    const before = Object.keys(setObj).map((k) => `${k}=${JSON.stringify(prevWord[k])}`).join(', ');
    lines.push(`词 ${idx}: 改 ${parts.join(', ')}${before ? `（原 ${before}）` : ''}`);
  }
  for (const [idx, word] of w.ins || []) {
    lines.push(`词 ${idx}: 新增 ${JSON.stringify(word)}`);
  }
  for (const idx of w.del || []) {
    lines.push(`词 ${idx}: 删除`);
  }
  const changed = lines.length > 0;
  if (!changed) lines.push('两版文档等价（无差异）');
  return { changed, patch, ops: { mod, ins, del, doc: docKeys.length }, lines };
}

// ---------------------------------------------------------------------------
// watch
// ---------------------------------------------------------------------------

/**
 * 目录快照：文件 → {mtimeMs, size}。
 * @param {string} dir 目录
 * @param {object} [opts] 同 listJsonFiles
 * @returns {Map<string, {mtimeMs: number, size: number}>} 快照
 */
export function snapshotDir(dir, opts = {}) {
  const root = resolve(dir);
  const map = new Map();
  for (const f of listJsonFiles(dir, opts)) {
    try {
      const st = statSync(f);
      map.set(relative(root, f).split(sep).join('/'), { mtimeMs: st.mtimeMs, size: st.size });
    } catch {
      // 文件在扫描与 stat 之间被删：忽略
    }
  }
  return map;
}

/**
 * 比较两个快照。
 * @param {Map<string, object>} prev 旧快照
 * @param {Map<string, object>} next 新快照
 * @returns {{added: string[], removed: string[], changed: string[]}} 变更集合
 */
export function diffSnapshots(prev, next) {
  const added = [];
  const removed = [];
  const changed = [];
  for (const [k, v] of next) {
    if (!prev.has(k)) added.push(k);
    else {
      const o = prev.get(k);
      if (o.mtimeMs !== v.mtimeMs || o.size !== v.size) changed.push(k);
    }
  }
  for (const k of prev.keys()) if (!next.has(k)) removed.push(k);
  return { added: added.sort(), removed: removed.sort(), changed: changed.sort() };
}

/**
 * 轮询监视：跑固定轮次（便于测试），每轮快照比较并回调。
 * @param {object} opts
 * @param {string} opts.dir 目录
 * @param {number} [opts.cycles=3] 轮次（含首轮基线）
 * @param {number} [opts.intervalMs=500] 间隔
 * @param {(delayMs: number) => Promise<void>} [opts.sleep] 注入 sleep
 * @param {(info: object) => void} [opts.onCycle] 每轮回调 {cycle, changes, snapshot}
 * @param {object} [opts.watchOpts] 传给 snapshotDir 的选项
 * @returns {Promise<{cycles: number, events: Array<object>}>} 事件序列
 */
export async function watchCycles(opts) {
  const dir = opts.dir;
  const cycles = Number.isInteger(opts.cycles) && opts.cycles > 0 ? opts.cycles : 3;
  const intervalMs = Number.isFinite(opts.intervalMs) && opts.intervalMs >= 0 ? opts.intervalMs : 500;
  const sleep = typeof opts.sleep === 'function' ? opts.sleep : (ms) => new Promise((r) => setTimeout(r, ms));
  const events = [];
  let prev = snapshotDir(dir, opts.watchOpts);
  if (opts.onCycle) opts.onCycle({ cycle: 0, changes: null, snapshot: prev });
  for (let i = 1; i < cycles; i += 1) {
    await sleep(intervalMs);
    const next = snapshotDir(dir, opts.watchOpts);
    const changes = diffSnapshots(prev, next);
    const event = { cycle: i, changes };
    events.push(event);
    if (opts.onCycle) opts.onCycle({ ...event, snapshot: next });
    prev = next;
  }
  return { cycles, events };
}

/**
 * 变更集合是否为空。
 * @param {{added: string[], removed: string[], changed: string[]}} changes 变更集合
 * @returns {boolean} 无任何变更
 */
export function isEmptyChanges(changes) {
  if (!changes) return true;
  return changes.added.length === 0 && changes.removed.length === 0 && changes.changed.length === 0;
}

/**
 * 变更集合 → 单行摘要。
 * @param {{added: string[], removed: string[], changed: string[]}} changes 变更集合
 * @returns {string} 摘要文本
 */
export function summarizeChanges(changes) {
  if (isEmptyChanges(changes)) return '无变更';
  const parts = [];
  if (changes.added.length) parts.push(`新增 ${changes.added.length}（${changes.added.slice(0, 5).join(', ')}）`);
  if (changes.removed.length) parts.push(`删除 ${changes.removed.length}（${changes.removed.slice(0, 5).join(', ')}）`);
  if (changes.changed.length) parts.push(`修改 ${changes.changed.length}（${changes.changed.slice(0, 5).join(', ')}）`);
  return parts.join('；');
}
