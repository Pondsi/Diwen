// 批量删除重复概念 + id 压实（一次重排），并把被删概念拥有的词形/候选义项**重定向**到其异写族存活概念。
// 与单条 compact-remove 的区别：支持整批删除、支持重定向目标、先做全库引用审计再动手。
// 用法：node scripts/qa/fullcoverage/compact-remove-batch.mjs --audit | --apply
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { writeAtomic } from './safe-io.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const T = (p) => path.join(ROOT, 'tmp/fullcoverage', p);
const APPLY = process.argv.includes('--apply');
const list = JSON.parse(fs.readFileSync(T('fix-classi-delete.json'), 'utf8'));
const REMOVED = new Map(list.map((r) => [r.delId, r.retarget]));
const sorted = [...REMOVED.keys()].sort((a, b) => a - b);
const shift = (id) => id - sorted.filter((x) => x < id).length;
const newId = (id) => (REMOVED.has(id) ? shift(REMOVED.get(id)) : shift(id));

// ---------- 审计：全 data 目录里出现「被删 id 或任何 > 最小被删 id」的引用 ----------
const MIN = sorted[0];
const audit = [];
const dirFiles = (dir, base = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const rel = base ? base + '/' + e.name : e.name;
  if (e.isDirectory()) return /backup|_ru-tr-backup|_fullcov|_surface/.test(e.name) ? [] : dirFiles(path.join(dir, e.name), rel);
  return e.name.endsWith('.json') ? [rel] : [];
});
for (const rel of dirFiles(path.join(ROOT, 'data'))) {
  const raw = fs.readFileSync(D(rel), 'utf8');
  const ids = new Set();
  for (const m of raw.matchAll(/(?<![0-9])(26[6-9][0-9]{2}|2[7-9][0-9]{3}|[3-9][0-9]{4}|[0-9]{6,})(?![0-9])/g)) { const n = parseInt(m[1], 10); if (n > MIN) ids.add(n); }
  const hitRemoved = [...ids].filter((n) => REMOVED.has(n)).length;
  if (ids.size) audit.push({ file: rel, 高段id出现: ids.size, 其中被删id: hitRemoved });
}
console.log('审计（' + (APPLY ? 'APPLY' : 'AUDIT') + '）删除', sorted.length, '个 id，最小', MIN, '、最大', sorted[sorted.length - 1]);
for (const a of audit) console.log('  ', a.file, '高段id', a.高段id出现, '被删id', a.其中被删id);
const KNOWN = new Set(['roots.json', 'surfaces/zh.json', 'surfaces/zh-TW.json', 'zh-sense-candidates-bulk.json', 'zh-sense-candidates-verified.json', 'roots.yaml', 'diwen-ontology.owl']);
const unexpected = audit.filter((a) => !KNOWN.has(a.file) && a.其中被删id > 0);
if (unexpected.length) { console.error('未知文件出现被删 id，中止：', unexpected.map((a) => a.file)); process.exit(2); }
if (!APPLY) { console.log('AUDIT 完成（未写盘）'); process.exit(0); }

// ---------- 备份 ----------
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const bak = D('_batch-remove-backup-' + stamp);
fs.mkdirSync(bak, { recursive: true });
const sha = {};
const save = (rel, obj, indent = 0) => {
  const buf = Buffer.from(JSON.stringify(obj, null, indent) + '\n');
  sha[rel] = crypto.createHash('sha256').update(buf).digest('hex');
  writeAtomic(D(rel), buf);
};
for (const f of ['roots.json', 'surfaces/zh.json', 'surfaces/zh-TW.json', 'zh-sense-candidates-bulk.json', 'zh-sense-candidates-verified.json']) fs.copyFileSync(D(f), path.join(bak, f.replace(/\//g, '__')));

// ---------- roots ----------
const roots = JSON.parse(fs.readFileSync(D('roots.json'), 'utf8'));
const keptRoots = roots.filter((r) => !REMOVED.has(r.id)).map((r) => ({ ...r, id: newId(r.id) }));
console.log('roots', roots.length, '→', keptRoots.length);
save('roots.json', keptRoots, 1);

// ---------- surfaces ----------
const keepRows = JSON.parse(fs.readFileSync(T('fix-classii-keep.json'), 'utf8'));
for (const lang of ['zh', 'zh-TW']) {
  const pack = JSON.parse(fs.readFileSync(D('surfaces/' + lang + '.json'), 'utf8'));
  const out = {};
  for (const [form, id] of Object.entries(pack.concepts)) {
    if (REMOVED.has(id)) out[form] = newId(REMOVED.get(id));   // 词形重定向到异写族存活概念
    else if (id > MIN) out[form] = newId(id);
    else out[form] = id;
  }
  // 类(ii) 区域异词：词形判归「本词」概念（lemma 即该词形者），两包一致；旧同指关系按证据舍弃并留痕于文档
  for (const r of keepRows) {
    const byId = new Map(roots.map((x) => [x.id, x]));
    const cand = [r.zhId, r.twId].map((id) => byId.get(id)).filter(Boolean);
    const own = cand.find((c) => c.lemma_zh === r.form);
    if (!own) { console.error('类(ii) 无法确定本词概念：', r.form); process.exit(3); }
    out[r.form] = own.id > MIN ? newId(own.id) : own.id;
  }
  // 写盘前验证：无悬空 id；zh 包必须覆盖每个存活概念（3037 为既有数字豁免）
  const keptIds = new Set(keptRoots.map((r) => r.id));
  const dangling = Object.entries(out).filter(([, id]) => !keptIds.has(id));
  if (dangling.length) { console.error(lang, '悬空词形', dangling.length, dangling.slice(0, 3)); process.exit(4); }
  if (lang === 'zh') {
    const covered = new Set(Object.values(out));
    const missing = [...keptIds].filter((id) => !covered.has(id) && id !== 3037);
    if (missing.length) { console.error('无简体词形的概念', missing.length, missing.slice(0, 5)); process.exit(5); }
  }
  pack.concepts = out; pack.size = Object.keys(out).length;
  save('surfaces/' + lang + '.json', pack, 1);
  console.log(lang, '词形', pack.size, '唯一概念', new Set(Object.values(out)).size);
}

// ---------- candidates（sense.concept 重定向 + 去重） ----------
for (const f of ['zh-sense-candidates-bulk.json', 'zh-sense-candidates-verified.json']) {
  const j = JSON.parse(fs.readFileSync(D(f), 'utf8'));
  let touched = 0;
  for (const e of j.entries || []) {
    for (const s of e.senses || []) {
      if (s.concept == null) continue;
      const n = newId(s.concept);
      if (n !== s.concept) { s.concept = n; touched++; }
    }
    const seen = new Set();
    e.senses = (e.senses || []).filter((s) => { const k = s.sense_key + '|' + s.concept; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  save(f, j, 0);
  console.log(f, 'sense.concept 改写', touched);
}
fs.writeFileSync(path.join(bak, 'SHA256.json'), JSON.stringify(sha, null, 2));
console.log('备份', bak);
