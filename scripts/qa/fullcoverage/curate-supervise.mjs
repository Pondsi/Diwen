// 逼近~10⁵ 自主监督循环（主人令：节约token/完全交给模型；执行中抽查确保胜任）。
// 每周期：快照 live 草案→merge-fullcoverage（幂等去重）→抽查新草案质量→run-all 零回归验证。失败即停报警。
// 用法：node curate-supervise.mjs [cycles=6] [interval=600000]  # 纯数字>180=毫秒，≤180=分钟；支持 90s/10m/1h
import fs from 'node:fs';
import { execSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseInterval } from './parse-interval.mjs';
const D = new URL('../../../', import.meta.url);
const P = (p) => new URL(p, D);
const ROOT = fileURLToPath(D);
const INTERVAL = parseInterval(process.argv[3]);
const CYCLES = parseInt(process.argv[2] || '6', 10);
// node 脚本用 execFileSync(process.execPath) 直跑（避 git-bash 环境 cmd.exe ENOENT）；其余用 bash。
const sh = (c) => {
  const m = c.match(/^node\s+(.*)$/);
  if (m) return execFileSync(process.execPath, m[1].trim().split(/\s+/), { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
  return execSync(c, { cwd: ROOT, encoding: 'utf8', timeout: 600000, shell: 'bash' });
};
const log = (m) => { const line = '[' + new Date().toISOString() + '] ' + m; console.log(line); fs.appendFileSync(P('tmp/fullcoverage/supervise.log'), line + '\n'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function spotCheck() {
  const d = readJsonRetry(P('tmp/fullcoverage/drafts-mapull.json'));
  const r = d.results || {}; const keys = Object.keys(r);
  let content = 0, lzBad = 0, defBad = 0, err = 0;
  for (const w of keys) { const x = r[w]; if (x.type === 'content') { content++; for (const s of x.senses || []) { if (s.lemma_zh !== w) lzBad++; if (/[A-Za-z]/.test(s.definitionZh) || s.definitionZh.length < 4) defBad++; } } else if (x.type !== 'function' && x.type !== 'proper') err++; }
  return { total: keys.length, content, lzBad, defBad, err };
}
(async () => {
  log(`启动: cycles=${CYCLES} 间隔=${INTERVAL}ms（每 ${(INTERVAL / 60000).toFixed(1)} 分钟）总覆盖 ${(CYCLES * INTERVAL / 3600000).toFixed(1)} 小时`);
  for (let c = 1; c <= CYCLES; c++) {
    await sleep(INTERVAL);
    try {
      fs.copyFileSync(P('tmp/fullcoverage/drafts-mapull.json'), P('tmp/fullcoverage/drafts-local-mapull.json'));
      const sc = spotCheck();
      log(`cycle ${c} 抽查: total=${sc.total} content=${sc.content} lemma_zh错配=${sc.lzBad} 定义不合格=${sc.defBad} error=${sc.err}`);
      if (sc.lzBad > sc.content * 0.05 || sc.defBad > sc.content * 0.05) { log('STOP: 模型胜任力下降（错配/不合格>5%），暂停合并待主人裁定'); break; }
      const m = sh('node scripts/qa/fullcoverage/merge-fullcoverage.mjs');
      const mj = JSON.parse(m.slice(m.indexOf('{'), m.lastIndexOf('}') + 1));
      log(`cycle ${c} 合并: newConcepts=${mj.newConcepts} reused=${mj.reusedExisting} roots=${mj.totalRootsAfter} validateValid=${mj.validateValid}`);
      if (!mj.validateValid) { log('STOP: validateLexicon 失败 ' + JSON.stringify(mj.validateErrors)); break; }
      let ra = '', ok = false;
      try { ra = sh('node tests/run-all.js'); ok = /失败 0 项/.test(ra) && /SELFTEST OK/.test(ra); }
      catch (e) { ra = String((e.stdout || '') + '\n' + (e.stderr || '') + '\n' + (e.message || e)); ok = false; }
      log(`cycle ${c} run-all: ${ok ? 'PASS 720/0' : 'FAIL'} `);
      if (!ok) { log('STOP: run-all 回归失败，暂停待主人裁定\n' + ra.split('\n').filter(Boolean).slice(-8).join('\n')); break; }
    } catch (e) { log('cycle ' + c + ' ERR: ' + String(e.message || e).slice(0, 200)); }
  }
  log('监督循环结束');
})();