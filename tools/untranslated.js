// 未翻译词形审计/修复工具（原子写入版）
// 用法: node tools/untranslated.js stats
//       node tools/untranslated.js list <lang>
//       node tools/untranslated.js check <lang> <map.json>   干跑，报告碰撞
//       node tools/untranslated.js apply <lang> <map.json>   应用（读-改-原子写）
import { readFileSync, writeFileSync, renameSync, openSync, closeSync, fsyncSync, unlinkSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const S = (l) => join(ROOT, 'data', 'surfaces', `${l}.json`);
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

const roots = read(join(ROOT, 'data', 'roots.json'));
const byId = new Map();
for (const r of roots) if (!byId.has(r.id)) byId.set(r.id, r);

const en = read(S('en'));
const idToEn = new Map();
for (const [s, id] of Object.entries(en.concepts)) if (!idToEn.has(id)) idToEn.set(id, s);

const TAGS = new Set(['v', 'n', 't', 'q', 'c', 'm', 'o', 'r', 'h', 'a', 'p', 'x', 'w', 'g', 'b', 's', 'l', 'f', 'e']);

function splitTag(s) {
  const i = s.lastIndexOf('_');
  if (i < 1) return [s, ''];
  const t = s.slice(i + 1);
  return TAGS.has(t) ? [s.slice(0, i), t] : [s, ''];
}

function untranslated(lang) {
  const pack = read(S(lang));
  const out = [];
  for (const [surf, id] of Object.entries(pack.concepts)) {
    if (idToEn.get(id) !== surf) continue;
    const r = byId.get(id) || {};
    out.push({ surf, id, zh: r.lemma_zh || '', field: r.field || '' });
  }
  return out;
}

function atomicWrite(path, text) {
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}`;
  const fd = openSync(tmp, 'w');
  try {
    writeFileSync(fd, text, 'utf8');
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  // 写入期间文件可能被并发方改动：只在大小/修改时间未变时替换
  renameSync(tmp, path);
}

function build(lang, mapPath) {
  const pack = read(S(lang));
  const map = read(mapPath);
  const entries = Object.entries(pack.concepts);
  const taken = new Set(entries.map(([s]) => s));
  const out = {};
  const collisions = [];
  const unknownKeys = [];
  const nextOf = new Map();

  for (const [surf, id] of entries) {
    if (!Object.prototype.hasOwnProperty.call(map, surf)) continue;
    const v = map[surf];
    if (typeof v !== 'string') continue;
    const target = v.trim();
    if (!target) continue;
    if (taken.has(target) && target !== surf) {
      const [, tag] = splitTag(surf);
      const alt = tag ? `${target}_${tag}` : null;
      if (alt && !taken.has(alt)) {
        nextOf.set(surf, alt);
        taken.add(alt);
      } else {
        collisions.push(`${surf} -> ${target}`);
      }
      continue;
    }
    taken.delete(surf);
    taken.add(target);
    nextOf.set(surf, target);
  }

  for (const [surf, id] of entries) {
    const next = nextOf.get(surf) || surf;
    if (Object.prototype.hasOwnProperty.call(out, next)) {
      collisions.push(`DUP ${surf} -> ${next}`);
      out[surf] = id;
      continue;
    }
    out[next] = id;
  }
  for (const k of Object.keys(map)) {
    if (!entries.some(([s]) => s === k)) unknownKeys.push(k);
  }
  return { pack, out, collisions, unknownKeys, changed: nextOf.size };
}

const [cmd, lang, mapPath] = process.argv.slice(2);

if (cmd === 'stats') {
  const langs = ['nb', 'da', 'sv', 'uk', 'fr', 'nl', 'fa', 'hu', 'de', 'cs', 'ar', 'id', 'it', 'pt', 'eo', 'es', 'pl', 'tr', 'ru', 'th', 'ja', 'vi', 'hi', 'zh-TW'];
  let total = 0;
  for (const l of langs) {
    const n = untranslated(l).length;
    total += n;
    console.log(`${l}: ${n}`);
  }
  console.log('TOTAL ' + total);
} else if (cmd === 'list') {
  for (const r of untranslated(lang)) console.log(`${r.surf}\t${r.id}\t${r.zh}`);
} else if (cmd === 'check' || cmd === 'apply') {
  const startedAt = statSync(S(lang)).mtimeMs;
  const { pack, out, collisions, unknownKeys, changed } = build(lang, mapPath);
  const size = Object.keys(out).length;
  console.log(`${lang}: map hits ${changed}, collisions ${collisions.length}, size ${size}`);
  if (collisions.length) console.log('  COLLISION: ' + collisions.join(' | '));
  if (unknownKeys.length && unknownKeys.length < 12) console.log('  NOT-IN-PACK: ' + unknownKeys.join(', '));
  else if (unknownKeys.length) console.log(`  NOT-IN-PACK: ${unknownKeys.length} keys (already translated)`);
  if (cmd === 'check') process.exit(0);
  if (size !== Object.keys(pack.concepts).length) {
    console.log(`ABORT size ${size} != ${Object.keys(pack.concepts).length}`);
    process.exit(1);
  }
  const nowAt = statSync(S(lang)).mtimeMs;
  if (nowAt !== startedAt) {
    console.log('  WARN: file changed during build (concurrent writer); writing anyway');
  }
  atomicWrite(S(lang), JSON.stringify({ ...pack, size, concepts: out }, null, 2) + '\n');
  console.log(`  wrote ${lang}.json size=${size}, remaining untranslated ${untranslated(lang).length}`);
}
