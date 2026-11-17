// Conservative Arabic/Persian surface normalization used by matchSurfaces.
// Exact raw forms take precedence. Normalization and affix candidates must
// have a unique concept owner; ambiguous candidates are rejected, not ranked.
// This module never uses generic prefix indexes or cross-language suffixes.

export const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/gu;

export function normalizeArabic(word) {
  return String(word).normalize('NFC')
    .replace(/\u064B(?=\u0627)/gu, '')
    .replace(AR_DIACRITICS, '')
    .replace(/[\u200C\u200D]/gu, '')
    .replace(/[\u0622\u0623\u0625\u0671]/gu, '\u0627')
    .replace(/\u0649/gu, '\u064A');
}

export function normalizePersian(word) {
  return String(word).normalize('NFC')
    .replace(/\u064B(?=\u0627)/gu, '')
    .replace(AR_DIACRITICS, '')
    .replace(/[\u200C\u200D]/gu, '')
    .replace(/\u064A/gu, '\u06CC')
    .replace(/\u0643/gu, '\u06A9')
    .replace(/[\u0622\u0623\u0625]/gu, '\u0627');
}

export const AR_PREFIXES = Object.freeze(['وال', 'بال', 'كال', 'فال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل', 'ك']);
export const AR_SUFFIXES = Object.freeze(['كما', 'هما', 'تين', 'تان', 'ات', 'ون', 'ين', 'ان', 'ها', 'هم', 'هن', 'كم', 'كن', 'نا', 'تي', 'ية', 'ة', 'ي', 'ك', 'ه', 'ت']);
export const FA_PREFIXES = Object.freeze(['نمی', 'می']);
export const FA_SUFFIXES = Object.freeze(['هایشان', 'هایمان', 'هایتان', 'هایش', 'هایم', 'هایت', 'های', 'ها', 'مان', 'تان', 'شان', 'یم', 'ید', 'ند', 'ان', 'م', 'ت', 'ش', 'د']);

const sortByLength = (items) => [...items].sort((a, b) => b.length - a.length || a.localeCompare(b));
const NORMALIZERS = { ar: normalizeArabic, fa: normalizePersian };
const PREFIXES = { ar: sortByLength(AR_PREFIXES), fa: sortByLength(FA_PREFIXES) };
const SUFFIXES = { ar: sortByLength(AR_SUFFIXES), fa: sortByLength(FA_SUFFIXES) };

// Explicit semantic false friends: the left side is the normalized token and
// the right side is a tempting but invalid stripped candidate.
export const SEMITIC_FALSE_FRIENDS = new Set([
  'کارت\u0000کار',
  'بارید\u0000بار',
  'سلامتی\u0000سلام',
]);

// Minimum length applies only to stems produced by stripping affixes. A word
// that already exists verbatim in the pack must stay resolvable even when it is
// short (Arabic/Persian have many 2-letter content words: من / ما / آب / سر).
const MIN_STRIPPED_LENGTH = 3;

function addCandidate(out, seen, form, strip, token, isVerbatim = false) {
  if (!form || seen.has(form)) return;
  if (!isVerbatim && form.length < MIN_STRIPPED_LENGTH) return;
  if (/[A-Za-z]/u.test(form)) return;
  if (SEMITIC_FALSE_FRIENDS.has(`${token}\u0000${form}`)) return;
  seen.add(form);
  out.push({ form, strip });
}

export function semiticCandidates(token, lang) {
  const normalize = NORMALIZERS[lang];
  if (!normalize) return [];
  const raw = String(token).normalize('NFC');
  const word = normalize(raw);
  const out = [];
  const seen = new Set();
  addCandidate(out, seen, word, 'normalize', word, true);

  // Arabic accusative tanwin is commonly written as fathatan + final alef.
  // Remove only this attested sequence; never strip a generic final alef.
  if (lang === 'ar' && /\u064B\u0627$/u.test(raw) && word.endsWith('ا')) {
    addCandidate(out, seen, word.slice(0, -1), 'tanwin-alef', word);
  }


  const heads = [{ form: word, prefix: '' }];
  for (const prefix of PREFIXES[lang]) {
    if (!word.startsWith(prefix)) continue;
    const form = word.slice(prefix.length);
    if (form.length >= MIN_STRIPPED_LENGTH) heads.push({ form, prefix });
  }

  for (const head of heads) {
    if (head.prefix) addCandidate(out, seen, head.form, `prefix:${head.prefix}`, word);
    for (const suffix of SUFFIXES[lang]) {
      if (!head.form.endsWith(suffix)) continue;
      const form = head.form.slice(0, -suffix.length);
      addCandidate(
        out,
        seen,
        form,
        `${head.prefix ? `prefix:${head.prefix}+` : ''}suffix:${suffix}`,
        word,
      );
    }
  }
  return out;
}

const INDEX_METADATA = new WeakMap();

export function buildSemiticIndex(concepts, lang) {
  const normalize = NORMALIZERS[lang];
  if (!normalize) return new Map();
  const owners = new Map();
  for (const [surface, id] of Object.entries(concepts ?? {})) {
    const form = normalize(surface);
    if (!owners.has(form)) owners.set(form, new Set());
    owners.get(form).add(id);
  }
  const index = new Map();
  const ambiguous = new Set();
  for (const [form, ids] of owners) {
    if (ids.size === 1) index.set(form, [...ids][0]);
    else ambiguous.add(form);
  }
  INDEX_METADATA.set(index, { exact: new Map(Object.entries(concepts ?? {})), ambiguous });
  return index;
}

export function resolveSemitic(token, lang, conceptsOrIndex) {
  const index = conceptsOrIndex instanceof Map
    ? conceptsOrIndex
    : buildSemiticIndex(conceptsOrIndex, lang);
  const metadata = INDEX_METADATA.get(index);
  const rawId = metadata?.exact.get(String(token));
  if (rawId !== undefined) return { form: String(token), strip: 'exact', id: rawId };
  const candidates = semiticCandidates(token, lang);
  const normalized = candidates[0];
  if (!normalized) return null;
  // An ambiguous whole normalized word must not fall through to another
  // concept by suffix stripping. An exact raw owner above remains authoritative.
  if (metadata?.ambiguous.has(normalized.form)) return null;
  const normalizedId = index.get(normalized.form);
  if (normalizedId !== undefined) return { ...normalized, id: normalizedId };
  const matches = [];
  for (const candidate of candidates.slice(1)) {
    if (metadata?.ambiguous.has(candidate.form)) return null;
    const id = index.get(candidate.form);
    if (id !== undefined) matches.push({ ...candidate, id });
  }
  const ids = new Set(matches.map((hit) => hit.id));
  return ids.size === 1 ? matches[0] : null;
}
