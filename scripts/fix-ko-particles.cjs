// ko surface pack cleanup
// ---------------------------------------------------------------------------
// 1) repair concepts that were only reachable through tag-artifact keys
//    (다리_n / 차_n / 해 / 은 …) with real Korean word forms — done first so the
//    cleaned-up basals take part in the stacking test below;
// 2) remove particle-stacked garbage: F = core + josa1 + josa2 where the core,
//    the core+josa1 intermediate and F all sit in the pack on one concept
//    (물을을 = 물+을+을, 아이는는 = 아이+는+는, 앞에서에서 = 앞+에서+에서);
// 3) remove single-josa fusions that violate Korean allomorph selection
//    (물를 / 아이을 / 물와 / 회의의) — no native speaker produces these;
// 4) keep well-formed stem+one-particle fusions (물을 / 책을 / 학교에서): Korean
//    writes noun+josa without a space, so whole-token lookup would otherwise miss
//    every inflected sentence.
//
// Usage: node scripts/fix-ko-particles.cjs [--dry]
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'data/surfaces/ko.json');
const rootsFile = path.join(root, 'data/roots.json');
const countsFile = path.join(root, 'data/surface-counts.json');
const DRY = process.argv.includes('--dry');

const pack = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const concepts = pack.concepts;
const roots = JSON.parse(fs.readFileSync(rootsFile, 'utf8'));
const rootById = new Map(roots.map((r) => [r.id, r]));
const beforeCount = Object.keys(concepts).length;

// ---- case/delimiter josa only -------------------------------------------
// Deliberately not the whole particle pack: 서/고/며/동안/안 are lexical or
// conjunctive, and splitting 계｜산｜서 would miscount 計算書(계산서) as stacked.
const JOSA = ['에서는', '에게서', '으로부터', '에는', '으로는', '에게는', '까지는', '부터는',
  '에서', '에게', '한테', '으로', '부터', '까지', '보다', '처럼', '마다', '밖에', '이나', '든지',
  '하고', '이랑', '와', '과', '은', '는', '이', '가', '을', '를', '에', '의', '도', '만', '로', '랑', '께',
].sort((a, b) => b.length - a.length);

// ---- 1. concept repair --------------------------------------------------
// Each entry fixes a concept whose only surface form was a tag artifact.
const PATCH = [
  { id: 66,   forms: ['버리다'], reassign: ['버리다'] }, // discard 丢弃 (was on 72 forget)
  { id: 543,  forms: ['년', '연도'] },                     // year 年
  { id: 960,  forms: ['하지'] },                           // leg 腿 (다리 = bridge 521)
  { id: 977,  forms: ['새'] },                             // bird 鸟
  { id: 982,  forms: ['홍차', '녹차'] },                    // tea 茶 (차 = car 1041)
  { id: 1025, forms: ['불타다', '태우다'] },                // burn 烧 (타다 = ride 1028)
  { id: 1053, forms: ['도로'] },                           // road 路 (길 = street 372)
  { id: 1057, forms: ['이빨', '치아'] },                    // tooth 牙齿
  { id: 1059, forms: ['팔'] },                             // arm 手臂
  { id: 1143, forms: ['나뭇가지'] },                        // branch 枝 (가지 = kind 1108)
  { id: 1296, forms: ['필요한'] },                          // necessary 要 (필요하다 = need 778)
  { id: 1492, forms: ['백은'] },                           // silver 银子 (은 alone is the topic josa)
  { id: 1621, forms: ['시'] },                             // poem 诗
  { id: 1824, forms: ['납'] },                             // lead_n 铅
  { id: 1839, forms: ['합', '총합'] },                      // sum 和 (합계 = total 176)
  { id: 2091, forms: ['송골매'] },                          // falcon 猎鹰
  { id: 2171, forms: ['무우'] },                           // radish 萝卜
  { id: 2381, forms: ['더 많이'] },                         // more 更多 (더 alone is an adverb)
  { id: 2674, forms: ['도수'] },                           // degree_n 度 (도 alone is josa “also”)
  { id: 2971, forms: ['끄다'], reassign: ['끄다'] },      // turn_off 关掉 (was on 2973 extinguish)
  // Basal forms whose absence hid stacked garbage from the criterion:
  // 잔을을 = 잔+을+을 and 위에에 = 위+에+에 only become provable once 잔/위 exist.
  { id: 501,  forms: ['잔'] },                             // cup 杯子
  { id: 121,  forms: ['위'] },                             // above 上
];

const reassigned = [];
const skipped = [];
for (const p of PATCH) {
  for (const w of p.reassign ?? []) {
    if (Object.prototype.hasOwnProperty.call(concepts, w) && concepts[w] !== p.id) {
      reassigned.push(`${w}: ${concepts[w]} → ${p.id}`);
      concepts[w] = p.id;
    }
  }
  for (const w of p.forms) {
    if (Object.prototype.hasOwnProperty.call(concepts, w) && concepts[w] !== p.id) {
      skipped.push(`${w}@${concepts[w]}`);
      continue;
    }
    concepts[w] = p.id;
  }
}

// ---- 2. build the fusion graph on the repaired pack ---------------------
const set = new Set(Object.keys(concepts));
const baseSame = new Map(); // form -> {base, suf}, same concept
for (const w of set) {
  for (const s of JOSA) {
    if (w.length <= s.length || !w.endsWith(s)) continue;
    const b = w.slice(0, -s.length);
    if (set.has(b) && concepts[b] === concepts[w]) { baseSame.set(w, { base: b, suf: s }); break; }
  }
}

// Literal criterion: F = core + josa1 + josa2, all present, all one concept.
// Every split is tried (not just the longest) because 앞에는 = 앞+에+는 hides
// behind the fused suffix 에는.
function isStacked(w) {
  for (const j2 of JOSA) {
    if (w.length <= j2.length || !w.endsWith(j2)) continue;
    const mid = w.slice(0, -j2.length);
    if (!set.has(mid) || concepts[mid] !== concepts[w]) continue;
    for (const j1 of JOSA) {
      if (mid.length <= j1.length || !mid.endsWith(j1)) continue;
      const core = mid.slice(0, -j1.length);
      if (set.has(core)) return `${core}+${j1}+${j2}`;
    }
  }
  return null;
}

// ---- Korean allomorph selection for the five sensitive josa pairs -------
function jong(syl) {
  const c = syl.codePointAt(0);
  if (c < 0xAC00 || c > 0xD7A3) return -1;
  return (c - 0xAC00) % 28;
}
function validPair(base, p) {
  if (!base) return false;
  const j = jong(base[base.length - 1]);
  if (j < 0) return true; // mixed-script tail — no judgement
  if (p === '을' || p === '를') return j !== 0 ? p === '을' : p === '를';
  if (p === '은' || p === '는') return j !== 0 ? p === '은' : p === '는';
  if (p === '이' || p === '가') return j !== 0 ? p === '이' : p === '가';
  if (p === '과' || p === '와') return j !== 0 ? p === '과' : p === '와';
  if (p === '으로' || p === '로') return (j === 0 || j === 8) ? p === '로' : p === '으로';
  return true;
}

// ---- 3. classify --------------------------------------------------------
const del = new Map();
for (const w of set) {
  if (isStacked(w)) { del.set(w, 'stack'); continue; }
  const b = baseSame.get(w);
  if (b && !validPair(b.base, b.suf)) del.set(w, 'allomorph');
}

// ---- 4. write -----------------------------------------------------------
const out = {};
for (const [w, id] of Object.entries(concepts)) {
  if (del.has(w)) continue;
  if (!rootById.has(id)) continue;
  out[w] = id;
}
const next = { ...pack, size: Object.keys(out).length, concepts: out };

const ids = new Set(Object.values(out));
const missing = roots.map((r) => r.id).filter((id) => !ids.has(id));
const byReason = {};
for (const r of del.values()) byReason[r] = (byReason[r] || 0) + 1;

console.log(JSON.stringify({
  before: beforeCount,
  deleted: del.size,
  deletedByReason: byReason,
  after: next.size,
  conceptsCovered: ids.size,
  rootsTotal: roots.length,
  missingConcepts: missing,
  reassigned,
  skipped,
}, null, 2));

if (DRY) { console.log('[dry] no write'); process.exit(0); }

fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n', 'utf8');
const counts = JSON.parse(fs.readFileSync(countsFile, 'utf8'));
const row = counts.find((c) => c.lang === 'ko');
if (row) row.count = next.size;
fs.writeFileSync(countsFile, JSON.stringify(counts, null, 2) + '\n', 'utf8');
console.log('written', file, '| surface-counts.json ko =', next.size);
