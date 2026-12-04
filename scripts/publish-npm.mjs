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
import { spawn } from 'node:child_process';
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

const targets = [{ rel: 'packages/diwen', name: 'diwen' }];
if (WITH_DOWNSTREAM) {
  targets.push({ rel: 'packages/diwen-mcp', name: 'diwen-mcp' });
  targets.push({ rel: 'packages/diwen-dsh', name: 'diwen-dsh' });
}

for (const t of targets) {
  const pkg = pkgOf(t.rel);
  console.log(`\n== ${pkg.name}@${pkg.version}（${t.rel}）==`);
  if (pkg.dependencies?.diwen) {
    const range = pkg.dependencies.diwen;
    const want = range.replace(/^[\^~]/, '');
    const core = pkgOf('packages/diwen').version;
    console.log(`   依赖 diwen ${range}（本地核心 ${core}）`);
    if (want !== core) {
      console.error(`   本地核心版本 ${core} 与下游声明的 ${range} 不一致，先改 package.json 再发`);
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

console.log(`\n${DRY ? '（dry-run，未真正发布）' : '全部发布完成'}`);
