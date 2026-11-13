// Schema 加载与文档级校验入口
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validate, assertValid } from './validate.js';
import { checkStructure } from '../validate/structure.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** 冻结的 v6.0 GCD 兼容 Schema 原文 */
export const SCHEMA = JSON.parse(readFileSync(join(__dirname, 'diwen.schema.json'), 'utf8'));

/** 校验顶层文档（reasoning + words + 可选结构字段） */
export function validateDocument(doc) {
  const r = validate(SCHEMA, doc);
  if (!r.valid) return r;
  // L1 通过后再做结构层检查：scope 越界/自指/成环、tense/time 取值
  const s = checkStructure(doc && doc.words, doc && doc.relations, doc && doc.patch);
  if (s.valid) return r;
  return { valid: false, errors: r.errors.concat(s.errors) };
}

export function assertDocument(doc) {
  return assertValid(SCHEMA, doc);
}

export { validate, assertValid };
export { checkStructure } from '../validate/structure.js';
