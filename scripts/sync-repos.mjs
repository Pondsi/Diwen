// 四仓库统一同步（主人指令 round149）：每次更新同时同步 公开GitHub + 私有GitHub + 公开本地 + 私有本地，确保版本一致。
// 流程：重建npm制品 → 刷新dsh vendor → 组装公开staging(public/专属文件+packages) → 同步公开本地+commit
//       → 发布公开GitHub → 提交私有本地 → 发布私有GitHub。
// 用法：node scripts/sync-repos.mjs ["commit message"]
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAGE = path.join(ROOT, 'tmp', 'public-repo');
const PUBLOCAL = path.join(ROOT, '..', 'dsh-diwen');
const msg = process.argv[2] || 'sync: 四仓库版本一致更新';
const sh = (c, o = {}) => execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...o });
const copyDir = (src, dst, skip = new Set(['node_modules', '.git'])) => {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d, skip); else fs.copyFileSync(s, d);
  }
};
console.log('[0/7] 版本一致性门禁（文档版本表 == package.json + 共享文档同文，失败即中止）');
sh('node scripts/qa/check-version-consistency.mjs');
console.log('[1/7] 重建 npm 制品');
sh('node scripts/build-npm.mjs');
console.log('[2/7] 壳包依赖 npm diwen（diwen-dsh/diwen-mcp 已去 vendor，无需刷新 vendor）');
console.log('[3/7] 组装公开 staging');
fs.rmSync(STAGE, { recursive: true, force: true });
copyDir(path.join(ROOT, 'public'), STAGE);   // 公开专属源全量（README/说明.md/SPONSORS.md/sponsors/docs/package.json/.gitignore/LICENSE）
for (const p of ['diwen', 'diwen-mcp', 'diwen-dsh']) copyDir(path.join(ROOT, 'packages', p), path.join(STAGE, 'packages', p));
console.log('[4/7] 同步公开本地 + commit');
for (const e of fs.readdirSync(STAGE)) fs.rmSync(path.join(PUBLOCAL, e), { recursive: true, force: true });
copyDir(STAGE, PUBLOCAL);   // 保留 PUBLOCAL/.git
const gitId = '-c user.name=Pondsi -c user.email=pondsi@users.noreply.github.com';
sh(`git ${gitId} add -A`, { cwd: PUBLOCAL });
try { sh(`git ${gitId} commit -q -m "${msg}"`, { cwd: PUBLOCAL }); console.log('  公开本地已提交'); } catch { console.log('  公开本地无变更'); }
console.log('[5/7] 发布公开 GitHub');
console.log(sh('node tmp/publish-public.mjs').trim().split('\n').slice(-5).join('\n'));
console.log('[6/7] 提交私有本地');
sh(`git ${gitId} add src docs scripts packages public types tests data LICENSE package.json package-lock.json .gitignore AGENTS.md README.md`);
try { sh(`git ${gitId} commit -q -m "${msg}"`); console.log('  私有本地已提交'); } catch { console.log('  私有本地无变更'); }
console.log('[7/7] 发布私有 GitHub');
console.log(sh('node tmp/publish-github.mjs').trim().split('\n').slice(-5).join('\n'));
console.log('SYNC DONE: 公开GitHub + 私有GitHub + 公开本地(' + PUBLOCAL + ') + 私有本地(' + ROOT + ')');