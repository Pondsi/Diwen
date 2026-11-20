// 追加子代理片：从主线剩余切 sub-D/E（各 size），更新 delegated。用法：node carve-extra.mjs [labels=D,E] [size=300]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const labels = (process.argv[2] || 'D,E').split(',');
const SIZE = parseInt(process.argv[3] || '300', 10);
const cw = JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/content-words.json', D), 'utf8')).words;
const dir = new URL('tmp/fullcoverage/', D);
const done = new Set();
for (const f of fs.readdirSync(dir)) {
  if (/^(main-drafts-\d+|drafts-shard-\d+|mech-proper|sub-drafts-[A-Z]|drafts-local)\.json$/.test(f)) {
    try { const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')); for (const k of Object.keys(j.results || {})) done.add(k); } catch (e) {}
  }
}
let delegated = fs.existsSync(new URL('tmp/fullcoverage/delegated.json', D)) ? JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/delegated.json', D), 'utf8')) : [];
const dset = new Set(delegated);
const SUR = new Set('王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤'.split(''));
const FX = new Set('欧阳司马诸葛上官皇甫东方夏侯尉迟公孙长孙慕容司徒司空宇文轩辕令狐呼延端木南宫独孤拓跋'.split(''));
const ADMIN = /[市县区镇乡]$/, TOPO = /[湖洲嘴岗墩潭矶垸堰坝渡村湾冲坳坪堡营屯庄坊巷弄祠寺阁堂庙庵塔陵墓冢坟茔塚]$/;
const rem = [];
for (const w of cw) { const s = w.word; if (done.has(s) || dset.has(s)) continue; if (s.length >= 3 && ADMIN.test(s)) continue; if (s.length === 3 && TOPO.test(s)) continue; if ((s.length === 2 || s.length === 3) && SUR.has(s[0])) continue; if (s.length >= 2 && FX.has(s.slice(0, 2))) continue; rem.push(s); }
let idx = 0;
for (const lab of labels) {
  const slice = rem.slice(idx, idx + SIZE); idx += SIZE;
  fs.writeFileSync(new URL('tmp/fullcoverage/sub-' + lab + '.json', D), JSON.stringify({ label: lab, n: slice.length, words: slice }, null, 1) + '\n');
  for (const w of slice) dset.add(w);
  console.log('sub-' + lab, slice.length, 'first=' + slice[0], 'last=' + slice[slice.length - 1]);
}
fs.writeFileSync(new URL('tmp/fullcoverage/delegated.json', D), JSON.stringify([...dset], null, 0) + '\n');
console.log('remaining-for-main:', rem.length - idx, '| delegated total:', dset.size);