// GCF-lite：迪文本体的传输/存储线编码（规格 §3.4）
//
// 定位：GCF 只用于传输/存储，不用于生成；生成侧恒为 JSON + GCD。
// 不变式：decode(encode(value)) 严格等于 value（无损、确定性）。
//
// 方言（GCF1）自定，语法极小、可单遍解析：
//   n           null
//   t / f       true / false
//   #<num>      数字（含 #NaN / #Inf / #-Inf）
//   "..."       字符串（转义 \\ \" \n \r \t）
//   [a,b,c]     数组
//   {k:v,...}   对象（键为裸标识符或带引号字符串）
//   +<id><value> 定义并登记：登记后返回该值（自足解码用）
//   @<id>       引用已登记的值（会话去重）
//
// 会话去重：同一 GcfSession 内重复出现的对象/数组以 @id 引用，
// 第 5 次重叠调用的成本可降到近乎只有引用本身（规格 §3.4 的 99% 节省语义）。

export const MAGIC = 'GCF1';
export const VERSION = 1;

/** 粗略 token 估算（无 tokenizer 依赖；中文按 1 字 ≈ 0.7 token，ASCII 4 字符 ≈ 1 token） */
export function estimateTokens(text) {
  if (!text) return 0;
  let cjk = 0;
  let other = 0;
  for (const ch of text) {
    if (/[\u3400-\u9FFF\uF900-\uFAFF]/.test(ch)) cjk += 1;
    else other += 1;
  }
  return Math.ceil(cjk * 0.7 + other / 4);
}

const BARE_KEY = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function canonical(value) {
  return JSON.stringify(value, (k, v) => {
    if (v === undefined) return '__undefined__';
    if (typeof v === 'number' && !Number.isFinite(v)) return `__num:${v}__`;
    return v;
  });
}

function isRefCountable(value) {
  return value !== null && typeof value === 'object';
}

function escapeString(s) {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
}

function unescapeString(s) {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = s[i + 1];
    i += 1;
    switch (next) {
      case 'n': out += '\n'; break;
      case 'r': out += '\r'; break;
      case 't': out += '\t'; break;
      case '"': out += '"'; break;
      case '\\': out += '\\'; break;
      default: throw new Error(`GCF_PARSE_ERROR: 非法转义 \\${next}`);
    }
  }
  return out;
}

function encodeNumber(num) {
  if (Number.isNaN(num)) return '#NaN';
  if (num === Infinity) return '#Inf';
  if (num === -Infinity) return '#-Inf';
  if (Object.is(num, -0)) return '#-0';
  return `#${String(num)}`;
}

/**
 * 会话：持有去重表与统计。编解码双方在同一会话中共享该表状态。
 */
export class GcfSession {
  constructor() {
    this.defs = [];
    this.canonIndex = new Map();
    this.hits = 0;
    this.defsCreated = 0;
    this.calls = 0;
  }

  /** 重置会话（双方必须同时重置，否则引用会错位） */
  reset() {
    this.defs = [];
    this.canonIndex.clear();
    this.hits = 0;
    this.defsCreated = 0;
    this.calls = 0;
  }

  /** 会话统计 */
  stats() {
    return {
      version: VERSION,
      defs: this.defs.length,
      defsCreated: this.defsCreated,
      dedupHits: this.hits,
      calls: this.calls,
      dedupRate: this.hits + this.defsCreated === 0
        ? 0
        : Number((this.hits / (this.hits + this.defsCreated)).toFixed(4)),
      /** 每次调用平均新建定义数（成本指标） */
      defsPerCall: this.calls === 0 ? 0 : Number((this.defsCreated / this.calls).toFixed(4)),
    };
  }
}

/**
 * 编码为 GCF1 文本。
 * @param {*} value
 * @param {GcfSession} [session]
 * @param {{dedup?:boolean}} [opts] dedup=false 时强制自足输出（每个复杂值都带定义）
 */
export function encode(value, session = new GcfSession(), opts = {}) {
  const dedup = opts.dedup !== false;
  const state = session ?? new GcfSession();

  function walk(v) {
    if (v === null) return 'n';
    if (v === true) return 't';
    if (v === false) return 'f';
    if (typeof v === 'number') return encodeNumber(v);
    if (typeof v === 'string') return `"${escapeString(v)}"`;
    if (typeof v === 'undefined') throw new TypeError('GCF 不支持 undefined；请用 null 表达缺失');
    if (typeof v === 'function' || typeof v === 'symbol' || typeof v === 'bigint') {
      throw new TypeError(`GCF 不支持的类型: ${typeof v}`);
    }

    const canon = canonical(v);
    const known = state.canonIndex.get(canon);
    if (dedup && known !== undefined) {
      state.hits += 1;
      return `@${known}`;
    }

    let body;
    if (Array.isArray(v)) {
      body = `[${v.map(walk).join(',')}]`;
    } else {
      const keys = Object.keys(v).filter((k) => v[k] !== undefined);
      const parts = keys.map((k) => {
        const key = BARE_KEY.test(k) ? k : `"${escapeString(k)}"`;
        return `${key}:${walk(v[k])}`;
      });
      body = `{${parts.join(',')}}`;
    }

    const id = state.defs.length;
    state.defs.push(v);
    state.canonIndex.set(canon, id);
    state.defsCreated += 1;
    return `+${id}${body}`;
  }

  const body = walk(value);
  state.calls += 1;
  const text = `${MAGIC}${body}`;
  return {
    text,
    stats: {
      version: VERSION,
      chars: text.length,
      tokensEst: estimateTokens(text),
      dedupHits: state.hits,
      defs: state.defs.length,
    },
  };
}

/**
 * 解码 GCF1 文本。
 * @param {string} text
 * @param {GcfSession} [session]
 */
export function decode(text, session = new GcfSession()) {
  const state = session ?? new GcfSession();
  if (typeof text !== 'string') throw new TypeError('decode 需要字符串');
  const trimmed = text.trim();
  if (!trimmed.startsWith(MAGIC)) {
    throw new Error(`GCF_MAGIC_MISMATCH: 期望前缀 ${MAGIC}，实际 ${trimmed.slice(0, 8)}`);
  }

  const src = trimmed.slice(MAGIC.length);
  let pos = 0;

  const fail = (msg) => {
    throw new Error(`GCF_PARSE_ERROR@${pos}: ${msg}`);
  };

  function parseValue() {
    if (pos >= src.length) fail('意外的输入结束');
    const ch = src[pos];

    if (ch === 'n') { pos += 1; return null; }
    if (ch === 't') { pos += 1; return true; }
    if (ch === 'f') { pos += 1; return false; }

    if (ch === '#') {
      const start = pos + 1;
      let end = start;
      while (end < src.length && /[-+.eE0-9A-Za-z]/.test(src[end])) end += 1;
      const raw = src.slice(start, end);
      pos = end;
      if (raw === 'NaN') return NaN;
      if (raw === 'Inf' || raw === '+Inf') return Infinity;
      if (raw === '-Inf') return -Infinity;
      if (raw === '-0') return -0;
      const num = Number(raw);
      if (Number.isNaN(num) && raw !== 'NaN') fail(`非法数字 ${raw}`);
      return num;
    }

    if (ch === '"') {
      const close = src.indexOf('"', pos + 1);
      // 处理转义引号：逐字符扫描
      let i = pos + 1;
      let raw = '';
      while (i < src.length) {
        const c = src[i];
        if (c === '\\') {
          raw += c + (src[i + 1] ?? '');
          i += 2;
          continue;
        }
        if (c === '"') break;
        raw += c;
        i += 1;
      }
      if (i >= src.length) fail('字符串未闭合');
      pos = i + 1;
      return unescapeString(raw);
    }

    if (ch === '[') {
      pos += 1;
      const arr = [];
      if (src[pos] === ']') { pos += 1; return arr; }
      for (;;) {
        arr.push(parseValue());
        if (src[pos] === ',') { pos += 1; continue; }
        if (src[pos] === ']') { pos += 1; return arr; }
        fail('数组缺少 , 或 ]');
      }
    }

    if (ch === '{') {
      pos += 1;
      const obj = {};
      if (src[pos] === '}') { pos += 1; return obj; }
      for (;;) {
        let key;
        if (src[pos] === '"') key = parseValue();
        else {
          const start = pos;
          while (pos < src.length && /[A-Za-z0-9_$]/.test(src[pos])) pos += 1;
          key = src.slice(start, pos);
          if (!key) fail('对象键缺失');
        }
        if (src[pos] !== ':') fail('对象键后缺少 :');
        pos += 1;
        obj[key] = parseValue();
        if (src[pos] === ',') { pos += 1; continue; }
        if (src[pos] === '}') { pos += 1; return obj; }
        fail('对象缺少 , 或 }');
      }
    }

    if (ch === '+') {
      const start = pos + 1;
      while (pos < src.length && /[0-9]/.test(src[++pos] ?? '')) { /* advance */ }
      const id = Number(src.slice(start, pos));
      if (!Number.isInteger(id) || id < 0) fail('非法定义编号');
      const value = parseValueAt();
      state.defs[id] = value;
      state.canonIndex.set(canonical(value), id);
      return value;
    }

    if (ch === '@') {
      const start = pos + 1;
      while (pos < src.length && /[0-9]/.test(src[++pos] ?? '')) { /* advance */ }
      const id = Number(src.slice(start, pos));
      if (!Number.isInteger(id) || id < 0) fail('非法引用编号');
      if (state.defs[id] === undefined) fail(`GCF_UNDEFINED_REF: @${id} 在当前会话中未定义`);
      state.hits += 1;
      return state.defs[id];
    }

    return fail(`无法识别的标记 '${ch}'`);
  }

  // 便于 +id 定义体复用同一解析器
  function parseValueAt() {
    return parseValue();
  }

  const value = parseValue();
  if (pos !== src.length) fail(`多余字符: ${JSON.stringify(src.slice(pos, pos + 16))}`);
  return value;
}

/**
 * JSON → GCF 的压缩收益对比（用于规格 §3.4 的量化核实）。
 */
export function compareToJson(value, session = new GcfSession()) {
  const json = JSON.stringify(value);
  const gcf = encode(value, session);
  const jsonTokens = estimateTokens(json);
  const gcfTokens = gcf.stats.tokensEst;
  return {
    jsonChars: json.length,
    gcfChars: gcf.text.length,
    jsonTokens,
    gcfTokens,
    savedTokens: jsonTokens - gcfTokens,
    savedRatio: jsonTokens === 0 ? 0 : Number((1 - gcfTokens / jsonTokens).toFixed(4)),
  };
}

/** 无损往返自检 */
export function roundTrip(value, session = new GcfSession()) {
  const enc = encode(value, session);
  const back = decode(enc.text, session);
  const ok = canonical(back) === canonical(value);
  return { ok, text: enc.text, value: back, stats: enc.stats };
}
