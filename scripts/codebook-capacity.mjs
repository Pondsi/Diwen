import fs from 'node:fs';
const out = {};
const pc32 = (x) => { x = x - ((x >> 1) & 0x55555555); x = (x & 0x33333333) + ((x >> 2) & 0x33333333); x = (x + (x >> 4)) & 0x0f0f0f0f; return (x * 0x01010101) >> 24; };
const ham = (a, b) => pc32((a.lo ^ b.lo) >>> 0) + pc32((a.hi ^ b.hi) >>> 0);
let s = 0x9e3779b9;
const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; };
const code = () => ({ hi: rnd(), lo: rnd() });
const TARGET = 5000; const MIN_D = 6;
const codes = [];
let tries = 0;
while (codes.length < TARGET && tries < 5e6) {
  tries += 1;
  const c = code();
  let ok = true;
  for (let i = 0; i < codes.length; i += 1) if (ham(c, codes[i]) < MIN_D) { ok = false; break; }
  if (ok) codes.push(c);
}
let minPair = 64;
for (let i = 0; i < codes.length; i += 1) for (let j = i + 1; j < codes.length; j += 1) { const d = ham(codes[i], codes[j]); if (d < minPair) minPair = d; }
out.greedy = { target: TARGET, built: codes.length, tries, minPairDistance: minPair, seconds: null };
const C = (n, k) => { let r = 1; for (let i = 1; i <= k; i += 1) r = (r * (n - i + 1)) / i; return r; };
const ball = (n, r) => { let t = 0; for (let i = 0; i <= r; i += 1) t += C(n, i); return t; };
const space = Math.pow(2, 64);
const bound = {};
for (const r of [1, 2, 3, 4, 5, 6]) { bound['hamming' + (2 * r + 1)] = { ballRadius: ball(64, r), maxCodes: space / ball(64, r) }; }
out.sphereBound = bound;
const rndExpect = (n) => ({ n, ballRadius2: 2081, expectedNeighbors: (2081 * n) / space, density: n / space });
out.randomSampling = [rndExpect(5000), rndExpect(1e5), rndExpect(1e6), rndExpect(1e7)];
const docStates = 45 * 7 * 6 * 6 * 3 * 7;
out.docLevel = { fixedSlotsPlusS8excluded: docStates, with1500: docStates * 1500, with5000: docStates * 5000, with1e6: docStates * 1e6, with1e6AndTwoRoots: Math.pow(docStates * 1e6, 2) };
out.assumptions = { cell: '8x8 = 64bit', note: 'S8 不计入机器层' };
fs.writeFileSync('C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/data/codebook-capacity.json', JSON.stringify(out, null, 2) + String.fromCharCode(10), 'utf8');
process.stdout.write(JSON.stringify(out, null, 2));
