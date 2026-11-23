import { parseInterval } from './parse-interval.mjs';
const cases = [['10', 600000], ['600000', 600000], ['90s', 90000], ['15m', 900000], ['1h', 3600000], ['0.5h', 1800000], [undefined, 600000], ['180', 10800000]];
let bad = 0;
for (const [raw, want] of cases) {
  const got = parseInterval(raw);
  if (got !== want) { bad++; console.log('FAIL', JSON.stringify(raw), 'got', got, 'want', want); }
}
for (const raw of ['abc', '10x', '-5', '1.5.5m']) {
  try { parseInterval(raw); bad++; console.log('FAIL 未抛错:', raw); } catch { /* 预期抛错 */ }
}
console.log(bad ? 'INTERVAL-PARSE FAIL ' + bad : 'INTERVAL-PARSE OK ' + (cases.length + 4) + ' 例');
process.exit(bad ? 1 : 0);
