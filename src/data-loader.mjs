// 数据加载：data/roots.json 优先走 LMDB（data/lmdb/，由 scripts/pack-data.mjs 生成），
// LMDB 不可用/不匹配时回退 JSON 全量解析。对调用方返回与 JSON.parse 完全同构的记录数组。
//
// LMDB 布局（encoding: msgpack）：
//   data/lmdb/roots   id -> 根记录            （点查）
//   data/lmdb/fields  field -> id（dupSort）  （按语义场倒排）
// build-summary.json 记录 records / idOrder；idOrder='ascending' 时
// 按键升序遍历即可还原 roots.json 数组顺序（构建时校验过 id == 下标 + 1）。
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { dataDir } from './data-dir.js';

const require = createRequire(import.meta.url);
const isWin = process.platform === 'win32';

function samePath(a, b) {
  const ra = path.resolve(a);
  const rb = path.resolve(b);
  return isWin ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

let lmdbOpen = undefined; // undefined=未尝试, null=不可用, 否则为 lmdb.open
function tryLmdbOpen() {
  if (lmdbOpen === undefined) {
    try {
      lmdbOpen = require('lmdb').open;
    } catch {
      lmdbOpen = null;
    }
  }
  return lmdbOpen;
}

function lmdbPaths() {
  const dir = path.join(dataDir(), 'lmdb');
  return {
    dir,
    roots: path.join(dir, 'roots'),
    fields: path.join(dir, 'fields'),
    summary: path.join(dir, 'build-summary.json'),
  };
}

/** LMDB 可用性诊断（不打开数据库） */
export function lmdbStatus() {
  const p = lmdbPaths();
  if (!tryLmdbOpen()) return { available: false, reason: 'lmdb-module-missing', dir: p.dir };
  if (!existsSync(path.join(p.roots, 'data.mdb'))) return { available: false, reason: 'lmdb-not-built', dir: p.dir };
  if (!existsSync(p.summary)) return { available: false, reason: 'summary-missing', dir: p.dir };
  return { available: true, dir: p.dir };
}

/**
 * 优先 LMDB 的 roots.json 加载。
 * jsonPath 省略时取 data/roots.json（唯一命中 LMDB 快路径的路径）；
 * 其他路径（测试临时副本、私有词典等）始终走 JSON 解析，行为与旧实现一致。
 */
export function loadRoots(jsonPath) {
  const target = jsonPath || path.join(dataDir(), 'roots.json');
  if (samePath(target, path.join(dataDir(), 'roots.json'))) {
    try {
      const arr = loadRootsFromLmdb();
      if (arr) return arr;
    } catch {
      // LMDB 路径任何异常都回退 JSON
    }
  }
  if (!existsSync(target)) throw new Error(`词典文件不存在: ${target}`);
  return JSON.parse(readFileSync(target, 'utf8'));
}

function loadRootsFromLmdb() {
  const status = lmdbStatus();
  if (!status.available) return null;
  const p = lmdbPaths();
  const summary = JSON.parse(readFileSync(p.summary, 'utf8'));
  if (summary.idOrder !== 'ascending') return null; // 无法按键序还原数组顺序
  const open = tryLmdbOpen();
  const db = open({ path: p.roots, encoding: 'msgpack' });
  try {
    const out = [];
    let expectId = 1;
    for (const entry of db.getRange()) {
      const rec = entry.value;
      if (rec.id !== expectId) return null; // 顺序/连续性不符 → 回退 JSON
      out.push(rec);
      expectId++;
    }
    if (out.length !== summary.records) return null;
    return out;
  } finally {
    db.close();
  }
}

/**
 * 打开 LMDB 查询句柄（点查 / 按语义场倒排）。
 * 不可用时返回 null；调用方自行回退全量加载。
 */
export function openRootsDb() {
  const status = lmdbStatus();
  if (!status.available) return null;
  const p = lmdbPaths();
  const open = tryLmdbOpen();
  let roots;
  let fields;
  try {
    roots = open({ path: p.roots, encoding: 'msgpack' });
    fields = open({ path: p.fields, encoding: 'msgpack', dupSort: true });
  } catch {
    try { roots?.close(); } catch { /* 关闭失败忽略 */ }
    return null;
  }
  const summary = existsSync(p.summary) ? JSON.parse(readFileSync(p.summary, 'utf8')) : null;
  return {
    dir: p.dir,
    records: summary?.records ?? null,
    /** 按 id 点查；未命中返回 undefined */
    getById(id) { return roots.get(id); },
    /** 按语义场倒排：返回该 field 下全部 id */
    getIdsByField(field) { return [...(fields.getValues(field) || [])]; },
    /** 语义场名区间扫描 [start, end) */
    fieldRangeIds(start, end) {
      const ids = [];
      for (const entry of fields.getRange({ start, end })) ids.push(entry.value);
      return ids;
    },
    close() { try { roots.close(); } catch { /* 忽略 */ } try { fields.close(); } catch { /* 忽略 */ } },
  };
}
