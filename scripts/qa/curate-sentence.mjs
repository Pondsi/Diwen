// 句子策展辅助（机械）：给定 surface 与句子，自动定位 span 并校验"恰好出现一次"。
// 用法：node curate-sentence.mjs <surface> <sentence>  → 输出 {start,end,ok,reason}
import { pathToFileURL } from 'node:url';
const CJK = /[㐀-鿿]/u;
export function locate(surface, sentence) {
  const occurrences = sentence.split(surface).length - 1;
  if (occurrences !== 1) return { ok: false, reason: 'surface出现' + occurrences + '次（须恰好1次）', occurrences };
  const start = sentence.indexOf(surface);
  const end = start + surface.length;
  if (!CJK.test(sentence)) return { ok: false, reason: '句子须含中文' };
  return { ok: true, start, end, surface, sentence };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [surface, sentence] = process.argv.slice(2);
  console.log(JSON.stringify(locate(surface, sentence)));
}