// 全词库审定滚动队列基础设施（任务#10）。
// 把"需要语义审定的对象"按优先级排成可滚动队列，供人工/代批签署流程消费。
// 优先级信号：概念缺口（verbatim/近似）> 多义边界（歧义表面）> 槽位角色歧义（多 place）> 读音层缺口（pinyin 缺失，按域聚合）。
// 引证纪律：本队列只**列举与排序**，不批准任何语义；所有项 status='pending-review'，semanticApproval=false。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLexicon } from '../../src/lexicon/index.js';

const here = (f) => new URL(f, import.meta.url);

export function buildReviewQueue(opts = {}) {
  const lex = opts.lex || loadLexicon();
  const candidates = opts.candidates || JSON.parse(fs.readFileSync(here('../../data/zh-sense-candidates.json'), 'utf8'));
  // 方案A 金/bulk 分离：审定队列仅含 verified gold 义（source≠'1-D-curated'）；bulk 待验义另计代批，不入 gold 认证队列。
  const goldEntries = candidates.entries.map((e) => ({ ...e, senses: (e.senses || []).filter((s) => s.source !== '1-D-curated') })).filter((e) => e.senses.length > 0);
  const items = [];
  // P1：概念缺口（verbatim 义项 → 概念批次候选）
  for (const e of goldEntries) for (const s of e.senses) {
    if (s.verbatim) {
      items.push({ priority: 1, kind: 'concept-gap-verbatim', target: `${e.surface}/${s.sense_key}`, reason: s.verbatimNote || '迪文无对应概念，如实 verbatim；概念批次候选', status: 'pending-review' });
    } else if (s.approximate) {
      items.push({ priority: 1, kind: 'concept-gap-approximate', target: `${e.surface}/${s.sense_key}`, reason: `近似挂 concept ${s.concept}，migrateTo=${s.migrateTo || '?'} 待新概念的`, status: 'pending-review' });
    }
  }
  // P2：多义边界审定（≥2 义项的表面 → 义项边界是否自洽）
  for (const e of goldEntries) {
    if ((e.senses || []).length >= 2) {
      items.push({ priority: 2, kind: 'polysemy-boundary', target: e.surface, reason: `${e.senses.length} 义项，需审定边界清晰度（field/bfo/place 自洽）`, status: 'pending-review' });
    }
  }
  // P3：槽位角色歧义（多 place 概念）
  for (const r of lex.roots) {
    if (Array.isArray(r.place) && r.place.length > 1) {
      items.push({ priority: 3, kind: 'multi-place-role', target: `id${r.id}:${r.lemma_zh}`, reason: `${r.place.length} 个 place 角色（${r.place.map((p) => p.role).join('/')}），S1/S6 赋值需语境裁决`, status: 'pending-review' });
    }
  }
  // P4：读音层缺口（pinyin 缺失，按 field 聚合，避免 3021 条噪声）
  const byField = {};
  for (const r of lex.roots) {
    if (!(Array.isArray(r.pinyin) && r.pinyin.length)) {
      byField[r.field] = (byField[r.field] || 0) + 1;
    }
  }
  for (const [field, n] of Object.entries(byField).sort((a, b) => b[1] - a[1])) {
    items.push({ priority: 4, kind: 'pinyin-missing-batch', target: `field:${field}`, reason: `${n} 概念缺 pinyin（读音层悬空），按域批量补读音+来源`, status: 'pending-review' });
  }
  items.sort((a, b) => a.priority - b.priority || String(a.target).localeCompare(String(b.target)));
  items.forEach((it, i) => { it.rank = i + 1; });
  const byKind = {};
  for (const it of items) byKind[it.kind] = (byKind[it.kind] || 0) + 1;
  return { format: 'diwen-zh-review-queue/1', semanticApproval: false, total: items.length, byKind, items };
}

export function formatQueueReport(queue, limit = 40) {
  const L = [];
  L.push('# 迪文全词库审定滚动队列', '');
  L.push('> semanticApproval=false ｜ 只列举排序，不批准语义 ｜ 共 ' + queue.total + ' 项', '');
  L.push('## 分类计数', '', '| 类别 | 数量 |', '|---|---|');
  for (const [k, n] of Object.entries(queue.byKind)) L.push('| ' + k + ' | ' + n + ' |');
  L.push('', '## 队列前 ' + limit + ' 项', '', '| rank | P | 类别 | 对象 | 原因 |', '|---|---|---|---|---|');
  for (const it of queue.items.slice(0, limit)) L.push('| ' + it.rank + ' | ' + it.priority + ' | ' + it.kind + ' | ' + it.target + ' | ' + it.reason + ' |');
  return L.join('\n') + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const queue = buildReviewQueue();
  const outDir = here('../../tmp/research-20261117/round109-kpi/');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(new URL('review-queue.json', outDir), JSON.stringify(queue, null, 2) + '\n', 'utf8');
  fs.writeFileSync(new URL('review-queue.md', outDir), formatQueueReport(queue), 'utf8');
  console.log('审定队列共', queue.total, '项；分类', JSON.stringify(queue.byKind));
  console.log('前 12 项：');
  for (const it of queue.items.slice(0, 12)) console.log(`  #${it.rank} P${it.priority} ${it.kind} ${it.target}`);
}