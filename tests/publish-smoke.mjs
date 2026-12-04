// publish-smoke.mjs —— 发布形态冒烟测试
//
// 为什么需要它：本仓有过两次「测试全绿但发布包崩」的事故——
//   ① v15 把既有的 liushu 字段覆盖成对象，720 项回归没抓到（没有断言该字段类型）；
//   ② grounding.mjs 的数据目录写死为仓库相对路径，不认 DIWEN_DATA_DIR，
//      char-server 测试在仓库内跑是绿的，打包后 serve 一请求就 ENOENT 崩掉。
// 共同点都是「只在仓库内验证、没验证发布形态」。本脚本补上这一层。
//
// 两层校验：
//   A. npm pack --dry-run --json 列出的实际打包内容必须齐（防「文件被 files 字段漏掉」）
//   B. 把 packages/diwen 拷到临时目录，从那里起 serve 并打三个端点
//      （防「运行时路径/依赖在隔离环境下崩」）
//
// 用法：node tests/publish-smoke.mjs   （约 40–90 秒，已在 standalone 回归内）

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync, spawn } from 'node:child_process';

const CWD = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const PKG = path.join(CWD, 'packages', 'diwen');

let passed = 0;
const ok = () => { passed += 1; };
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

if (!fs.existsSync(path.join(PKG, 'package.json'))) {
  console.error('缺少 packages/diwen，先跑 node scripts/build-npm.mjs');
  process.exit(1);
}

// ── A. 打包内容校验 ──
{
  // 用 node + npm-cli.js 调用，避免 Windows 上 npm.cmd 需要 shell 的问题
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const useNpmCli = fs.existsSync(npmCli);
  const r = useNpmCli
    ? spawnSync(process.execPath, [npmCli, 'pack', '--dry-run', '--json'], { cwd: PKG, encoding: 'utf8' })
    : spawnSync('npm', ['pack', '--dry-run', '--json'], { cwd: PKG, encoding: 'utf8', shell: true });
  if (r.status !== 0) { fail('npm pack --dry-run 失败: ' + (r.stderr || '').slice(0, 200)); }
  else {
    const info = JSON.parse(r.stdout)[0];
    const files = new Set((info.files || []).map(f => f.path.replace(/\\/g, '/')));
    const REQUIRED = [
      'package.json', 'index.mjs', 'serve.mjs', 'env.cjs',
      'dist/core.mjs', 'dist/serve.mjs', 'dist/data.enc',
    ];
    const missing = REQUIRED.filter(f => !files.has(f));
    if (missing.length) fail('发布包缺必要文件: ' + missing.join(', '));
    else ok();

    // 加密数据必须是唯一的大文件，且不能把未加密的 data/ 打进来
    const leaked = [...files].filter(f => f.startsWith('data/'));
    if (leaked.length) fail('发布包泄漏了未加密 data/: ' + leaked.slice(0, 5).join(', '));
    else ok();

    if (files.has('dist/data.enc') && info.size > 0) ok();
    else fail('dist/data.enc 缺失或为空');
  }
}

// ── A2. 下游包：README 里让用户跑的文件，必须真的在 tarball 里 ──
// 事故原型：diwen-dsh 的包内 README 写着 `node selftest.mjs`，但 files 字段没带
// selftest.mjs，装完照着 README 做必失败（本轮 round251 抓到并修）。
// 这里不维护文件白名单，而是从 README 的 `node X.mjs` 反查——README 改了就自动跟着查。
{
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  for (const name of ['diwen-mcp', 'diwen-dsh']) {
    const dir = path.join(CWD, 'packages', name);
    const r = spawnSync(process.execPath, [npmCli, 'pack', '--dry-run', '--json'], { cwd: dir, encoding: 'utf8' });
    if (r.status !== 0) { fail(`${name}: npm pack --dry-run 失败 ` + (r.stderr || '').slice(0, 200)); continue; }
    const files = new Set((JSON.parse(r.stdout)[0].files || []).map(f => f.path.replace(/\\/g, '/')));
    const rdm = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
    const referenced = [...new Set([...rdm.matchAll(/node\s+([\w.-]+\.mjs)/g)].map(m => m[1]))];
    const missing = referenced.filter(f => !files.has(f));
    if (missing.length) fail(`${name}: README 让用户跑 ${missing.join(', ')}，但发布包里没有`);
    else ok();
  }
}

// ── A3. 发布版 README 不得硬编码版本号 ─────────────────────
// 事故原型（同类错已犯三次）：`diwen-dsh@0.3.2`、`依赖 ^6.7.0`、日志示例 `v6.3.2 ready`
// 全都写死在 README 里，包升到 8.x 后它们还在指着旧版本——而「写死必过期」没有自动闸。
//
// 规则只针对**会过期的当前态声明**：
//   package@x.y.z（@8.1.0 这种包版本钉死）
//   ^x.y.z / ~x.y.z（依赖范围钉死）
//   vx.y.z（日志示例里的版本）
//   「当前版本 x.y.z」
// 不拦裸的 x.y.z：那是历史事实（「What's new in 6.15.0」「diwen 6.3.0 起含 X」），
// 它们不会过期，拦了反而逼着人把历史改没。
const STALE_VERSION = [
  { re: /\b(diwen|diwen-mcp|diwen-dsh)@\d+\.\d+\.\d+/, why: '包版本钉死（应只提包名，版本看 npm）' },
  { re: /[\^~]\d+\.\d+\.\d+/, why: '依赖范围钉死（应指向 package.json）' },
  { re: /\bv\d+\.\d+\.\d+\b/, why: '日志示例里的版本钉死（应写 v<版本号>）' },
  { re: /当前版本[^\d]*\d+\.\d+\.\d+/, why: '「当前版本 X.Y.Z」会过期（应指向 package.json / npm）' },
];
{
  for (const name of ['diwen', 'diwen-mcp', 'diwen-dsh']) {
    const rdm = fs.readFileSync(path.join(CWD, 'packages', name, 'README.md'), 'utf8');
    const bad = [];
    for (const { re, why } of STALE_VERSION) {
      for (const m of rdm.matchAll(new RegExp(re.source, 'g'))) bad.push(`${JSON.stringify(m[0])} —— ${why}`);
    }
    if (bad.length) fail(`${name}: README 硬编码了版本号：${bad.join('；')}`);
    else ok();
  }
}

// ── B. 隔离目录运行 ──
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'diwen-smoke-'));
const stage = path.join(tmpRoot, 'diwen');
fs.mkdirSync(stage, { recursive: true });
// 只拷发布文件（不拷 node_modules / 源码），模拟真实安装后的形态
for (const name of ['package.json', 'index.mjs', 'serve.mjs', 'env.cjs', 'index.d.ts', 'README.md', 'LICENSE']) {
  const src = path.join(PKG, name);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(stage, name));
}
fs.mkdirSync(path.join(stage, 'dist'), { recursive: true });
for (const name of fs.readdirSync(path.join(PKG, 'dist'))) {
  fs.copyFileSync(path.join(PKG, 'dist', name), path.join(stage, 'dist', name));
}

const port = 7800 + Math.floor(Math.random() * 150);
const child = spawn(process.execPath, ['serve.mjs', '--port', String(port)], {
  cwd: stage, stdio: ['ignore', 'pipe', 'pipe'],
});
let out = '', err = '';
child.stdout.on('data', d => { out += d; });
child.stderr.on('data', d => { err += d; });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitReady(tries = 40) {
  for (let i = 0; i < tries; i++) {
    await sleep(1500);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(4000) });
      if (r.ok) return await r.json();
    } catch { /* not ready */ }
    if (child.exitCode !== null) return null;
  }
  return null;
}

try {
  const health = await waitReady();
  if (!health) {
    fail(`隔离目录 serve 未就绪。stdout=${out.slice(0, 200)} stderr=${err.slice(0, 300)}`);
  } else {
    ok();
    if (health.l0Chars === 55000 && health.charMeanings === 55000) ok();
    else fail(`隔离目录数据未加载正确: ${JSON.stringify(health)}`);

    // 三个端点实打
    const charRes = await fetch(`http://127.0.0.1:${port}/char/${encodeURIComponent('水')}`, { signal: AbortSignal.timeout(15000) });
    const charBody = await charRes.json();
    if (charRes.ok && charBody.char === '水' && charBody.meaning) ok();
    else fail('隔离目录 /char 水 失败: ' + JSON.stringify(charBody).slice(0, 200));

    const gapRes = await fetch(`http://127.0.0.1:${port}/char/${encodeURIComponent('𠀓')}`, { signal: AbortSignal.timeout(15000) });
    const gapBody = await gapRes.json();
    if (gapRes.ok && gapBody.gap === true && gapBody.meaning === null && gapBody.refs?.kangxi) ok();
    else fail('隔离目录 /char 义阙字 失败: ' + JSON.stringify(gapBody).slice(0, 200));

    const findRes = await fetch(`http://127.0.0.1:${port}/find?radical=${encodeURIComponent('水')}&gap=1&scope=ext&limit=2`, { signal: AbortSignal.timeout(15000) });
    const findBody = await findRes.json();
    if (findRes.ok && findBody.total > 0 && findBody.returned <= 2) ok();
    else fail('隔离目录 /find 失败: ' + JSON.stringify(findBody).slice(0, 200));

    // 隔离目录必须没有仓库的 data/ 目录——证明它真的靠 env 解密而非读源码目录
    if (!fs.existsSync(path.join(stage, 'data'))) ok();
    else fail('隔离目录出现了 data/，说明未走 DIWEN_DATA_DIR 解密路径');
  }
} finally {
  child.kill('SIGKILL');
  await sleep(300);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`发布形态冒烟通过 ${passed} 项`);
if (passed !== 14) { console.error(`期望 14 项，实为 ${passed} 项`); process.exit(1); }
