// 分区：把剩余候选切成互斥片，分派给子代理/本地/主线。避免重复策展。
// 用法：node partition.mjs [subSize=300] [localSize=400]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const SUB = parseInt(process.argv[2] || '300', 10);
const LOCAL = parseInt(process.argv[3] || '400', 10);
const cw = JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/content-words.json', D), 'utf8')).words;
const done = new Set();
const dir = new URL('tmp/fullcoverage/', D);
for (const f of fs.readdirSync(dir)) {
  if (/^(main-drafts-\d+|drafts-shard-\d+|mech-proper|sub-drafts-[A-Z]|drafts-local)\.json$/.test(f)) {
    try { const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')); for (const k of Object.keys(j.results || {})) done.add(k); } catch (e) {}
  }
}
// 已分派但未完成的片也排除（防主线重复取）
let delegated = new Set();
if (fs.existsSync(new URL('tmp/fullcoverage/delegated.json', D))) delegated = new Set(JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/delegated.json', D), 'utf8')));
const SUR = new Set('王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤'.split(''));
const FX = new Set('欧阳司马诸葛上官皇甫东方夏侯尉迟公孙长孙慕容司徒司空宇文轩辕令狐呼延端木南宫独孤拓跋'.split(''));
const ADMIN = /[市县区镇乡]$/, TOPO = /[湖洲嘴岗墩潭矶垸堰坝渡村湾冲坳坪堡营屯庄坊巷弄祠寺阁堂庙庵塔陵墓冢坟茔塚]$/;
const rem = [];
for (const w of cw) { const s = w.word; if (done.has(s) || delegated.has(s)) continue; if (s.length >= 3 && ADMIN.test(s)) continue; if (s.length === 3 && TOPO.test(s)) continue; if ((s.length === 2 || s.length === 3) && SUR.has(s[0])) continue; if (s.length >= 2 && FX.has(s.slice(0, 2))) continue; rem.push(s); }
const labels = ['A', 'B', 'C'];
let idx = 0; const newDelegated = [...delegated];
for (const lab of labels) {
  const slice = rem.slice(idx, idx + SUB); idx += SUB;
  fs.writeFileSync(new URL('tmp/fullcoverage/sub-' + lab + '.json', D), JSON.stringify({ label: lab, n: slice.length, words: slice }, null, 1) + '\n');
  for (const w of slice) newDelegated.push(w);
  console.log('sub-' + lab, slice.length, 'first=' + slice[0], 'last=' + slice[slice.length - 1]);
}
const localSlice = rem.slice(idx, idx + LOCAL); idx += LOCAL;
fs.writeFileSync(new URL('tmp/fullcoverage/local.json', D), JSON.stringify({ label: 'local', n: localSlice.length, words: localSlice }, null, 1) + '\n');
for (const w of localSlice) newDelegated.push(w);
fs.writeFileSync(new URL('tmp/fullcoverage/delegated.json', D), JSON.stringify([...new Set(newDelegated)], null, 0) + '\n');
console.log('local', localSlice.length, 'first=' + localSlice[0]);
console.log('remaining-for-main:', rem.length - idx, '| total remaining:', rem.length, '| delegated total:', new Set(newDelegated).size);