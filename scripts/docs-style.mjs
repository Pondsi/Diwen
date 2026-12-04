// docs-style.mjs —— 两个文档站（docs/api、docs/dsh）共用的样式
//
// 抽出来只有一个理由：两处各写一份 CSS，迟早会长得不一样——
// 而「同一个项目两个页面两个观感」正是我们一直在防的那类漂移。
// 生成物是单文件、无 CDN、无外链字体，Pages 上直接打开就能用。

export const DOCS_CSS = `
  :root {
    --paper: #fbfaf7;
    --ink: #23201c;
    --muted: #7d766c;
    --rule: #e3ddd2;
    --zhu: #a8412c;
    --zhu-soft: #f3e7e2;
    --code-bg: #f4f1ea;
  }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font: 15px/1.75 -apple-system, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif;
  }
  .wrap { max-width: 880px; margin: 0 auto; padding: 56px 24px 96px; }
  header.masthead { border-bottom: 2px solid var(--ink); padding-bottom: 20px; margin-bottom: 36px; }
  h1 {
    font-family: "Songti SC", "SimSun", "Source Han Serif SC", serif;
    font-size: 30px; line-height: 1.3; margin: 0 0 10px; font-weight: 600; letter-spacing: .01em;
  }
  .sub { color: var(--muted); font-size: 14px; margin: 0; }
  .badges { margin-top: 16px; display: flex; flex-wrap: wrap; gap: 8px; }
  .badge {
    font-size: 12px; padding: 2px 10px; border: 1px solid var(--rule); border-radius: 999px;
    color: var(--muted); background: #fff;
  }
  .badge.warn { color: var(--zhu); border-color: var(--zhu); background: var(--zhu-soft); }
  h2 {
    font-family: "Songti SC", "SimSun", "Source Han Serif SC", serif;
    font-size: 20px; margin: 52px 0 12px; padding-bottom: 6px; border-bottom: 1px solid var(--rule);
    font-weight: 600;
  }
  h3 { font-size: 16px; margin: 34px 0 8px; font-weight: 600; }
  h4 { font-size: 13px; margin: 22px 0 6px; color: var(--muted); font-weight: 600; letter-spacing: .04em; }
  p { margin: 10px 0; }
  code {
    font-family: "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace;
    font-size: .88em; background: var(--code-bg); padding: 1px 5px; border-radius: 4px;
  }
  pre.code {
    font-family: "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace;
    font-size: 12.5px; line-height: 1.6; background: var(--code-bg);
    border: 1px solid var(--rule); border-radius: 6px; padding: 14px 16px;
    overflow-x: auto; margin: 8px 0 4px;
  }
  table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 13.5px; }
  .tw { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--rule); vertical-align: top; }
  th { font-weight: 600; color: var(--muted); font-size: 12px; letter-spacing: .04em; }
  td.muted, .muted { color: var(--muted); }
  blockquote {
    border-left: 3px solid var(--zhu); background: var(--zhu-soft);
    padding: 12px 18px; margin: 18px 0; border-radius: 0 6px 6px 0;
  }
  blockquote p { margin: 6px 0; font-size: 14px; }
  ul, ol { padding-left: 22px; margin: 10px 0; }
  li { margin: 5px 0; }
  a { color: var(--zhu); text-decoration: none; border-bottom: 1px solid rgba(168,65,44,.3); }
  a:hover { border-bottom-color: var(--zhu); }
  footer { margin-top: 64px; padding-top: 18px; border-top: 1px solid var(--rule); font-size: 12.5px; color: var(--muted); }
  @media (max-width: 640px) {
    .wrap { padding: 32px 16px 64px; }
    h1 { font-size: 24px; }
  }
  @media print { body { background: #fff; } }
`;
