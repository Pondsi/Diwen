// 混合知识库：迪文结构化条目 + 原文回退条目 + StructGuard 三态门控
// （规格 §七 / §九 第 10 项）
//
// 设计要点：结构化条目可被机器精确检索与校验；原文条目保留模糊性，
// 仅在结构化门控失败时回退，避免"强行结构化"造成的信息损失。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const KB_PATH = join(__dirname, '..', '..', 'data', 'kb.json');

/** 门控三态 */
export const GUARD_STATES = ['STRUCTURED', 'FALLBACK_TEXT', 'REJECT'];

function normalize(s) {
  return String(s).toLowerCase().normalize('NFKC');
}

/** 简易倒排索引（空格/CJK 二元切分） */
function termsOf(text) {
  const out = new Set();
  const norm = normalize(text);
  for (const word of norm.split(/[\s,.;:!?，。；：！？、（）()\[\]{}"'`]+/)) {
    if (!word) continue;
    out.add(word);
    if (/[\u3400-\u9FFF]/.test(word)) {
      for (let i = 0; i < word.length - 1; i += 1) out.add(word.slice(i, i + 2));
    }
  }
  return out;
}

export class KnowledgeBase {
  constructor(entries = []) {
    this.entries = [];
    this.index = new Map();
    for (const e of entries) this.add(e);
  }

  static load(path = KB_PATH) {
    if (!existsSync(path)) return new KnowledgeBase([]);
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    return new KnowledgeBase(Array.isArray(raw) ? raw : raw.entries ?? []);
  }

  save(path = KB_PATH) {
    writeFileSync(path, JSON.stringify(this.entries, null, 2), 'utf8');
    return this.entries.length;
  }

  add(entry) {
    if (!entry?.id) throw new Error('知识库条目必须有 id');
    if (this.entries.some((e) => e.id === entry.id)) throw new Error(`知识库条目 id 重复: ${entry.id}`);
    if (!['structured', 'raw'].includes(entry.kind)) throw new Error(`条目 kind 必须是 structured 或 raw: ${entry.id}`);
    const record = {
      id: entry.id,
      kind: entry.kind,
      text: entry.text ?? '',
      diwen: entry.diwen ?? null,
      tags: entry.tags ?? [],
      createdAt: entry.createdAt ?? new Date().toISOString(),
    };
    this.entries.push(record);
    const idx = this.entries.length - 1;
    const bag = new Set([...termsOf(record.text), ...record.tags.flatMap((t) => [...termsOf(t)])]);
    for (const t of bag) {
      if (!this.index.has(t)) this.index.set(t, new Set());
      this.index.get(t).add(idx);
    }
    return record;
  }

  /** 原始检索：返回命中的条目与得分 */
  search(query, opts = {}) {
    const limit = opts.limit ?? 10;
    const q = termsOf(query);
    const scores = new Map();
    for (const t of q) {
      const hits = this.index.get(t);
      if (!hits) continue;
      for (const i of hits) scores.set(i, (scores.get(i) ?? 0) + 1);
    }
    return [...scores.entries()]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, limit)
      .map(([i, score]) => ({ entry: this.entries[i], score }));
  }

  /**
   * StructGuard 三态门控查询。
   * - 命中结构化条目且其迪文文档通过结构校验 → STRUCTURED
   * - 只有原文命中 → FALLBACK_TEXT
   * - 无命中或结构化条目损坏 → REJECT
   * @param {string} query
   * @param {{validate?:(doc:object)=>{valid:boolean,errors:string[]}, limit?:number}} opts
   */
  query(query, opts = {}) {
    const hits = this.search(query, { limit: opts.limit ?? 10 });
    if (hits.length === 0) return { state: 'REJECT', reason: 'NO_MATCH', hits: [] };

    const validate = opts.validate ?? (() => ({ valid: true, errors: [] }));
    const structured = [];
    const raw = [];
    for (const h of hits) {
      if (h.entry.kind === 'structured' && h.entry.diwen) {
        const v = validate(h.entry.diwen);
        if (v.valid) structured.push(h);
        else raw.push({ ...h, guardError: v.errors });
      } else {
        raw.push(h);
      }
    }

    if (structured.length > 0) {
      return { state: 'STRUCTURED', reason: 'VALID_STRUCTURED_HIT', hits: structured, fallback: raw };
    }
    if (raw.length > 0) {
      return { state: 'FALLBACK_TEXT', reason: 'NO_VALID_STRUCTURED', hits: raw };
    }
    return { state: 'REJECT', reason: 'ALL_INVALID', hits: [] };
  }
}

export function createKB(entries) {
  return new KnowledgeBase(entries);
}
