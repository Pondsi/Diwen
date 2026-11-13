// Multilingual surface layer.
//
// Concepts are language-neutral (root id). A surface pack maps the words of one
// language onto those concept ids, so the same sentence in zh / en / ja / es
// decodes to the identical concept sequence.
//
// Pack format (data/surfaces/<lang>.json):
//   { format: 'diwen-surface/1', lang: 'zh', script: 'han'|'latin'|'kana'|'hangul'|...,
//     concepts: { '<surface>': <rootId> } }
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const SURFACE_DIR = join(__dirname, '..', '..', 'data', 'surfaces');
export const SURFACE_FORMAT = 'diwen-surface/1';

const cache = new Map();

export function surfacePath(lang, dir = SURFACE_DIR) {
  return join(dir, lang + '.json');
}

export function loadSurfacePack(lang, dir = SURFACE_DIR) {
  const key = dir + '|' + lang;
  if (cache.has(key)) return cache.get(key);
  const path = surfacePath(lang, dir);
  if (!existsSync(path)) throw new Error('surface pack not found: ' + path);
  const pack = JSON.parse(readFileSync(path, 'utf8'));
  if (!pack || pack.format !== SURFACE_FORMAT) throw new Error('bad surface pack format: ' + path);
  if (!pack.concepts || typeof pack.concepts !== 'object') throw new Error('surface pack missing concepts: ' + path);
  cache.set(key, pack);
  return pack;
}

export function listLanguages(dir = SURFACE_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

/** Later packs win; used for private/user packs on top of the base pack. */
export function mergeSurfacePacks(packs) {
  const concepts = {};
  let lang = null;
  let script = null;
  for (const p of packs) {
    if (!p) continue;
    lang = p.lang ?? lang;
    script = p.script ?? script;
    Object.assign(concepts, p.concepts);
  }
  return { format: SURFACE_FORMAT, lang, script, concepts };
}

function isWordChar(ch) {
  return /[\p{L}\p{N}]/u.test(ch);
}

function longestMatch(text, i, matchers) {
  for (const m of matchers) if (text.startsWith(m.surface, i)) return m;
  return null;
}

/**
 * Map text in one language onto concept ids.
 * Latin scripts use whole-token matching; CJK/kana use greedy longest match.
 */
export function matchSurfaces(text, lang, opts = {}) {
  const pack = opts.pack ?? loadSurfacePack(lang, opts.dir ?? SURFACE_DIR);
  const entries = Object.entries(pack.concepts);
  const script = pack.script ?? 'han';
  const latin = script === 'latin';
  const matchers = entries
    .map(([surface, id]) => ({ surface, id, key: latin ? surface.toLowerCase() : surface }))
    .sort((a, b) => b.surface.length - a.surface.length);
  const spans = [];
  let matchedChars = 0;
  let contentChars = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (!isWordChar(ch)) { i += 1; continue; }
    contentChars += 1;
    let hit = null;
    if (latin) {
      let end = i;
      while (end < text.length && isWordChar(text[end])) end += 1;
      contentChars += end - i - 1;
      const token = text.slice(i, end);
      const found = matchers.find((m) => m.key === token.toLowerCase());
      if (found) {
        hit = found;
        spans.push({ start: i, end, surface: token, id: found.id });
        matchedChars += end - i;
      }
      i = end;
      continue;
    }
    hit = longestMatch(text, i, matchers);
    if (hit) {
      spans.push({ start: i, end: i + hit.surface.length, surface: hit.surface, id: hit.id });
      matchedChars += hit.surface.length;
      contentChars += hit.surface.length - 1;
      i += hit.surface.length;
    } else i += 1;
  }
  const coverage = contentChars === 0 ? 0 : Math.min(1, matchedChars / contentChars);
  const ids = [];
  const seen = new Set();
  for (const sp of spans) if (!seen.has(sp.id)) { seen.add(sp.id); ids.push(sp.id); }
  return { lang, script, spans, ids, coverage, contentChars, matchedChars };
}
