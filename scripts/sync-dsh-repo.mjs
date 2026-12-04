// sync-dsh-repo.mjs —— 把 dsh-diwen 组装成「插件专属仓」并推送
//
//   node scripts/sync-dsh-repo.mjs [--dry-run] [--fresh-history]
//
// 为什么需要它：dsh-diwen 是 **dsh 插件专用仓**，不是主仓的镜像。此前它与主仓同 commit，
// 插件用户 clone 下来看到的是整个 Diwen（含 55,000 字的数据文档、构建脚本、测试），
// 而他们要的只是插件本身。
//
// 做法：在临时 worktree 里把 dsh/main 的树替换成「插件包 + 插件文档站」，提交后推到
// dsh 的 main/delivery。**保留历史不做 force**——从这个提交起仓库内容就是插件；
// 要连历史里的旧 Diwen 内容一起清掉需要 force-push，那是单独的、不可逆的决定。
//
// 组装规则（只收插件自己的文件，不收 node_modules / package-lock）：
//   packages/diwen-dsh/{index.js,package.json,cordis.patch.yml,selftest.mjs,README.md,LICENSE,skills/}
//     → 仓库根（仓库就是 npm 包，dsh plugin add ./克隆目录 直接可用）
//   docs/dsh/*.html + docs/DSH-FORCE-USAGE.md → docs/（Pages 发布这个目录）
//   .github/workflows/pages.yml → 插件专属版（发 docs/）
//
// 主仓的 pages.yml 不再管 dsh：它只在 Pondsi/Diwen 上跑，发 docs/api。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');
// --fresh-history：用一个无父提交（根提交）替代旧历史并 force-push。
// 用途：把历史里残留的旧 Diwen 全量内容清掉。**不可逆**——已 clone 的人无法 pull，
// 且旧历史在 GitHub 上不再可达（主仓 origin/gitee 仍保留全部内容）。
const FRESH = process.argv.includes('--fresh-history');

const git = (args, cwd = ROOT) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`git ${args.join(' ')} 失败：${(r.stderr || r.stdout || '').slice(0, 300)}`);
    process.exit(1);
  }
  return r.stdout;
};

// 插件包自身的文件（node_modules / package-lock.json 不进仓：那是安装产物）
const PLUGIN_FILES = ['index.js', 'package.json', 'cordis.patch.yml', 'selftest.mjs', 'README.md', 'LICENSE'];

// 插件仓专属的 Pages workflow：发 docs/（仓库根就是插件包，站点讲插件）
function dshWorkflow() {
  return `# dsh-diwen（dsh 插件专用仓）的 Pages：发布 docs/ 插件文档。
# 由 scripts/sync-dsh-repo.mjs 从主仓生成，请勿手改。
# 与主仓的 pages.yml 同一套防坑逻辑（artifact 可见性轮询、部署后 200 校验）。
name: pages

on:
  push:
    branches: [main]
    paths:
      - 'docs/**'
      - '.github/workflows/pages.yml'
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: docs

      - name: Wait for the pages artifact to be visible
        env:
          GH_TOKEN: \${{ github.token }}
          REPO: \${{ github.repository }}
          RUN_ID: \${{ github.run_id }}
        run: |
          for i in $(seq 1 20); do
            count=$(gh api "/repos/$REPO/actions/runs/$RUN_ID/artifacts" \\
              --jq '[.artifacts[] | select(.name == "github-pages")] | length' 2>/dev/null || echo 0)
            echo "attempt $i: github-pages artifacts visible = $count"
            if [ "$count" -ge 1 ]; then exit 0; fi
            sleep 3
          done
          echo "::error::github-pages artifact never became visible; not deploying"
          exit 1

      - id: deployment
        uses: actions/deploy-pages@v4

      - name: Verify the published site responds
        env:
          PAGE_URL: \${{ steps.deployment.outputs.page_url }}
        run: |
          for i in $(seq 1 12); do
            code=$(curl -s -o /dev/null -w '%{http_code}' -L "$PAGE_URL" || echo 000)
            echo "attempt $i: $PAGE_URL -> $code"
            if [ "$code" = "200" ]; then exit 0; fi
            sleep 5
          done
          echo "::error::published site did not return 200"
          exit 1
`;
}

// ⓪ 先刷文档站：版本徽章要跟 package.json 走，而它在每次 bump 后都会变。
// 以前这是「改源文档 → gen-dsh-docs → sync-dsh-repo」三步，漏第二步就同步了旧文档——
// 现在 sync 自己先跑生成，顺序不会再错。
console.log('⓪ 重新生成 docs/dsh 文档站 …');
const gen = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'gen-dsh-docs.mjs')], {
  cwd: ROOT, stdio: 'inherit',
});
if (gen.status !== 0) {
  console.error('   文档站生成失败，中止同步（否则 dsh 仓会拿到过期文档）');
  process.exit(gen.status ?? 1);
}

console.log('① 取 dsh 远端最新引用 …');
git(['fetch', 'dsh', 'main', 'delivery']);

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-sync-'));
console.log(`② 建临时 worktree（${work}）…`);
git(['worktree', 'add', '--detach', work, 'dsh/main']);

try {
  // 清空工作区（保留 .git 文件——worktree 的指针）
  console.log('③ 清空旧树，装入插件专属内容 …');
  for (const name of fs.readdirSync(work)) {
    if (name === '.git') continue;
    fs.rmSync(path.join(work, name), { recursive: true, force: true });
  }

  const pkgDir = path.join(ROOT, 'packages', 'diwen-dsh');
  for (const f of PLUGIN_FILES) {
    fs.copyFileSync(path.join(pkgDir, f), path.join(work, f));
    console.log(`   + ${f}`);
  }
  fs.cpSync(path.join(pkgDir, 'skills'), path.join(work, 'skills'), { recursive: true });
  console.log('   + skills/');

  fs.mkdirSync(path.join(work, 'docs'), { recursive: true });
  for (const f of ['index.html', 'force-usage.html']) {
    fs.copyFileSync(path.join(ROOT, 'docs', 'dsh', f), path.join(work, 'docs', f));
    console.log(`   + docs/${f}`);
  }
  fs.copyFileSync(path.join(ROOT, 'docs', 'DSH-FORCE-USAGE.md'), path.join(work, 'docs', 'DSH-FORCE-USAGE.md'));
  console.log('   + docs/DSH-FORCE-USAGE.md');

  fs.mkdirSync(path.join(work, '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(work, '.github', 'workflows', 'pages.yml'), dshWorkflow(), 'utf8');
  console.log('   + .github/workflows/pages.yml（插件专属版，发 docs/）');

  // 自检①：不该出现的目录
  for (const bad of ['node_modules', 'package-lock.json', 'data', 'src', 'tests', 'scripts']) {
    if (fs.existsSync(path.join(work, bad))) {
      console.error(`   ✗ 组装结果里出现了 ${bad}——组装规则错了`);
      process.exit(1);
    }
  }
  // 自检②：该出现的文件必须都在。只查「不该有的没有」会漏掉一种错——
  // 拷贝规则写错（比如路径拼错）导致该有的没拷进去，仓库还是「干净」的，
  // 但用户 clone 下来跑不起来。这里逐个点名，少一个就中止。
  const REQUIRED = [
    'index.js', 'package.json', 'cordis.patch.yml', 'selftest.mjs', 'README.md', 'LICENSE',
    path.join('skills', 'diwen', 'SKILL.md'),
    path.join('docs', 'index.html'), path.join('docs', 'force-usage.html'), path.join('docs', 'DSH-FORCE-USAGE.md'),
    path.join('.github', 'workflows', 'pages.yml'),
  ];
  const missing = REQUIRED.filter(f => !fs.existsSync(path.join(work, f)));
  if (missing.length) {
    console.error(`   ✗ 组装结果缺这些文件：${missing.join(', ')}`);
    process.exit(1);
  }
  // 自检③：package.json 必须是插件包（名字对得上），别把主仓的 package.json 拷进来了
  const assembled = JSON.parse(fs.readFileSync(path.join(work, 'package.json'), 'utf8'));
  if (assembled.name !== 'diwen-dsh') {
    console.error(`   ✗ 组装进来的 package.json 是 ${assembled.name}，应是 diwen-dsh`);
    process.exit(1);
  }
  console.log(`   ✓ 自检通过（${REQUIRED.length} 个必需文件齐全，无越界内容）`);

  git(['add', '-A'], work);
  const status = git(['status', '--porcelain'], work);
  const changed = status.trim().split('\n').filter(Boolean);
  console.log(`④ 变更 ${changed.length} 项`);

  if (DRY) {
    console.log('（--dry-run，不提交不推送）');
    for (const l of changed.slice(0, 20)) console.log('   ' + l);
    if (changed.length > 20) console.log(`   … 共 ${changed.length} 项`);
    if (FRESH) console.log('（--fresh-history：正式运行时会建根提交并 force-push，历史被替换）');
  } else {
    const msg =
      'dsh-diwen：dsh 插件专属仓（插件包文件 + 插件文档站 docs/）\n\n' +
      '由主仓 scripts/sync-dsh-repo.mjs 组装推送。仓库根就是 npm 包 diwen-dsh 的内容，\n' +
      'dsh plugin add ./克隆目录 可直接用；Pages 发布 docs/（插件安装与强制层开关）。';
    let head;
    if (FRESH) {
      // 根提交（无父）：历史从这里开始，旧的 Diwen 全量历史不再可达
      const tree = git(['write-tree'], work).trim();
      head = git(['commit-tree', tree, '-m', msg], work).trim();
      console.log(`⑤ 根提交 ${head.slice(0, 7)}（无父，历史从此开始）`);
      git(['push', '--force', 'dsh', `${head}:main`], work);
      git(['push', '--force', 'dsh', `${head}:delivery`], work);
      console.log('⑥ 已 force-push 到 dsh 的 main / delivery（旧历史不再可达）');
    } else {
      git(['commit', '-m', msg], work);
      head = git(['rev-parse', 'HEAD'], work).trim();
      console.log(`⑤ 提交 ${head.slice(0, 7)}`);
      git(['push', 'dsh', 'HEAD:main'], work);
      git(['push', 'dsh', 'HEAD:delivery'], work);
      console.log('⑥ 已推送到 dsh 的 main / delivery');
    }
  }
} finally {
  git(['worktree', 'remove', '--force', work]);
  console.log('worktree 已清理');
}
