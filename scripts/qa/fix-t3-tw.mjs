// 修正 zh-TW 表层包：从备份恢复 + 仅针对 T3 新概念 lemma_zh 与 16 表面字（镜像 zh 概念到繁体形）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = (p) => path.join(ROOT, 'data', p);
const S2T = { 亲: '親', 携: '攜', 开: '開', 条: '條', 弹: '彈', 药: '藥', 兴: '興', 风: '風', 领: '領', 质: '質', 视: '視', 个: '個', 级: '級', 热: '熱', 长: '長', 过: '過', 处: '處', 头: '頭' };
const toTW = (s) => [...s].map((c) => S2T[c] || c).join('');
// 找最新 T3 备份
const backups = fs.readdirSync(D('')).filter((d) => d.startsWith('_t3-batch1-backup-')).sort();
const backupTW = path.join(D(''), backups[backups.length - 1], 'surfaces__zh-TW.json');
fs.copyFileSync(backupTW, D('surfaces/zh-TW.json'));
const tw = JSON.parse(fs.readFileSync(D('surfaces/zh-TW.json'), 'utf8'));
const zh = JSON.parse(fs.readFileSync(D('surfaces/zh.json'), 'utf8'));
const concepts = JSON.parse(fs.readFileSync(path.join(ROOT, 'tmp/t3-batch1-concepts.json'), 'utf8')).concepts;
const before = Object.keys(tw.concepts).length;
// 新概念 lemma_zh（繁体）
for (const c of concepts) tw.concepts[toTW(c.lemma_zh)] = c.id;
// 16 T3 表面字：镜像 zh 概念到对应繁体形（简繁同形则同归属；头→頭/风→風 异形）
const surfaces = ['头', '手', '口', '心', '目', '水', '火', '风', '天', '地', '日', '月', '明', '高', '大', '出'];
let mirrored = 0;
for (const s of surfaces) {
  if (zh.concepts[s] !== undefined) { const f = toTW(s); if (tw.concepts[f] !== zh.concepts[s]) { tw.concepts[f] = zh.concepts[s]; mirrored++; } }
}
tw.size = Object.keys(tw.concepts).length;
fs.writeFileSync(D('surfaces/zh-TW.json'), JSON.stringify(tw, null, 2) + '\n');
console.log(JSON.stringify({ restoredFrom: backupTW, before, after: tw.size, mirrored, addedConcepts: concepts.length }, null, 2));