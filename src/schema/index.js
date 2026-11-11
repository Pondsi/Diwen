// Schema 加载与文档级校验入口
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validate, assertValid } from './validate.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** 冻结的 v6.0 GCD 兼容 Schema 原文 */
export const SCHEMA = JSON.parse(readFileSync(join(__dirname, 'diwen.schema.json'), 'utf8'));

/** 校验顶层文档（reasoning + words） */
export function validateDocument(doc) {
  return validate(SCHEMA, doc);
}

export function assertDocument(doc) {
  return assertValid(SCHEMA, doc);
}

export { validate, assertValid };
