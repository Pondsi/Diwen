// 词根词典加载、索引与查询
// 词典文件：data/roots.json（100 条，5 个语义场 × 20，新增 50 条为 25 组互补成对）
// 每条词根由 (s3a, s3b) 唯一确定；组合空间 60 × 25 = 1500。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { S3A_MIN, S3A_MAX, S3B_MIN, S3B_MAX, NSM_BY_ID, BFO } from '../core/constants.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOTS_PATH = join(__dirname, '..', '..', 'data', 'roots.json');

let cache = null;

/** 读取并校验词典；首次调用后缓存 */
export function loadLexicon(path = ROOTS_PATH) {
  if (cache && path === ROOTS_PATH) return cache;
  if (!existsSync(path)) throw new Error(`词典文件不存在: ${path}`);
  const roots = JSON.parse(readFileSync(path, 'utf8'));
  const { valid, errors } = validateLexicon(roots);
  if (!valid) {
    const err = new Error(`词典校验失败（${errors.length} 项）:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    err.errors = errors;
    throw err;
  }
  const lex = buildIndex(roots);
  if (path === ROOTS_PATH) cache = lex;
  return lex;
}

/** 构建多路索引 */
export function buildIndex(roots) {
  const byPair = new Map();
  const byId = new Map();
  const byField = new Map();
  for (const r of roots) {
    byPair.set(`${r.s3a}:${r.s3b}`, r);
    byId.set(r.id, r);
    if (!byField.has(r.field)) byField.set(r.field, []);
    byField.get(r.field).push(r);
  }
  return {
    roots,
    size: roots.length,
    byPair,
    byId,
    byField,
    getPair: (s3a, s3b) => byPair.get(`${s3a}:${s3b}`) ?? null,
    getId: (id) => byId.get(id) ?? null,
    fields: () => [...byField.keys()],
  };
}

/** 词典结构校验（不依赖外部库） */
export function validateLexicon(roots) {
  const errors = [];
  if (!Array.isArray(roots)) return { valid: false, errors: ['roots.json 顶层必须是数组'] };

  const seenIds = new Set();
  const seenPairs = new Set();

  roots.forEach((r, i) => {
    const p = `roots[${i}]`;
    if (typeof r?.id !== 'number') errors.push(`${p}.id 必须是数字`);
    else if (seenIds.has(r.id)) errors.push(`${p}.id 重复: ${r.id}`);
    else seenIds.add(r.id);

    if (!Number.isInteger(r?.s3a) || r.s3a < S3A_MIN || r.s3a > S3A_MAX) {
      errors.push(`${p}.s3a 必须是 ${S3A_MIN}..${S3A_MAX} 的整数`);
    }
    if (!Number.isInteger(r?.s3b) || r.s3b < S3B_MIN || r.s3b > S3B_MAX) {
      errors.push(`${p}.s3b 必须是 ${S3B_MIN}..${S3B_MAX} 的整数`);
    }
    const pair = `${r?.s3a}:${r?.s3b}`;
    if (seenPairs.has(pair)) errors.push(`${p} (s3a,s3b) 组合重复: ${pair}`);
    else seenPairs.add(pair);

    if (!r?.lemma_en) errors.push(`${p}.lemma_en 缺失`);
    if (!r?.lemma_zh) errors.push(`${p}.lemma_zh 缺失`);
    if (!r?.field) errors.push(`${p}.field 缺失`);

    if (!r?.bfo_type || !BFO[r.bfo_type]) errors.push(`${p}.bfo_type 不是合法 BFO 节点: ${r?.bfo_type}`);

    if (!Array.isArray(r?.place) || r.place.length === 0) {
      errors.push(`${p}.place 必须是非空数组`);
    } else {
      r.place.forEach((pl, j) => {
        if (!/^[CLSTVXMKN]$/.test(pl?.role ?? '')) errors.push(`${p}.place[${j}].role 非法: ${pl?.role}`);
        if (!pl?.type || (!BFO[pl.type] && pl.type !== 'Any')) errors.push(`${p}.place[${j}].type 非法: ${pl?.type}`);
      });
    }

    if (Array.isArray(r?.nsm)) {
      r.nsm.forEach((n) => {
        if (!NSM_BY_ID[n]) errors.push(`${p}.nsm 含未知原语: ${n}`);
      });
    }
  });

  return { valid: errors.length === 0, errors };
}
