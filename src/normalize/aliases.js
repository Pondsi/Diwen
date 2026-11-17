// 词根等价类：把"同一概念的多个词根写法"收敛到一个代表。
//
// 为什么单独一层：normalize 只处理表示层；同义是**词表断言**，
// 必须显式声明、可审计，不能靠启发式猜。
//
// 数据：data/root-aliases.json
//   { "version":1, "groups":[ ["s3a:s3b","s3a:s3b"], ... ] }  每组第一个是代表

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { dataDir } from '../data-dir.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ALIASES_PATH = join(dataDir(), 'root-aliases.json');

export function loadRootAliases(path = ALIASES_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function validateAliases(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return { valid: false, errors: ['别名库必须是对象'] };
  const groups = Array.isArray(data.groups) ? data.groups : [];
  const seen = new Set();
  groups.forEach((g, i) => {
    if (!Array.isArray(g) || g.length < 2) {
      errors.push('groups[' + i + '] 至少需要 2 个成员');
      return;
    }
    for (const m of g) {
      if (typeof m !== 'string' || !/^\d+:\d+$/.test(m)) {
        errors.push('groups[' + i + '] 成员必须是 "s3a:s3b" 形式');
      } else if (seen.has(m)) {
        errors.push('成员重复登记：' + m);
      } else {
        seen.add(m);
      }
    }
  });
  return { valid: errors.length === 0, errors };
}

/** "s3a:s3b" → 代表键 */
export function aliasIndex(data) {
  const map = new Map();
  for (const g of (data && data.groups) || []) {
    const head = g[0];
    for (const m of g) map.set(m, head);
  }
  return map;
}

/** 把文档中所有词的词根替换为代表键（保持顺序与其他字段） */
export function applyAliases(doc, data) {
  const idx = aliasIndex(data);
  if (!doc || !Array.isArray(doc.words)) return doc;
  return {
    ...doc,
    words: doc.words.map((w) => {
      if (!w || !Number.isInteger(w.s3a) || !Number.isInteger(w.s3b)) return w;
      const key = w.s3a + ':' + w.s3b;
      const head = idx.get(key);
      if (!head) return w;
      const [a, b] = head.split(':').map(Number);
      return { ...w, s3a: a, s3b: b };
    }),
  };
}
