// 长跑管线的共享安全读写：写方原子落盘（tmp+rename），读方对撕裂读重试。
// 根因：curate-local 每批 writeFileSync 覆盖 50+MB 草案、merge 覆盖 roots，二者非原子；
// 并发读（监督抽查、共识/标注脚本、copyFileSync 快照）会读到半截 JSON 而 SyntaxError（2026-11-23 实测咬到 field-consensus）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// 管线里既传绝对路径字符串也传 whatwg URL（new URL(rel, import.meta.url)）→ 统一归一
const asPath = (f) => (f instanceof URL ? fileURLToPath(f) : String(f));
const sleepMs = (ms) => { const t = Date.now(); while (Date.now() - t < ms) { /* 退避 */ } };

export function writeAtomic(file, data, { tries = 6, waitMs = 200 } = {}) {
  const target = asPath(file), tmp = target + '.writing';
  fs.writeFileSync(tmp, data);
  for (let i = 1; ; i++) {
    try { fs.renameSync(tmp, target); return; }
    catch (e) {
      if (i >= tries) {
        console.log('ATOMIC FALLBACK', path.basename(target), String(e.code || ''), '→ 直接写');
        fs.writeFileSync(target, data);
        try { fs.unlinkSync(tmp); } catch (e2) { /* 残留 tmp 无害 */ }
        return;
      }
      sleepMs(waitMs * i);
    }
  }
}

export function readJsonRetry(file, { tries = 8, waitMs = 1500 } = {}) {
  const target = asPath(file);
  for (let i = 0; ; i++) {
    try { return JSON.parse(fs.readFileSync(target, 'utf8')); }
    catch (e) { if (i >= tries) throw e; sleepMs(waitMs); }
  }
}

// 快照一份正被写入的 JSON：取到可解析的完整副本后原子落盘（copyFileSync 会复制出半截文件）。
export function copyJsonAtomic(src, dst, opts) { writeAtomic(dst, JSON.stringify(readJsonRetry(src, opts))); }
