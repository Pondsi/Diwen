// 极简 JSON Schema 校验器（零依赖）
// 只实现迪文 GCD 兼容 Schema 实际用到的关键字：
//   type / enum / const / required / additionalProperties / properties /
//   items / minItems / maxItems / minimum / maximum / minLength / pattern
// 不实现 dependentSchemas / if-then —— 规格明确禁止使用（GCD 引擎不支持）。
// 复杂度 O(文档大小)，无递归深度风险（迪文 JSON 结构深度固定）。

const TYPE_CHECKS = {
  object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
  array: (v) => Array.isArray(v),
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  integer: (v) => typeof v === 'number' && Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean',
  null: (v) => v === null,
};

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

/**
 * 校验单个值。
 * @returns {{valid: boolean, errors: Array<{path: string, keyword: string, message: string}>}}
 */
export function validate(schema, value, path = '$', errors = []) {
  const push = (keyword, message) => errors.push({ path, keyword, message });

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = typeOf(value);
    const ok = types.some((t) => (t === 'number' ? actual === 'number' || actual === 'integer' : TYPE_CHECKS[t]?.(value)));
    if (!ok) {
      push('type', `期望 ${types.join('|')}，实际 ${actual}`);
      return { valid: false, errors }; // 类型不符，后续关键字无意义
    }
  }

  if (schema.const !== undefined && value !== schema.const) {
    push('const', `期望常量 ${JSON.stringify(schema.const)}，实际 ${JSON.stringify(value)}`);
  }

  if (schema.enum) {
    if (!schema.enum.includes(value)) {
      push('enum', `取值 ${JSON.stringify(value)} 不在闭集 [${schema.enum.slice(0, 6).join(',')}${schema.enum.length > 6 ? ',…' : ''}] 内`);
    }
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      push('minLength', `字符串长度 ${value.length} < ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      push('maxLength', `字符串长度 ${value.length} > ${schema.maxLength}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      push('pattern', `字符串不匹配 /${schema.pattern}/`);
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      push('minimum', `数值 ${value} < ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      push('maximum', `数值 ${value} > ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      push('minItems', `数组长度 ${value.length} < ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      push('maxItems', `数组长度 ${value.length} > ${schema.maxItems}`);
    }
    if (schema.items) {
      value.forEach((item, i) => validate(schema.items, item, `${path}[${i}]`, errors));
    }
  }

  if (TYPE_CHECKS.object(value)) {
    const props = schema.properties || {};
    for (const key of schema.required || []) {
      if (!(key in value)) push('required', `缺少必填字段 "${key}"`);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!(key in props)) push('additionalProperties', `不允许的字段 "${key}"（封闭对象）`);
      }
    }
    for (const [key, sub] of Object.entries(props)) {
      if (key in value) validate(sub, value[key], `${path}.${key}`, errors);
    }
  }

  return { valid: errors.length === 0, errors };
}

/** 便捷包装：抛异常或返回结果 */
export function assertValid(schema, value) {
  const res = validate(schema, value);
  if (!res.valid) {
    const detail = res.errors.map((e) => `${e.path}: [${e.keyword}] ${e.message}`).join('\n');
    const err = new Error(`迪文 JSON 不符合 Schema：\n${detail}`);
    err.errors = res.errors;
    throw err;
  }
  return res;
}

export default validate;
