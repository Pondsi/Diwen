// 主线取词：剩余候选（排除 done ∪ delegated），打印 NEXT-N。防与子代理/本地重复。
// 用法：node fetch-main.mjs [n=120]
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const N = parseInt(process.argv[2] || '120', 10);
const cw = JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/content-words.json', D), 'utf8')).words;
const dir = new URL('tmp/fullcoverage/', D);
const done = new Set();
for (const f of fs.readdirSync(dir)) {
  if (/^(main-drafts-\d+|drafts-shard-\d+|mech-proper|sub-drafts-[A-Z]|drafts-local)\.json$/.test(f)) {
    try { const j = JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')); for (const k of Object.keys(j.results || {})) done.add(k); } catch (e) {}
  }
}
let delegated = new Set();
if (fs.existsSync(new URL('tmp/fullcoverage/delegated.json', D))) delegated = new Set(JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/delegated.json', D), 'utf8')));
const SUR = new Set('王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤'.split(''));
const FX = new Set('欧阳司马诸葛上官皇甫东方夏侯尉迟公孙长孙慕容司徒司空宇文轩辕令狐呼延端木南宫独孤拓跋'.split(''));
const ADMIN = /[市县区镇乡]$/, TOPO = /[湖洲嘴岗墩潭矶垸堰坝渡村湾冲坳坪堡营屯庄坊巷弄祠寺阁堂庙庵塔陵墓冢坟茔塚]$/;
const rem = [];
for (const w of cw) { const s = w.word; if (done.has(s) || delegated.has(s)) continue; if (s.length >= 3 && ADMIN.test(s)) continue; if (s.length === 3 && TOPO.test(s)) continue; if ((s.length === 2 || s.length === 3) && SUR.has(s[0])) continue; if (s.length >= 2 && FX.has(s.slice(0, 2))) continue; rem.push(s); }
console.log('remaining-for-main:', rem.length, '| done:', done.size, '| delegated:', delegated.size);
console.log('NEXT' + N + ':', JSON.stringify(rem.slice(0, N)));