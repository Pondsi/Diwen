// Layer1 机械备料（零模型）：Unihan 拼音机械取 + 虚词过滤 → content 清单（需策展）+ verbatim 清单（直入候选）。
// 用法：node scripts/qa/fullcoverage/mechanical-prep.mjs
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const wl = JSON.parse(fs.readFileSync(new URL('tmp/fullcoverage/wordlist.json', D), 'utf8'));
const words = wl.words.map((w) => w.word);
// 虚词集：particles/zh.json + 常见语法复合词
const particles = JSON.parse(fs.readFileSync(new URL('data/particles/zh.json', D), 'utf8')).particles || {};
const FUNC = new Set(Object.keys(particles));
const extraFunc = '一个 一些 一种 一样 一直 一定 一起 一边 一面 这个 这里 这样 这些 这种 这边 那个 那里 那样 那些 那种 自己 自身 彼此 大家 别人 人家 如果 假如 要是 因为 由于 所以 因此 因而 但是 可是 然而 不过 只是 就是 还是 或者 以及 并且 而且 不但 不仅 虽然 尽管 即使 哪怕 除非 无论 不管 只要 只有 除非 可以 可能 应该 必须 需要 能够 愿意 敢 肯 会 能 得 要 想 打算 进行 加以 予以 给予 起来 出来 出去 过来 过去 上来 下来 进来 进去 回来 回去 不是 没有 没 别 莫 勿 什么 怎么 怎样 如何 为什么 为何 哪里 哪儿 谁 多少 几 多 么 每 各 某 另 别 再 又 也 还 就 才 都 全 只 仅 净 刚 刚刚 已经 曾经 正在 将要 快要 马上 立刻 渐渐 逐渐 常常 经常 往往 总是 一直 始终 永远 临时 突然 忽然 偶尔 有时 当初 如今 现在 目前 今天 明天 昨天 今年 明年 去年 上面 下面 前面 后面 里面 外面 中间 之间 之上 之下 之前 之后 以内 以外 以来 以后 以前 以上 以下 左右 上下 前后 里外'.split(/\s+/);
for (const w of extraFunc) FUNC.add(w);
// Unihan 拼音
const readingsPath = new URL('tmp/research-20261116/round98-pinyin-data-shadow-guard/unihan/Unihan_Readings.txt', D);
const charReadings = new Map();
for (const line of fs.readFileSync(readingsPath, 'utf8').split('\n')) {
  if (line.startsWith('#') || !line.trim()) continue;
  const [cp, field, val] = line.split('\t');
  if (!cp || !cp.startsWith('U+')) continue;
  const ch = String.fromCodePoint(parseInt(cp.slice(2), 16));
  if (!charReadings.has(ch)) charReadings.set(ch, new Set());
  const set = charReadings.get(ch);
  if (field === 'kMandarin') for (const r of val.split(/\s+/)) if (r) set.add(r.toLowerCase());
  else if (field === 'kHanyuPinyin') for (const part of val.split(/\s+/)) { const r = part.split(':').pop(); if (r) set.add(r.toLowerCase()); }
}
function pinyinOf(word) { return [...word].map((ch) => { const rs = charReadings.get(ch); return rs ? [...rs] : []; }); }
const content = [], verbatim = [];
let noPinyin = 0;
for (const w of words) {
  if (FUNC.has(w)) { verbatim.push({ word: w, type: 'function', reason: '语法化虚词（particles/常用虚词表）' }); continue; }
  const py = pinyinOf(w);
  if (py.some((r) => r.length === 0)) noPinyin++;
  content.push({ word: w, pinyin: py });
}
const outDir = new URL('tmp/fullcoverage/', D);
fs.writeFileSync(new URL('content-words.json', outDir), JSON.stringify({ format: 'diwen-fullcoverage-content/1', n: content.length, words: content }, null, 1) + '\n');
fs.writeFileSync(new URL('verbatim-words.json', outDir), JSON.stringify({ format: 'diwen-fullcoverage-verbatim/1', n: verbatim.length, words: verbatim }, null, 1) + '\n');
console.log('total', words.length, '| content', content.length, '| verbatim(function)', verbatim.length, '| content缺拼音字', noPinyin);
console.log('content top30:', content.slice(0, 30).map((c) => c.word).join(' '));