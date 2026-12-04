// gen-dsh-docs.mjs —— 从 dsh 插件的 README / 使用文档生成静态文档站
//
//   node scripts/gen-dsh-docs.mjs [--out docs/dsh]
//
// 为什么单独有一套：dsh-diwen 是 **dsh 插件专用仓**（不是 Diwen 主仓的镜像），
// 它的 Pages 应该讲插件怎么装、强制层怎么开关，而不是把主仓的字义 API 文档再放一遍。
// pages.yml 按仓库名挑要发布哪个目录：Pondsi/Diwen → docs/api，其余 → docs/dsh。
//
// 内容从 markdown 生成而不是手写 HTML：手写的第二份迟早与 README 漂移，
// 而 README 才是插件用户真正会读的那一份。转换器只支持 README 用到的那几类结构
// （标题 / 表格 / 代码块 / 引用 / 列表 / 粗体 / 行内代码 / 链接），不做通用 markdown。
//
// 生成物是单文件、无 CDN、无外链字体，与 docs/api 同一套样式（scripts/docs-style.mjs）。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_CSS } from './docs-style.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, (() => {
  const i = argvIndexOf('--out');
  return i >= 0 ? process.argv[i + 1] : path.join('docs', 'dsh');
})());

function argvIndexOf(flag) {
  return process.argv.indexOf(flag);
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// 行内格式：`code`、**bold**、*italic*、[text](url)。顺序：先转义，再补标记，
// 粗体在斜体之前（否则 **a** 会被斜体规则吃掉一层星号）。
function inline(s) {
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, (_, b) => `<strong>${b}</strong>`);
  out = out.replace(/\*([^*]+)\*/g, (_, b) => `<em>${b}</em>`);
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) => {
    // 站内相对链接改写到本站页面：docs/DSH-FORCE-USAGE.md → force-usage.html
    let href = u;
    if (/DSH-FORCE-USAGE\.md$/.test(u)) href = 'force-usage.html';
    return `<a href="${esc(href)}">${t}</a>`;
  });
  return out;
}

// markdown → HTML（覆盖两份源文档用到的结构；新增结构时 tests/dsh-docs.mjs
// 的「逐行片段必须出现在 HTML 里」会抓到丢内容，但抓不到格式降级——所以加结构要顺手补这里）
function mdToHtml(md) {
  const lines = md.split('\n');
  const out = [];
  let inCode = false;
  let codeBuf = [];
  let listType = null;   // null | 'ul' | 'ol'
  let inTable = false;
  let tableBuf = [];

  const closeList = () => { if (listType) { out.push(`</${listType}>`); listType = null; } };
  const closeTable = () => {
    if (!inTable) return;
    out.push('<div class="tw"><table>');
    tableBuf.forEach((row, i) => {
      const cells = row.split('|').map(c => c.trim()).filter((c, k, a) => !(k === 0 && c === '') && !(k === a.length - 1 && c === ''));
      const tag = i === 0 ? 'th' : 'td';
      // 第二行是 |---| 分隔线，跳过
      if (i === 1 && cells.every(c => /^:?-{2,}:?$/.test(c))) return;
      out.push('<tr>' + cells.map(c => `<${tag}>${inline(c)}</${tag}>`).join('') + '</tr>');
    });
    out.push('</table></div>');
    inTable = false;
    tableBuf = [];
  };
  // 列表项：无序 / 有序 / 缩进的嵌套项都当列表项处理（不做多级缩进渲染——
  // 那是格式降级不是丢内容，真需要时再补）
  const openList = (want) => {
    if (listType === want) return;
    closeList();
    out.push(`<${want}>`);
    listType = want;
  };

  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    if (inCode) {
      if (/^```/.test(line)) {
        out.push(`<pre class="code">${esc(codeBuf.join('\n'))}</pre>`);
        inCode = false; codeBuf = [];
      } else codeBuf.push(line);
      continue;
    }
    if (/^```/.test(line)) { closeList(); closeTable(); inCode = true; continue; }
    if (/^\|/.test(line)) { closeList(); inTable = true; tableBuf.push(line); continue; }
    closeTable();

    if (/^### /.test(line)) { closeList(); out.push(`<h4>${inline(line.slice(4))}</h4>`); continue; }
    if (/^## /.test(line)) { closeList(); out.push(`<h2>${inline(line.slice(3))}</h2>`); continue; }
    if (/^# /.test(line)) { closeList(); out.push(`<h3>${inline(line.slice(2))}</h3>`); continue; }
    if (/^-{3,}\s*$/.test(line)) { closeList(); out.push('<hr>'); continue; }
    if (/^>/.test(line)) { closeList(); out.push(`<blockquote><p>${inline(line.replace(/^>\s?/, ''))}</p></blockquote>`); continue; }

    const ol = line.match(/^\s*(\d+)\.\s+(.*)$/);
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    if (ol) { openList('ol'); out.push(`<li>${inline(ol[2])}</li>`); continue; }
    if (ul) { openList('ul'); out.push(`<li>${inline(ul[1])}</li>`); continue; }

    closeList();
    if (line.trim() === '') continue;
    out.push(`<p>${inline(line)}</p>`);
  }
  if (inCode) out.push(`<pre class="code">${esc(codeBuf.join('\n'))}</pre>`);
  closeList();
  closeTable();
  return out.join('\n');
}

// 版本从 package.json 读（单一来源）——文档站上写死版本会过期，但生成物不会。
const PKG_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'diwen-dsh', 'package.json'), 'utf8')).version;

function page({ title, subtitle, bodyHtml, footerNote }) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${DOCS_CSS}</style>
</head>
<body>
<div class="wrap">
<header class="masthead">
  <h1>${esc(title)}</h1>
  <p class="sub">${subtitle}</p>
  <div class="badges">
    <span class="badge">diwen-dsh v${esc(PKG_VERSION)}</span>
    <span class="badge">DeepSeek Harness Cordis 插件</span>
    <span class="badge warn">semanticApproval = false</span>
  </div>
</header>
${bodyHtml}
<footer>
  ${footerNote}
</footer>
</div>
</body>
</html>
`;
}

// ── 主页：插件 README ──
const readme = fs.readFileSync(path.join(ROOT, 'packages', 'diwen-dsh', 'README.md'), 'utf8');
const main = page({
  title: 'diwen-dsh — 迪文 DeepSeek Harness 插件',
  subtitle: '开源壳 + 确定性强制层 · 依赖已发布的 <code>diwen</code> 核心包 · 版本以 <code>package.json</code> 与 npm 为准',
  bodyHtml: mdToHtml(readme.replace(/^# diwen-dsh\n/, '')),
  footerNote: '本页由 <code>scripts/gen-dsh-docs.mjs</code> 从 <code>packages/diwen-dsh/README.md</code> 生成，请勿手改。<br>重新生成：<code>node scripts/gen-dsh-docs.mjs</code> · 强制层细节见 <a href="force-usage.html">DSH 强制层使用说明</a>',
});

// ── 第二页：强制层使用说明 ──
const force = fs.readFileSync(path.join(ROOT, 'docs', 'DSH-FORCE-USAGE.md'), 'utf8');
const forcePage = page({
  title: 'diwen-dsh 强制层使用说明',
  subtitle: '确定性强制层的每个 seam、开关与真机验证记录 · 来源 <code>docs/DSH-FORCE-USAGE.md</code>',
  bodyHtml: mdToHtml(force.replace(/^# .*\n/, '')),
  footerNote: '本页由 <code>scripts/gen-dsh-docs.mjs</code> 从 <code>docs/DSH-FORCE-USAGE.md</code> 生成，请勿手改。<br>返回 <a href="index.html">插件主页</a>',
});

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), main, 'utf8');
fs.writeFileSync(path.join(OUT, 'force-usage.html'), forcePage, 'utf8');
console.log(`已生成 ${path.relative(ROOT, OUT)}/index.html（${(Buffer.byteLength(main) / 1024).toFixed(1)} KB）`
  + ` 与 force-usage.html（${(Buffer.byteLength(forcePage) / 1024).toFixed(1)} KB）`);
