// 混合知识库：迪文结构化条目 + 原文回退条目 + StructGuard 三态门控
// （规格 §七 / §九 第 10 项）
//
// 设计要点：结构化条目可被机器精确检索与校验；原文条目保留模糊性，
// 仅在结构化门控失败时回退，避免"强行结构化"造成的信息损失。
// 查询侧提供两种入口：
//   - query()：三态门控（互斥，适合"要不要走结构化"的硬决策）
//   - searchParallel()：双路并行检索（不互斥，适合交给 LLM 综合）
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { dataDir } from '../data-dir.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const KB_PATH = join(dataDir(), 'kb.json');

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

const alwaysValid = () => ({ valid: true, errors: [] });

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

  /** 条目构成统计 */
  stats() {
    let structured = 0;
    let raw = 0;
    for (const e of this.entries) {
      if (e.kind === 'structured' && e.diwen) structured += 1;
      else raw += 1;
    }
    return { entries: this.entries.length, structured, raw, terms: this.index.size };
  }

  /** 条目构成 + 可校验统计（区分「声明为结构化」与「结构真的合法」） */
  audit(opts = {}) {
    const validate = opts.validate ?? alwaysValid;
    let structured = 0;
    let raw = 0;
    let invalidStructured = 0;
    let invalidNoText = 0;
    for (const e of this.entries) {
      if (e.kind === 'structured' && e.diwen) {
        structured += 1;
        if (!validate(e.diwen).valid) {
          invalidStructured += 1;
          if (!String(e.text ?? '').trim()) invalidNoText += 1;
        }
      } else {
        raw += 1;
      }
    }
    return {
      entries: this.entries.length,
      structured,
      raw,
      invalidStructured,
      invalidNoText,
      usableStructured: structured - invalidStructured,
      terms: this.index.size,
    };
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
    const sorted = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const out = [];
    for (const [i, score] of sorted) {
      out.push({ entry: this.entries[i], score });
      if (out.length >= limit) break;
    }
    return out;
  }

  /** 把命中按"可用的结构化 / 原文回退"分类（内部共用） */
  classify(hits, validate) {
    const structured = [];
    const raw = [];
    const discarded = [];
    for (const h of hits) {
      if (h.entry.kind === 'structured' && h.entry.diwen) {
        const v = validate(h.entry.diwen);
        if (v.valid) {
          structured.push(h);
          continue;
        }
        // 结构化损坏：有原文可回退才算回退候选，否则丢弃（不是可用知识）
        if (String(h.entry.text ?? '').trim()) raw.push({ ...h, guardError: v.errors });
        else discarded.push({ ...h, guardError: v.errors });
        continue;
      }
      raw.push(h);
    }
    return { structured, raw, discarded };
  }

  /**
   * 双路并行检索：结构化轨与原文轨同时返回，互不排斥。
   * 用于"两类并行检索，LLM 综合"的场景（规格 §七）。
   * @param {string} query
   * @param {{validate?:(doc:object)=>{valid:boolean,errors:string[]}, limit?:number}} opts
   */
  searchParallel(query, opts = {}) {
    const limit = opts.limit ?? 10;
    const validate = opts.validate ?? alwaysValid;
    // 两轨各自要有足够候选，先取更宽的命中集再分别截断
    const hits = this.search(query, { limit: limit * 2 });
    const { structured, raw, discarded } = this.classify(hits, validate);
    return {
      query,
      structured: structured.slice(0, limit),
      raw: raw.slice(0, limit),
      discarded: discarded.slice(0, limit),
      hitCount: hits.length,
    };
  }

  /**
   * StructGuard 三态门控查询。
   * - 命中结构化条目且其迪文文档通过结构校验 → STRUCTURED
   * - 只有原文（或损坏但有原文）命中 → FALLBACK_TEXT
   * - 无命中，或命中的结构化条目全部损坏且无原文 → REJECT
   * @param {string} query
   * @param {{validate?:(doc:object)=>{valid:boolean,errors:string[]}, limit?:number}} opts
   */
  query(query, opts = {}) {
    const hits = this.search(query, { limit: opts.limit ?? 10 });
    if (hits.length === 0) return { state: 'REJECT', reason: 'NO_MATCH', hits: [] };

    const validate = opts.validate ?? alwaysValid;
    const { structured, raw } = this.classify(hits, validate);

    if (structured.length > 0) {
      return { state: 'STRUCTURED', reason: 'VALID_STRUCTURED_HIT', hits: structured, fallback: raw };
    }
    if (raw.length > 0) {
      return { state: 'FALLBACK_TEXT', reason: 'NO_VALID_STRUCTURED', hits: raw };
    }
    return { state: 'REJECT', reason: 'ALL_INVALID', hits: [] };
  }

  /**
   * 门控评测：跑带标注的用例集，给出混淆矩阵与逐态指标。
   * @param {Array<{name?:string, query:string, expect:string}>} cases
   * @param {{validate?:(doc:object)=>{valid:boolean,errors:string[]}, limit?:number}} opts
   */
  evaluate(cases, opts = {}) {
    const validate = opts.validate ?? alwaysValid;
    const limit = opts.limit;
    const confusion = new Map();
    const failures = [];
    let correct = 0;

    for (const c of cases) {
      if (!GUARD_STATES.includes(c.expect)) {
        throw new Error(`用例期望值必须是 ${GUARD_STATES.join('/')}：${c.name ?? c.query}`);
      }
      const r = this.query(c.query, { validate, limit });
      if (!confusion.has(c.expect)) confusion.set(c.expect, new Map());
      const row = confusion.get(c.expect);
      row.set(r.state, (row.get(r.state) ?? 0) + 1);
      if (r.state === c.expect) correct += 1;
      else failures.push({ name: c.name ?? c.query, query: c.query, expect: c.expect, got: r.state });
    }

    // 逐态 precision / recall / F1（按 GUARD_STATES 顺序输出，保证确定性）
    const perState = {};
    for (const s of GUARD_STATES) {
      let tp = 0;
      let fp = 0;
      let fn = 0;
      let support = 0;
      for (const [expect, row] of confusion) {
        for (const [got, n] of row) {
          if (expect === s) support += n;
          if (got === s) {
            if (expect === s) tp += n;
            else fp += n;
          }
        }
      }
      for (const [expect, row] of confusion) {
        if (expect !== s) continue;
        for (const [got, n] of row) if (got !== s) fn += n;
      }
      const precision = tp + fp === 0 ? (support === 0 ? 0 : 0) : tp / (tp + fp);
      const recall = support === 0 ? 0 : tp / support;
      const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
      perState[s] = { support, tp, fp, fn, precision, recall, f1 };
    }
    const withSupport = GUARD_STATES.filter((s) => perState[s].support > 0);
    const macroF1 = withSupport.length === 0
      ? 0
      : withSupport.reduce((a, s) => a + perState[s].f1, 0) / withSupport.length;

    const confusionOut = {};
    for (const s of GUARD_STATES) {
      if (!confusion.has(s)) continue;
      confusionOut[s] = {};
      for (const g of GUARD_STATES) {
        const n = confusion.get(s).get(g);
        if (n) confusionOut[s][g] = n;
      }
    }

    return {
      total: cases.length,
      correct,
      accuracy: cases.length === 0 ? 0 : correct / cases.length,
      macroF1,
      confusion: confusionOut,
      perState,
      failures,
    };
  }
}

/** 从 {entries, cases} 规格文件建库并评测（供 CLI 与自检复用） */
export function evaluateSpec(spec, opts = {}) {
  if (!spec || !Array.isArray(spec.entries) || !Array.isArray(spec.cases)) {
    throw new Error('评测规格必须包含 entries 与 cases 两个数组');
  }
  const kb = new KnowledgeBase(spec.entries);
  return { kb, report: kb.evaluate(spec.cases, opts) };
}

/** 门控评测的可读报告（表格化，确定性顺序） */
export function formatGuardReport(report) {
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const lines = [];
  lines.push(`用例 ${report.total} · 正确 ${report.correct} · 准确率 ${pct(report.accuracy)} · 宏 F1 ${pct(report.macroF1)}`);
  lines.push('');
  lines.push('逐态指标:');
  lines.push('  状态          支持  TP  FP  FN  precision  recall   F1');
  for (const s of GUARD_STATES) {
    const m = report.perState[s];
    lines.push(
      `  ${s.padEnd(13)} ${String(m.support).padStart(4)} ${String(m.tp).padStart(3)} ${String(m.fp).padStart(3)} ${String(m.fn).padStart(3)}  ${pct(m.precision).padStart(9)} ${pct(m.recall).padStart(7)} ${pct(m.f1).padStart(6)}`,
    );
  }
  lines.push('');
  lines.push('混淆矩阵（行=期望，列=实得）:');
  lines.push(`  期望\\实得      ${GUARD_STATES.map((s) => s.padStart(14)).join('')}`);
  for (const s of GUARD_STATES) {
    const row = report.confusion[s];
    if (!row) continue;
    const cells = GUARD_STATES.map((g) => String(row[g] ?? 0).padStart(14)).join('');
    lines.push(`  ${s.padEnd(13)}${cells}`);
  }
  if (report.failures.length > 0) {
    lines.push('');
    lines.push('错判:');
    for (const f of report.failures) lines.push(`  - ${f.name}: 期望 ${f.expect}，实得 ${f.got}`);
  }
  return lines.join('\n');
}

export function createKB(entries) {
  return new KnowledgeBase(entries);
}
