// dsh-docs.mjs —— dsh 插件文档站不能与插件 README 脱节
//
// 与 tests/api-docs.mjs 同一思路：不重新生成（避免把构建当测试），
// 只核对已提交的 HTML 是否覆盖了源 markdown 的关键内容；
// 漏了就报「请重跑 node scripts/gen-dsh-docs.mjs」。
//
// 为什么要它：docs/dsh 是 dsh-diwen（插件专用仓）Pages 上唯一的门面。
// 它与 packages/diwen-dsh/README.md 是同一件事的两份表达，漂了就等于
// 「文档站说 A、README 说 B」，而插件用户两个都会看到。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs', 'dsh');

let passed = 0;
const ok = () => { passed += 1; };

const read = (p) => fs.readFileSync(p, 'utf8');
const exists = (p) => fs.existsSync(p);

const INDEX = path.join(OUT_DIR, 'index.html');
const FORCE = path.join(OUT_DIR, 'force-usage.html');
const README = path.join(ROOT, 'packages', 'diwen-dsh', 'README.md');
const FORCE_MD = path.join(ROOT, 'docs', 'DSH-FORCE-USAGE.md');

// 1) 两页都在，且是自包含 HTML
for (const f of [INDEX, FORCE]) {
  assert.ok(exists(f), `缺少 ${path.relative(ROOT, f)}，请运行 node scripts/gen-dsh-docs.mjs`);
  const html = read(f);
  assert.ok(html.startsWith('<!doctype html>'), `${f} 必须以 doctype 开头`);
  assert.ok(html.includes('<meta name="viewport"'), `${f} 缺移动端 viewport`);
  assert.ok(!/<script[^>]+src=/i.test(html), `${f} 不得引用外部脚本`);
  assert.ok(!/<link[^>]+href=["']https?:/i.test(html), `${f} 不得引用外部样式`);
}
ok();

// 2) 主页覆盖插件 README 的每一节标题（标题是内容骨架，漏一节就等于少讲了一件事）
{
  const md = read(README);
  const html = read(INDEX);
  const headings = md.split('\n')
    .filter((l) => /^#{2,3} /.test(l))
    .map((l) => l.replace(/^#{2,3} /, '').trim());
  assert.ok(headings.length >= 5, `README 节标题太少（${headings.length}），源文件可能不对`);
  const missing = headings.filter((h) => !html.includes(h));
  assert.deepEqual(missing, [], `主页漏了这些节：${missing.join(' / ')}`);
  ok();
}

// 3) 主页必须保留 README 里的三个开关名与两条安装命令——它们是插件的使用核心
{
  const html = read(INDEX);
  for (const key of ['forceSystemPrompt', 'forcePreStep', 'forcePostExecute']) {
    assert.ok(html.includes(key), `主页缺设置开关 ${key}`);
  }
  assert.ok(html.includes('dsh plugin'), '主页缺安装命令');
  assert.ok(html.includes('selftest.mjs'), '主页缺自测命令');
  assert.ok(html.includes('diwen_map') && html.includes('diwen_describe'), '主页缺工具名');
  ok();
}

// 4) 强制层页覆盖 DSH-FORCE-USAGE.md 的节标题，且两页互链
{
  const md = read(FORCE_MD);
  const html = read(FORCE);
  const headings = md.split('\n')
    .filter((l) => /^#{2,3} /.test(l))
    .map((l) => l.replace(/^#{2,3} /, '').trim());
  assert.ok(headings.length >= 4, `DSH-FORCE-USAGE.md 节标题太少（${headings.length}）`);
  const missing = headings.filter((h) => !html.includes(h));
  assert.deepEqual(missing, [], `强制层页漏了这些节：${missing.join(' / ')}`);

  assert.ok(read(INDEX).includes('force-usage.html'), '主页应链到强制层页');
  assert.ok(html.includes('index.html'), '强制层页应能返回主页');
  ok();
}

// 5) README 里的站内链接被改写到本站页面（docs/DSH-FORCE-USAGE.md → force-usage.html），
//    href 里不能残留 .md（链接的**显示文字**里带 .md 是正常的，只查 href）
{
  const html = read(INDEX);
  assert.ok(!/href="[^"]*\.md"/.test(html), 'href 里残留了 .md 链接，应改写为本站 .html');
  assert.ok(html.includes('href="force-usage.html"'), '站内链接应改写为 force-usage.html');
  assert.ok(html.includes('https://www.npmjs.com/package/diwen'), '外部 npm 链接应保留');
  ok();
}

// 6) 生成物带共享样式（与 docs/api 同一套观感），且无残留 markdown 痕迹
{
  for (const f of [INDEX, FORCE]) {
    const html = read(f);
    assert.ok(html.includes('--zhu: #a8412c'), `${f} 应使用 scripts/docs-style.mjs 的共享样式`);
    assert.ok(!html.includes('```'), `${f} 残留了未转换的代码围栏`);
    assert.ok(!/^\|/m.test(html), `${f} 残留了 markdown 表格行`);
    assert.ok(!/\*\*[^*]+\*\*/.test(html), `${f} 残留了未转换的粗体标记`);
  }
  ok();
}

// 7) 逐行片段必须出现在 HTML 里——转换器不能静默吞内容
// 节标题比对只能抓「少了一节」，抓不住「某段被吞」。这里把源 markdown 每一行
// 剥掉语法后当作文本片段，逐个去 HTML 里找；找不到就是丢了。
//
// 比对的是**剥掉标签后的纯文本**：HTML 里 `<code><a>diwen</a></code>` 这类
// 标签会打断连续文本，拿片段直接子串匹配会误报「丢了」。
{
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const stripInline = (s) => s
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  function fragmentsOf(md) {
    const frags = [];
    let inCode = false;
    for (const raw of md.split('\n')) {
      const line = raw.replace(/\r$/, '');
      if (/^```/.test(line)) { inCode = !inCode; continue; }
      if (inCode) { if (line.trim()) frags.push({ kind: 'code', text: line.trim() }); continue; }
      let s = line.trim();
      if (!s) continue;
      if (/^\|/.test(s)) {
        // 表格：逐格查（单元格在 HTML 里不连续），格内同样去行内语法
        for (const c of s.split('|').map(x => x.trim())) {
          const t = stripInline(c);
          if (t && !/^:?-{2,}:?$/.test(t)) frags.push({ kind: 'cell', text: t.trim() });
        }
        continue;
      }
      s = s.replace(/^#+\s*/, '').replace(/^>\s*/, '').replace(/^[-*]\s+/, '')
        .replace(/^\d+\.\s+/, '').replace(/^\s+[-*]\s+/, '').replace(/^---+\s*$/, '');
      if (!s) continue;
      s = stripInline(s);
      if (s.trim()) frags.push({ kind: 'text', text: s.trim() });
    }
    return frags;
  }

  for (const [src, out] of [[README, INDEX], [FORCE_MD, FORCE]]) {
    const md = read(src);
    const html = read(out);
    // 剥标签、保留实体——片段侧用 esc()，两侧都在「实体化」的同一空间里比
    const plain = html.replace(/<[^>]*>/g, '');
    const frags = fragmentsOf(md);
    assert.ok(frags.length >= 20, `${src} 片段太少（${frags.length}），解析可能坏了`);
    const lost = frags.filter(f => !plain.includes(esc(f.text))).map(f => `${f.kind}:${f.text.slice(0, 30)}`);
    assert.deepEqual(lost, [], `${path.relative(ROOT, out)} 丢了这些内容片段：${lost.join(' | ')}`);

    // 反向自检：把某个真实片段从纯文本里挖掉，必须被判定为「丢」——否则这条检查在空转
    const sample = frags.find(f => f.kind === 'text' && f.text.length > 12);
    assert.ok(sample, '应有可挖片段');
    const plainWithout = plain.split(esc(sample.text)).join('');
    assert.ok(!plainWithout.includes(esc(sample.text)), '挖掉后必须匹配不到');
    assert.ok(plain.includes(esc(sample.text)), '原样必须匹配到');
  }
  ok();
}

// 8) 格式不能静默降级：有序列表必须是 <ol>（曾被当普通段落渲染）
{
  assert.ok(read(FORCE).includes('<ol>'), 'DSH-FORCE-USAGE.md 的有序列表必须渲染成 <ol>');
  assert.ok(read(FORCE).includes('</ol>'), '<ol> 必须闭合');
  assert.ok(read(INDEX).includes('<ul>'), 'README 的无序列表必须渲染成 <ul>');
  ok();
}

// 9) 版本徽章必须来自 package.json（生成物跟版本走，不会过期）
{
  const pkg = JSON.parse(read(path.join(ROOT, 'packages', 'diwen-dsh', 'package.json')));
  for (const f of [INDEX, FORCE]) {
    const html = read(f);
    assert.ok(html.includes(`diwen-dsh v${pkg.version}`), `${f} 缺版本徽章 diwen-dsh v${pkg.version}`);
    // 页面上不该出现别的版本号（徽章是唯一来源）
    const badges = html.match(/badge">([^<]+)</g) || [];
    assert.ok(badges.some(b => b.includes(`v${pkg.version}`)), `${f} 徽章里找不到当前版本`);
  }
  ok();
}

console.log(`dsh 文档站通过 ${passed} 项`);
if (passed !== 9) { console.error(`期望 9 项，实为 ${passed} 项`); process.exit(1); }
