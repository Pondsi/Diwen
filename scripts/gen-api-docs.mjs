// gen-api-docs.mjs —— 从 src/api-spec.mjs 生成静态 API 文档站
//
//   node scripts/gen-api-docs.mjs [--out docs/api/index.html]
//
// 单文件、零外部依赖（无 CDN、无字体外链、无 JS），可直接丢到 GitHub Pages。
// 端点契约唯一来源是 src/api-spec.mjs——改接口只改那一处再重跑本脚本，
// 不要手改生成的 HTML。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVICE, ENDPOINTS, SCHEMA_VERSION, SCHEMA_POLICY } from '../src/api-spec.mjs';
import { RESPONSE_SCHEMA } from '../src/response-schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const argv = process.argv.slice(2);
const argOf = (flag, dflt) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : dflt;
};
const OUT = path.resolve(ROOT, argOf('--out', path.join('docs', 'api', 'index.html')));

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const jsonBlock = (obj) => esc(JSON.stringify(obj, null, 2).replace(/"（[^"]*）"/g, '"…"'));

// ── 义类表与数据台账（从真实数据文件读，避免文档写死过期）────────
const classDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'radical-semantic-class.json'), 'utf8'));
const classes = Object.entries(classDoc.classes).map(([name, radicals]) => ({
  name, radicals, count: radicals.length,
}));

const statsOf = (file) => {
  const p = path.join(ROOT, 'data', file);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8')).stats || null;
};
const mainStats = statsOf('l0-zh-meanings.json');
const extStats = statsOf('l0-zh-meanings-ext.json');

const benchPath = path.join(ROOT, 'docs', 'bench-serve.json');
const bench = fs.existsSync(benchPath) ? JSON.parse(fs.readFileSync(benchPath, 'utf8')) : null;
const prettyPath = path.join(ROOT, 'docs', 'bench-pretty.json');
const prettyBench = fs.existsSync(prettyPath) ? JSON.parse(fs.readFileSync(prettyPath, 'utf8')) : null;

// pretty 默认值不是拍出来的，是测出来的：这段文字从 docs/bench-pretty.json 读，
// 免得文档里写死一个数字、下次重测后两边对不上。
function prettyVerdict() {
  const cold = prettyBench?.results?.find(r => r.label === 'cold-MISS');
  if (!cold) return '';
  const p = cold.signTest.p === 0 ? '<0.001' : cold.signTest.p;
  return `500 条的 <code>/find</code> 响应缩进版 ${Math.round(cold.prettyBytes / 1024)}KB、`
    + `紧凑版 ${Math.round(cold.compactBytes / 1024)}KB（−${cold.bytesSavedPct}%）；`
    + `配对取样 ${cold.pairs} 对里紧凑版 ${cold.compactWins} 胜 ${cold.compactLosses} 负`
    + `（符号检验 p&lt;${p}）、中位差 ${cold.medianDiffMs}ms。`;
}

// 响应示例优先用「本机实跑抓回来」的真响应，而不是 api-spec 里手写的占位样例。
// 手写样例迟早和实现漂移，实跑抓取不会。--offline 可退回 spec 里的样例。
const OFFLINE = argv.includes('--offline');
const live = new Map();
if (!OFFLINE) {
  const { startServer } = await import('../src/server.mjs');
  const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
  try {
    for (const e of ENDPOINTS) {
      if (e.responseType === 'text/plain') continue;
      const r = await fetch(url.replace(/\/$/, '') + e.example);
      const body = await r.json();
      live.set(e.path, { status: r.status, body });
    }
  } finally {
    await new Promise((res) => server.close(res));
  }
}

// 抓回来的响应截断长数组，示例只留两三条。
// /schema 的字段表有 147 条、端点数 6 条，整份贴进文档会把页面撑到两倍大，
// 也让读者看不到重点——示例只要看得出形状即可，完整字段表让调用方去请求 /schema。
const TRUNCATE_FIELDS = [
  ['chars', 2], ['fields', 3], ['endpoints', 2], ['groups', 3], ['groups[].sample', 3],
];
function truncate(obj) {
  const out = JSON.parse(JSON.stringify(obj));
  for (const [key, n] of TRUNCATE_FIELDS) {
    if (Array.isArray(out[key]) && out[key].length > n) {
      const total = out[key].length;
      out[key] = out[key].slice(0, n);
      out[key].push(`…（共 ${total} 条，完整内容见响应本身）`);
    }
  }
  if (Array.isArray(out.endpoints)) {
    for (const e of out.endpoints) {
      if (Array.isArray(e.params) && e.params.length > 3) e.params = e.params.slice(0, 3);
    }
  }
  return out;
}

const pct = (x) => `${(x * 100).toFixed(2)}%`;

// ── 片段 ──────────────────────────────────────────────────────
function paramsTable(params) {
  if (!params.length) return '<p class="muted">无参数。</p>';
  const rows = params.map((p) => {
    const type = p.type === 'enum' ? `枚举：${p.enum.map(esc).join(' / ')}` : esc(p.type);
    return `<tr>
      <td><code>${esc(p.name)}</code></td>
      <td class="muted">${esc(p.in)}</td>
      <td class="muted">${type}</td>
      <td>${esc(p.description || '')}</td>
    </tr>`;
  }).join('\n');
  return `<div class="tw"><table class="params">
    <thead><tr><th>参数</th><th>位置</th><th>类型</th><th>说明</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function endpointSection(e, idx) {
  const anchor = `ep-${idx + 1}`;
  const notes = (e.notes || []).length
    ? `<ul class="notes">${e.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`
    : '';
  const captured = live.get(e.path);
  const sample = captured ? truncate(captured.body) : e.response;
  const sampleNote = captured
    ? '<p class="muted">以下是本机实跑抓回的响应（长数组截到 2 条），不是手写样例。</p>'
    : '<p class="muted">示例来自接口契约的定义，未经实跑核对。</p>';
  const resp = sample
    ? `<h4>响应示例</h4><pre class="code">${jsonBlock(sample)}</pre>${sampleNote}`
    : `<p class="muted">响应类型：<code>${esc(e.responseType)}</code></p>`;
  return `<section class="ep" id="${anchor}">
    <h3><span class="method">${esc(e.method)}</span><code class="path">${esc(e.path)}</code></h3>
    <p class="ep-summary">${esc(e.summary)}</p>
    <p>${esc(e.description)}</p>
    <h4>参数</h4>
    ${paramsTable(e.params)}
    <h4>调用示例</h4>
    <pre class="code">curl -s "http://127.0.0.1:7788${esc(e.example)}"</pre>
    ${resp}
    ${notes}
  </section>`;
}

function classTable() {
  const rows = classes.map((c) => `<tr>
      <td><strong>${esc(c.name)}</strong></td>
      <td class="muted">${c.count}</td>
      <td class="radicals">${esc(c.radicals.join(' '))}</td>
    </tr>`).join('\n');
  return `<div class="tw"><table class="classes">
    <thead><tr><th>义类</th><th>部首数</th><th>部首（字形）</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function benchTable() {
  if (!bench) return '<p class="muted">本次构建未附带压测数据（缺 <code>docs/bench-serve.json</code>）。可运行 <code>node scripts/bench-serve.mjs --out docs/bench-serve.json</code> 后重新生成。</p>';
  const repeat = bench.repeat || 1;
  const rows = bench.scenarios.map((s) => {
    const spread = s.qpsSpread && s.qpsSpread[0] !== s.qpsSpread[1]
      ? `<span class="muted">（${s.qpsSpread[0]}–${s.qpsSpread[1]}）</span>` : '';
    return `<tr>
      <td><code>${esc(s.scenario)}</code></td>
      <td>${s.qps}${spread}</td><td>${s.p50}</td><td>${s.p95}</td><td>${s.p99}</td>
      <td>${s.avgBytes}</td><td>${s.cacheHits}/${s.cacheHits + s.cacheMisses}</td><td>${s.errors}</td>
    </tr>`;
  }).join('\n');
  return `<div class="tw"><table class="bench">
    <thead><tr><th>场景</th><th>QPS（极差）</th><th>P50 (ms)</th><th>P95 (ms)</th><th>P99 (ms)</th><th>平均响应字节</th><th>缓存命中</th><th>错误</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <p class="muted">并发 ${bench.concurrency}，每场景 ${bench.durationMs}ms，${repeat} 轮取中位数，
  冷启动 ${bench.coldStartMs}ms（含读 51MB 释义表），倒排索引建表另计 ${bench.indexBuildMs ?? '—'}ms（首次 <code>/find</code>）。
  <code>char-hot</code> 全部命中缓存，<code>char-cold</code> 几乎全部未命中（最坏情况）。</p>
  <p class="muted">本机实测（${esc(bench.platform)}，Node ${esc(bench.node)}），仅作数量级参考，不是 SLA 承诺。
  <b>别拿不同时刻的 QPS 直接比</b>：这台机器上同一份代码连跑 5 轮，char-hot 的 QPS 能在 11,755 与 19,069 之间跳，
  背景负载比代码差异更能左右绝对值。要比实现就得靠同进程内交替取样的 <code>scripts/bench-find.mjs</code>。</p>`;
}

// ── 页面 ──────────────────────────────────────────────────────
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(SERVICE.title)} · API 参考</title>
<style>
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
  td.radicals { font-family: "Songti SC", "SimSun", serif; letter-spacing: .12em; line-height: 1.9; }
  .callout {
    border-left: 3px solid var(--zhu); background: var(--zhu-soft);
    padding: 14px 18px; margin: 18px 0; border-radius: 0 6px 6px 0;
  }
  .callout h4 { margin-top: 0; color: var(--zhu); }
  .callout p { margin: 6px 0; font-size: 14px; }
  .ep { border: 1px solid var(--rule); border-radius: 8px; padding: 6px 20px 20px; margin: 22px 0; background: #fff; }
  .ep h3 { margin-top: 18px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .method {
    font-size: 11px; letter-spacing: .08em; font-weight: 700; color: #fff;
    background: var(--ink); padding: 2px 8px; border-radius: 4px;
  }
  code.path { font-size: 14px; background: none; padding: 0; font-weight: 600; }
  .ep-summary { color: var(--muted); margin-top: -4px; }
  ul.notes { font-size: 13.5px; color: var(--muted); padding-left: 20px; margin: 8px 0; }
  ul.notes li { margin: 4px 0; }
  .toc { font-size: 13.5px; columns: 2; column-gap: 28px; padding-left: 18px; }
  .toc li { margin: 5px 0; break-inside: avoid; }
  a { color: var(--zhu); text-decoration: none; border-bottom: 1px solid rgba(168,65,44,.3); }
  a:hover { border-bottom-color: var(--zhu); }
  footer { margin-top: 64px; padding-top: 18px; border-top: 1px solid var(--rule); font-size: 12.5px; color: var(--muted); }
  @media (max-width: 640px) {
    .wrap { padding: 32px 16px 64px; }
    h1 { font-size: 24px; }
    .toc { columns: 1; }
  }
  @media print { .ep { break-inside: avoid; } body { background: #fff; } }
</style>
</head>
<body>
<div class="wrap">

<header class="masthead">
  <h1>${esc(SERVICE.title)}</h1>
  <p class="sub">${esc(SERVICE.name)} · 本地 HTTP 接口参考 · 零依赖<br>
  默认 <code>http://127.0.0.1:7788</code>，只绑回环地址，不对外网暴露</p>
  <div class="badges">
    <span class="badge warn">semanticApproval = false</span>
    <span class="badge">schemaVersion ${esc(SCHEMA_VERSION)}</span>
    <span class="badge">${mainStats ? `${mainStats.total.toLocaleString('en-US')} 字主表` : '主表'} + ${extStats ? `${extStats.total.toLocaleString('en-US')} 字扩展档` : '扩展档'}</span>
    <span class="badge">${classes.length} 个义类 / 214 部首</span>
    <span class="badge">进程内 LRU + ETag</span>
  </div>
</header>

<h2>这个服务是什么</h2>
<p>${esc(SERVICE.description)}</p>

<div class="callout">
  <h4>口径先说清楚：这三样都不是「释义」</h4>
  <p>${esc(SERVICE.disclaimer)}</p>
  <p>释义覆盖率是<b>古籍是否有记载</b>这一事实，不是我们对释义正确性的背书；义阙字（<code>gap=true</code>）宁可留空，也不回退成猜测。</p>
</div>

<h2>快速开始</h2>
<pre class="code"># 启动（默认 127.0.0.1:7788）
npx diwen serve --port 7788

# 探活与口径
curl -s "http://127.0.0.1:7788/health"

# 查一个字
curl -s "http://127.0.0.1:7788/char/%E6%B0%B4"

# 按义类 + 义阙 + 扩展档检索，导出 CSV（附件下载）
curl -s -OJ "http://127.0.0.1:7788/find?class=%E8%87%AA%E7%84%B6%C2%B7%E6%B0%B4%E7%81%AB&gap=1&scope=ext&format=csv"</pre>

<h2>端点一览</h2>
<ol class="toc">
${ENDPOINTS.map((e, i) => `<li><a href="#ep-${i + 1}"><code>${esc(e.method)} ${esc(e.path)}</code></a> — ${esc(e.summary)}</li>`).join('\n')}
</ol>

<h2>端点详情</h2>
${ENDPOINTS.map(endpointSection).join('\n')}

<h2>义类（${classes.length} 类，覆盖 214 部首）</h2>
<p>义类由「康熙部首 → 义类」静态映射得到，来源是 <code>data/radical-semantic-class.json</code>（CC0-1.0），
214 个部首全部有归属。义类一致率 ${mainStats && mainStats.semanticClass ? pct(mainStats.semanticClass.agreementRate ?? 0.783) : '78.30%'}
（95% 区间 [75.89%, 80.70%]，n=1129），因此只能用来<b>缩小检索范围</b>，不能当结论。</p>
${classTable()}

<h2>缓存与条件请求</h2>
<p><code>/char/…</code> 与 <code>/find?…</code> 的完整响应串走进程内 LRU（默认 4,096 条目 / 32MiB，条目与字节双上限）。响应头：</p>
<div class="tw"><table class="params">
  <thead><tr><th>响应头</th><th>含义</th></tr></thead>
  <tbody>
    <tr><td><code>x-cache</code></td><td><code>HIT</code> 表示复用缓存未回源；<code>MISS</code> 表示本次真算了一遍</td></tr>
    <tr><td><code>etag</code></td><td>响应体的 sha1 摘要（强 ETag）。带上 <code>If-None-Match</code> 可拿 <code>304</code></td></tr>
    <tr><td><code>cache-control</code></td><td>成功响应 <code>no-cache</code>（可存但每次回源校验）；错误响应 <code>no-store</code></td></tr>
  </tbody>
</table></div>
<p>缓存键是<b>规范化之后</b>的查询：<code>limit=9999</code> 被夹紧成 500 后与 <code>limit=500</code> 共享同一条缓存，
<code>pretty=1</code>（缩进）与默认紧凑版是两条不同缓存。实时命中率在 <code>/health</code> 的 <code>cache</code> 字段里。</p>
<p><b>默认紧凑</b>：${prettyVerdict()}
需要人读就传 <code>pretty=1</code>。测量脚本是 <code>scripts/bench-pretty.mjs</code>，原始数据在
<code>docs/bench-pretty.json</code>——它逐对比较同一查询的两种格式，把「这一刻机器多忙」这个共同项抵消掉；
拿两次独立运行的平均值去比，会被噪声翻成相反结论（round249 就是这么两头都没结论的）。</p>

<h2>响应契约版本</h2>
<p>当前 <code>schemaVersion = ${esc(SCHEMA_VERSION)}</code>。每个 JSON 响应体的第一个字段就是它，
所有响应（含 400/404）的响应头也带 <code>x-schema-version</code>——CSV/TSV 这类非 JSON 体里没地方写版本号，
只能靠响应头。</p>
<p>${esc(SCHEMA_POLICY)}</p>
<p class="muted">字段形状被 <code>tests/api-snapshot.mjs</code> 冻结在 <code>tests/snapshots/api/</code> 里：
改了字段名、嵌套结构或叶子类型却不更新快照，回归就会失败。快照只记形状不记取值——释义原文和覆盖率每天都在动，
把它们写进快照只会得到一堆无意义的 diff。</p>
<p>要机器可读的版本就请求 <code>/schema</code>：它返回全部端点、每个参数，以及响应里每个字段的<strong>类型与含义</strong>
（当前 ${String(RESPONSE_SCHEMA.fields.length)} 个字段）。这份自述不是手写的第二份文档——它由
<code>scripts/gen-response-schema.mjs</code> 从「契约 + 17 份实测快照」生成，
<strong>缺说明或类型与实际响应不符都会让生成失败</strong>。字段类型必须手写（<code>composition</code> 在「水」上是 null、
在「江」上是对象，从单次响应推断只会得到假类型），再由快照反向核对。</p>

<h2>压测基线</h2>
${benchTable()}

<h2>数据来源与许可</h2>
<div class="tw"><table class="params">
  <thead><tr><th>制品</th><th>规模</th><th>来源</th><th>许可</th></tr></thead>
  <tbody>
    <tr><td>字级基</td><td>55,000 字</td><td>Unihan 18.0</td><td>Unicode License</td></tr>
    <tr><td>释义主表</td><td>${mainStats ? mainStats.total.toLocaleString('en-US') : '26,720'} 字</td><td>康熙字典 / 说文解字 / 集韻 / 龍龕手鑑（维基文库校勘本）</td><td>PD + CC BY-SA</td></tr>
    <tr><td>释义扩展档</td><td>${extStats ? extStats.total.toLocaleString('en-US') : '28,280'} 字</td><td>同上（扩展 B 及以后）</td><td>PD + CC BY-SA</td></tr>
    <tr><td>康熙全集条目</td><td>46,816 条</td><td>kangxi-full-mit</td><td>MIT</td></tr>
    <tr><td>部首义类表</td><td>214 部首 → ${classes.length} 类</td><td>本项目编制</td><td>CC0-1.0</td></tr>
    <tr><td>IDS 构形分解</td><td>55,000 字</td><td>yi-bai/ids</td><td>MIT</td></tr>
  </tbody>
</table></div>
<p class="muted">未采用的源：cjkvi-ids 与 chise/ids（均无 LICENSE）、殆知閣（无 LICENSE）、ctext.org（明禁抓取）、
CBETA（CC BY-NC-SA，非商用）、教育部異體字字典（CC BY-ND）。商用红线是「许可明确允许商用」，含糊的一律排除。</p>

<footer>
  本文档由 <code>scripts/gen-api-docs.mjs</code> 从 <code>src/api-spec.mjs</code> 自动生成，请勿手改。<br>
  重新生成：<code>node scripts/gen-api-docs.mjs</code>
</footer>

</div>
</body>
</html>
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html, 'utf8');
console.log(`已生成 ${path.relative(ROOT, OUT)}（${(Buffer.byteLength(html) / 1024).toFixed(1)} KB，${ENDPOINTS.length} 个端点，${classes.length} 个义类）`);
