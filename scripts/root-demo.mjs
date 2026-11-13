import fs from 'node:fs';
import { S3A_GLYPHS, S3B_MARKERS, hammingDistance } from '../src/glyph/primitives.js';
const D = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen/';
const roots = JSON.parse(fs.readFileSync(D + 'data/roots.json', 'utf8'));
const show = (m) => m.map((row) => row.map((b) => (b ? '#' : '.')).join('')).join(String.fromCharCode(10));
const want = ['水', '木', '火', '山', '人', '门', '鱼', '日'];
const picked = [];
for (const w of want) { const r = roots.find((x) => x.lemma_zh === w); if (r) picked.push(r); }
let out = '';
for (const r of picked) {
  out += r.lemma_zh + ' (' + r.lemma_en + ') s3a=' + r.s3a + ' s3b=' + r.s3b + String.fromCharCode(10);
  out += show(S3A_GLYPHS[r.s3a]) + String.fromCharCode(10) + String.fromCharCode(10);
}
out += '--- S3a 同集合最小汉明距离: ' + (() => { let m = 999; for (let i = 0; i < 60; i += 1) for (let j = i + 1; j < 60; j += 1) { const d = hammingDistance(S3A_GLYPHS[i], S3A_GLYPHS[j]); if (d < m) m = d; } return m; })() + String.fromCharCode(10);
out += '--- S3b 同集合最小汉明距离: ' + (() => { let m = 999; for (let i = 0; i < 25; i += 1) for (let j = i + 1; j < 25; j += 1) { const d = hammingDistance(S3B_MARKERS[i], S3B_MARKERS[j]); if (d < m) m = d; } return m; })() + String.fromCharCode(10);
const a = S3A_GLYPHS[picked[0].s3a]; const b = S3A_GLYPHS[picked[1].s3a];
out += '水 vs 木 的 S3a 图案距离 = ' + hammingDistance(a, b) + String.fromCharCode(10);
const C = (n, k) => { let r = 1; for (let i = 1; i <= k; i += 1) r = (r * (n - i + 1)) / i; return r; };
out += '144bit 格 d>=5 球体积=' + (1 + 144 + C(144, 2)) + ' 上限=' + (Math.pow(2, 144) / (1 + 144 + C(144, 2))).toExponential(3) + String.fromCharCode(10);
out += '现用 60/2^144=' + (60 / Math.pow(2, 144)).toExponential(3) + String.fromCharCode(10);
out += '8x8 d>=5 上限=' + (Math.pow(2, 64) / 2081).toExponential(3) + String.fromCharCode(10);
out += '1e6/8.86e15=' + (1e6 / (Math.pow(2, 64) / 2081)).toExponential(3) + String.fromCharCode(10);
out += '联合(144+64)上限=' + ((Math.pow(2, 144) / (1 + 144 + C(144, 2))) * (Math.pow(2, 64) / 2081)).toExponential(3) + String.fromCharCode(10);
fs.writeFileSync('C:/Users/p/.openclaw/workspace-cloud/tmp/rootdemo.txt', out, 'utf8');
