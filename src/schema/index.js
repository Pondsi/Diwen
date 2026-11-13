// Schema 加载与文档级校验入口
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validate, assertValid } from './validate.js';
import { checkStructure, TENSES, RELATION_TYPES, BFO_REF_TYPES, SCALAR_PATCH_FIELDS } from '../validate/structure.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** 冻结的 v6.0 GCD 兼容 Schema 原文 */
export const SCHEMA = JSON.parse(readFileSync(join(__dirname, 'diwen.schema.json'), 'utf8'));

// 单一来源：枚举/字段白名单以 validate/structure.js 为准，JSON 仅作快照与外部工具输入。
// 运行时覆盖后，改常量即改 Schema，避免两处手工同步漂移。
SCHEMA.properties.words.items.properties.tense.enum = [...TENSES];
SCHEMA.properties.relations.items.properties.type.enum = [...RELATION_TYPES];
SCHEMA.properties.words.items.properties.ref.properties.type.enum = [...BFO_REF_TYPES];
SCHEMA.properties.patch.items.properties.field.enum = [...SCALAR_PATCH_FIELDS];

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
