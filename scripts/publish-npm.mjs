// publish-npm.mjs —— 按依赖顺序发布 diwen 核心与下游包
//
//   NPM_TOKEN=xxxxx node scripts/publish-npm.mjs [--with-downstream] [--dry-run] [--wait 600]
//
// 为什么需要它：三个包的发布有顺序依赖。`diwen-mcp` / `diwen-dsh` 的 dependencies 指向
// 核心的 `^x.y.z`，核心没在 registry 上出现之前发下游，用户装下去就会解析失败或者拿到旧核心。
// 而 registry 同步有 2–3 分钟延迟（dist-tags 与 versions 还不是同一个节奏），
// 所以这里每发一个包都轮询到「该版本在 registry 上可查」再继续。
//
// 凭据只从环境变量读，不落盘、不打印、不进命令行参数（命令行参数会出现在进程列表里）。
// 本地若把 token 存在自己的凭据文件里，用一个不入仓的包装脚本读出来塞进 NPM_TOKEN 即可。

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY = 'https://registry.npmjs.org/';
const NPM_CLI = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

const argv = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const DRY = argv.includes('--dry-run');
const WITH_DOWNSTREAM = argv.includes('--with-downstream');
const WAIT_SECONDS = Number(argOf('--wait', 600));

// `^x.y.z` 是否盖得住版本 v（只支持 ^ 与 ~ 前缀，本仓只用到这两种）。
// ^8.20.0 盖 8.20.1 与 8.99.0，不盖 9.0.0；~8.20.0 只盖 8.20.x。
function caretCovers(range, version) {
  const m = String(range).match(/^([\^~]?)(\d+)\.(\d+)\.(\d+)/);
  const v = String(version).match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m || !v) return false;
  const op = m[1];
  const [rMaj, rMin, rPat] = [Number(m[2]), Number(m[3]), Number(m[4])];
  const [cMaj, cMin, cPat] = [Number(v[1]), Number(v[2]), Number(v[3])];
  if (cMaj !== rMaj) return false;
  if (op === '~') return cMin === rMin && cPat >= rPat;
  return cMin > rMin || (cMin === rMin && cPat >= rPat);
}

const token = process.env.NPM_TOKEN || process.env.npm_config_//registry.npmjs.org/:_authToken;
if (!DRY && !token) {
  console.error('缺少 NPM_TOKEN 环境变量（--dry-run 也需要能解析包内容，但不需要 token）');
  process.exit(1);
}

const env = {
  ...process.env,
  npm_config_registry: REGISTRY,
  ...(token ? { 'npm_config_//registry.npmjs.org/:_authToken': token, npm_config_always_auth: 'true' } : {}),
};

function runNpm(args, cwd, { quiet = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [NPM_CLI, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; if (!quiet) process.stdout.write(d); });
    child.stderr.on('data', (d) => { out += d; if (!quiet) process.stderr.write(d); });
    child.on('close', (code) => resolve({ code, out }));
  });
}

const pkgOf = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel, 'package.json'), 'utf8'));

// registry 上的版本可查了没（用 versions 列表而不是 dist-tags：两者同步节奏不同，
// 早发的包常常已经在 versions 里但 latest 还指着旧版本）
async function waitForVersion(name, version) {
  const deadline = Date.now() + WAIT_SECONDS * 1000;
  let tries = 0;
  while (Date.now() < deadline) {
    tries += 1;
    const r = await runNpm(['view', `${name}@${version}`, 'version', '--registry', REGISTRY], ROOT, { quiet: true });
    if (r.code === 0 && r.out.includes(version)) {
      console.log(`   ✓ ${name}@${version} 已在 registry 上可查（第 ${tries} 次轮询）`);
      return true;
    }
    await new Promise((res) => setTimeout(res, 15000));
  }
  console.error(`   ✗ 等待 ${name}@${version} 超时（${WAIT_SECONDS}s）`);
  return false;
}

// 发布目标：默认核心包；--with-downstream 按依赖顺序连发下游；
// --dir 只发指定那一个（补发单个包时用，避免重发已发布的包——npm 不允许覆盖同版本）。
const DIR_ONLY = argOf('--dir', null);
const targets = [];
if (DIR_ONLY) {
  targets.push({ rel: DIR_ONLY, name: JSON.parse(fs.readFileSync(path.join(ROOT, DIR_ONLY, 'package.json'), 'utf8')).name });
} else {
  targets.push({ rel: 'packages/diwen', name: 'diwen' });
  if (WITH_DOWNSTREAM) {
    targets.push({ rel: 'packages/diwen-mcp', name: 'diwen-mcp' });
    targets.push({ rel: 'packages/diwen-dsh', name: 'diwen-dsh' });
  }
}

for (const t of targets) {
  const pkg = pkgOf(t.rel);
  console.log(`\n== ${pkg.name}@${pkg.version}（${t.rel}）==`);
  if (pkg.dependencies?.diwen) {
    const range = pkg.dependencies.diwen;
    const core = pkgOf('packages/diwen').version;
    console.log(`   依赖 diwen ${range}（本地核心 ${core}）`);
    // 守卫的本意是「下游声明的范围必须盖得住本地核心」，不是「范围下限 == 核心版本」。
    // ^8.20.0 盖得住 8.20.1；拿字符串相等去比，补丁版就会被误判成不一致。
    if (!caretCovers(range, core)) {
      console.error(`   本地核心版本 ${core} 不在下游声明的 ${range} 范围内，先改 package.json 再发`);
      process.exit(1);
    }
  }
  const args = ['publish', '--access', 'public', '--registry', REGISTRY];
  if (DRY) args.push('--dry-run');
  const r = await runNpm(args, path.join(ROOT, t.rel));
  if (r.code !== 0) {
    console.error(`   发布失败，退出码 ${r.code}`);
    process.exit(r.code ?? 1);
  }
  if (!DRY) {
    const okWait = await waitForVersion(pkg.name, pkg.version);
    if (!okWait) process.exit(1);
  }
}

// 发完 npm 包就同步 dsh 仓：它的 package.json / README 来自 packages/diwen-dsh，
// 发版不同步就等于「npm 是新版、GitHub 仓是旧版」。以前这是手动步骤，忘过。
// --no-dsh-sync 可跳过（比如只想重发 npm 不动 git）。
const NO_SYNC = argv.includes('--no-dsh-sync');
if (WITH_DOWNSTREAM && !NO_SYNC) {
  console.log('\n== 同步 dsh 插件专属仓 ==');
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'sync-dsh-repo.mjs'), ...(DRY ? ['--dry-run'] : [])], {
    cwd: ROOT, stdio: 'inherit',
  });
  if (r.status !== 0) {
    console.error('dsh 仓同步失败——npm 包已发，但 GitHub 仓还是旧内容');
    process.exit(r.status ?? 1);
  }
} else if (WITH_DOWNSTREAM) {
  console.log('\n（--no-dsh-sync：跳过 dsh 仓同步，记得自己跑 scripts/sync-dsh-repo.mjs）');
}

console.log(`\n${DRY ? '（dry-run，未真正发布）' : '全部发布完成'}`);
