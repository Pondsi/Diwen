// open-core npm 包构建：开源 loader 壳 + 闭源核心(esbuild minify CJS) + 加密数据(AES-256-GCM)。
// 运行：node scripts/build-npm.mjs  → 产出 packages/diwen/（可 npm publish）。
// 诚实说明：客户端加密/混淆只提高提取成本，非不可破；真保密需服务端化（见 docs/IMPROVEMENT-ROADMAP.md §6）。
import esbuild from 'esbuild';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'packages', 'diwen');
const DIST = path.join(OUT, 'dist');
fs.mkdirSync(DIST, { recursive: true });

// 1) 闭源核心：bundle+minify src/index.js → dist/core.cjs（jieba 外部依赖）。
await esbuild.build({
  entryPoints: [path.join(ROOT, 'src', 'index.js')],
  bundle: true, minify: true, format: 'esm', platform: 'node', target: 'node18',
  external: ['@node-rs/jieba'],
  outfile: path.join(DIST, 'core.mjs'),
  logLevel: 'warning',
});
// schema 为结构规范（非核心IP），随 bundle 同目录放置（core 以 __dirname 相对读取）。
fs.copyFileSync(path.join(ROOT, 'src', 'schema', 'diwen.schema.json'), path.join(DIST, 'diwen.schema.json'));

// 1b) 字义服务：打包 server-entry.mjs -> dist/serve.mjs（含 grounding + server）
await esbuild.build({
  entryPoints: [path.join(ROOT, 'src', 'server-entry.mjs')],
  bundle: true, minify: true, format: 'esm', platform: 'node', target: 'node18',
  external: ['@node-rs/jieba'],
  outfile: path.join(DIST, 'serve.mjs'),
  logLevel: 'warning',
});

// 2) 加密数据：data/ 下全部 .json → dist/data.enc（relpath→{iv,tag,ct}）。
const key = crypto.randomBytes(32);
const DATA = path.join(ROOT, 'data');
const enc = {};
// 发行版排除：待验 bulk（semanticApproval=false dev-only，核心只用 gold+verified）+ 派生 gold-draft（防 data.enc 超 GitHub blob 50MB 限）。
const EXCLUDE = new Set(['zh-sense-candidates-bulk.json', 'zh-sense-gold-draft.json']);
const walk = (d, rel = '') => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (/(^|\/)_[^/]*backup/.test(r) || /\.bak/.test(e.name)) continue; // 排除备份目录/文件（与私有发布白名单一致；备份不入公开加密包）
    if (EXCLUDE.has(e.name)) continue; // 排除待验 bulk + 派生 draft
    if (e.isDirectory()) walk(path.join(d, e.name), r);
    else if (e.name.endsWith('.json')) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      // 先 minify+gzip 再加密（顺序关键：密文不可压缩，旧实现"加密后 gzip"等于没压，roots 涨到 21.8 万后 data.enc 达 74MB 超 GitHub blob 上限）。
      const pt = zlib.gzipSync(Buffer.from(JSON.stringify(JSON.parse(fs.readFileSync(path.join(d, e.name), 'utf8')))), { level: 9 });
      const ct = Buffer.concat([c.update(pt), c.final()]);
      enc[r] = { pack: 'gzip', iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') };
    }
  }
};
walk(DATA);
fs.writeFileSync(path.join(DIST, 'data.enc'), zlib.gzipSync(Buffer.from(JSON.stringify(enc)))); // gzip 压缩（JSON+base64 高压缩）防 GitHub blob 50MB base64 限制；env.cjs 解压

// 3) 开源 loader 壳：解密数据→临时目录→设 DIWEN_DATA_DIR→require 闭源核心。key 以掩码数组内嵌（混淆级）。
const mask = crypto.randomBytes(32);
const masked = Buffer.from(key.map((b, i) => b ^ mask[i]));
const env = `// 迪文 open-core 环境壳（开源）：解密 data.enc→临时目录→设 DIWEN_DATA_DIR。核心(core.mjs)与数据闭源。
// 许可：允许商用、可再分发、必须署名作者 Pondsi（见 LICENSE）。
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const MASK = Buffer.from('${mask.toString('base64')}', 'base64');
const MASKED = Buffer.from('${masked.toString('base64')}', 'base64');
const key = Buffer.from(MASKED.map((b, i) => b ^ MASK[i]));
const enc = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'dist', 'data.enc'))).toString('utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diwen-data-'));
for (const [rel, o] of Object.entries(enc)) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(o.iv, 'base64'));
  d.setAuthTag(Buffer.from(o.tag, 'base64'));
  const ct = Buffer.concat([d.update(Buffer.from(o.ct, 'base64')), d.final()]);
  const pt = o.pack === 'gzip' ? zlib.gunzipSync(ct) : ct; // v2 容器：先 gzip 后加密（密文不可压，故压缩必须在加密前）
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, pt);
}
process.env.DIWEN_DATA_DIR = dir;
`;
fs.writeFileSync(path.join(OUT, 'env.cjs'), env);
// index.mjs：先 import env.cjs（ESM 按序求值，先设环境变量）再 re-export 闭源核心。
fs.writeFileSync(path.join(OUT, 'index.mjs'), `import './env.cjs';\nexport * from './dist/core.mjs';\n`);
fs.writeFileSync(path.join(OUT, 'serve.mjs'), `import './env.cjs';\nawait import('./dist/serve.mjs');\n`);

// 4) 包元数据：package.json / README / LICENSE / types。
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify({
  name: 'diwen', version: pkg.version, description: '迪文（Diwen）概念坐标系统 open-core 包：开源加载壳 + 闭源核心 + 加密概念数据。允许商用、可再分发、须署名 Pondsi。',
  type: 'module', main: 'index.mjs', types: 'index.d.ts',
  files: ['index.mjs', 'serve.mjs', 'env.cjs', 'dist', 'index.d.ts', 'README.md', 'LICENSE'],
  bin: { 'diwen-serve': 'serve.mjs' },
  dependencies: { '@node-rs/jieba': pkg.dependencies['@node-rs/jieba'] },
  license: 'SEE LICENSE IN LICENSE',
  author: 'Pondsi',
}, null, 2));
fs.copyFileSync(path.join(ROOT, 'types', 'index.d.ts'), path.join(OUT, 'index.d.ts'));
fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(OUT, 'LICENSE'));
// 包页 README 每次构建都从仓库 README 生成（单一真相）：相对链接转 GitHub 绝对地址，npm 页不出现 404 链接。
// 旧实现只在缺失时写占位符，导致 npm 包页长期停在 1.6KB 的过时样例（2026-11-23 复核发现）。
{
  // 文档链接指向主仓 Pondsi/Diwen（dsh-diwen 是 dsh 插件专用仓，不是核心包的文档源）
  const GH = 'https://github.com/Pondsi/Diwen/blob/main/';
  let rdm = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  rdm = rdm.replace(/\]\((docs\/[^)]+)\)/g, '](' + GH + '$1)')
    .replace(/\]\((LICENSE|说明\.md|SPONSORS\.md)\)/g, '](' + GH + '$1)');
  rdm = '> npm 包页。完整说明与当前状态以仓库 README 为准：https://github.com/Pondsi/Diwen\n\n' + rdm;
  fs.writeFileSync(path.join(OUT, 'README.md'), rdm);
}
console.log('npm package built:', OUT, 'data files encrypted:', Object.keys(enc).length);