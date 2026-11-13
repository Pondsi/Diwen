// v7 root code: 20-bit concept index carried by S3a (high 12 bits) + S3b (low 8 bits).
//
// Machine-first layout. Each bit occupies a whole repetition block so that a
// majority vote recovers it after cell flips:
//   S3a 12x12 = 144 cells -> 12 bits x 12 repeats (tolerates 5 flips per bit)
//   S3b 8x8   =  64 cells ->  8 bits x  8 repeats (tolerates 3 flips per bit)
// Total address space = 2^20 = 1,048,576 concept slots.

export const ROOT_CODE_BITS = 20;
export const ROOT_SPACE = 1 << ROOT_CODE_BITS; // 1048576
export const CODE_S3A = 12;
export const CODE_S3B = 8;
export const CODE_FORMAT = 'diwen-code/1';

const HIGH_BITS = 12;
const LOW_BITS = 8;

function blank(n) {
  return Array.from({ length: n }, () => new Array(n).fill(0));
}

function assertId(id) {
  if (!Number.isInteger(id) || id < 0 || id >= ROOT_SPACE) {
    throw new Error('root id out of range 0..' + (ROOT_SPACE - 1) + ': ' + id);
  }
}

/** id -> { s3a: 12x12, s3b: 8x8 } bit matrices */
export function encodeRootCode(id) {
  assertId(id);
  const s3a = blank(CODE_S3A);
  const s3b = blank(CODE_S3B);
  for (let row = 0; row < HIGH_BITS; row += 1) {
    const bit = (id >>> (ROOT_CODE_BITS - 1 - row)) & 1;
    for (let col = 0; col < CODE_S3A; col += 1) s3a[row][col] = bit;
  }
  for (let row = 0; row < LOW_BITS; row += 1) {
    const bit = (id >>> (LOW_BITS - 1 - row)) & 1;
    for (let col = 0; col < CODE_S3B; col += 1) s3b[row][col] = bit;
  }
  return { id, format: CODE_FORMAT, s3a, s3b };
}

function voteRow(row) {
  let ones = 0;
  for (const c of row) ones += c ? 1 : 0;
  return { bit: ones * 2 > row.length ? 1 : 0, ones, total: row.length };
}

/** Bit matrices -> { id, ok, perBitFlips, correctedCells } */
export function decodeRootCode(s3a, s3b) {
  if (!Array.isArray(s3a) || s3a.length !== CODE_S3A) throw new Error('s3a must be ' + CODE_S3A + 'x' + CODE_S3A);
  if (!Array.isArray(s3b) || s3b.length !== CODE_S3B) throw new Error('s3b must be ' + CODE_S3B + 'x' + CODE_S3B);
  let id = 0;
  const perBitFlips = [];
  let correctedCells = 0;
  for (let row = 0; row < HIGH_BITS; row += 1) {
    const v = voteRow(s3a[row]);
    id = (id << 1) | v.bit;
    const minority = v.bit === 1 ? v.total - v.ones : v.ones;
    perBitFlips.push(minority);
    correctedCells += minority;
  }
  for (let row = 0; row < LOW_BITS; row += 1) {
    const v = voteRow(s3b[row]);
    id = (id << 1) | v.bit;
    const minority = v.bit === 1 ? v.total - v.ones : v.ones;
    perBitFlips.push(minority);
    correctedCells += minority;
  }
  // A bit is unrecoverable once the minority reaches half of its block.
  const uncertain = perBitFlips.filter((n, i) => n * 2 >= (i < HIGH_BITS ? CODE_S3A : CODE_S3B)).length;
  return { id, ok: uncertain === 0, uncertainBits: uncertain, perBitFlips, correctedCells };
}

/** Cell-level Hamming distance between two root codes */
export function rootCodeDistance(a, b) {
  let d = 0;
  for (let r = 0; r < CODE_S3A; r += 1) for (let c = 0; c < CODE_S3A; c += 1) if (a.s3a[r][c] !== b.s3a[r][c]) d += 1;
  for (let r = 0; r < CODE_S3B; r += 1) for (let c = 0; c < CODE_S3B; c += 1) if (a.s3b[r][c] !== b.s3b[r][c]) d += 1;
  return d;
}

/** Flip n cells at deterministic positions (used by tests / robustness checks) */
export function corruptRootCode(code, s3aFlips, s3bFlips) {
  const s3a = code.s3a.map((row) => row.slice());
  const s3b = code.s3b.map((row) => row.slice());
  for (let i = 0; i < s3aFlips; i += 1) {
    const r = i % CODE_S3A;
    const c = Math.floor(i / CODE_S3A) % CODE_S3A;
    s3a[r][c] = s3a[r][c] ? 0 : 1;
  }
  for (let i = 0; i < s3bFlips; i += 1) {
    const r = i % CODE_S3B;
    const c = Math.floor(i / CODE_S3B) % CODE_S3B;
    s3b[r][c] = s3b[r][c] ? 0 : 1;
  }
  return { s3a, s3b };
}
