// api-docs.mjs —— 静态 API 文档不能与接口契约脱节
//
// 文档是生成的，最容易出的问题是「改了 src/api-spec.mjs 忘了重新生成」。
// 这里不重新生成（避免把构建当测试），只核对已提交的 HTML 是否覆盖了契约里的
// 每个端点与每个参数名；漏了就报「请重跑 node scripts/gen-api-docs.mjs」。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVICE, ENDPOINTS } from '../src/api-spec.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOC = path.join(ROOT, 'docs', 'api', 'index.html');

let passed = 0;
const ok = () => { passed += 1; };

assert.ok(fs.existsSync(DOC), '缺少 docs/api/index.html，请运行 node scripts/gen-api-docs.mjs');
const html = fs.readFileSync(DOC, 'utf8');

// 1) 基本骨架
assert.ok(html.startsWith('<!doctype html>'), 'HTML 必须以 doctype 开头');
assert.ok(html.includes('<html lang="zh-CN">'));
assert.ok(html.includes(SERVICE.title), '标题必须来自 api-spec，不要另写一份');
ok();

// 2) 每个端点都在
for (const e of ENDPOINTS) {
  assert.ok(html.includes(`>${e.path}</code>`), `文档缺端点 ${e.path}，请重跑 node scripts/gen-api-docs.mjs`);
  assert.ok(html.includes(`class="method">${e.method}<`), `文档缺方法标记 ${e.method}`);
}
assert.equal((html.match(/<section class="ep"/g) || []).length, ENDPOINTS.length, '端点卡片数必须等于契约数');
ok();

// 3) 每个参数名都在（这是最容易漏的漂移点）
const paramNames = new Set();
for (const e of ENDPOINTS) for (const p of e.params) paramNames.add(p.name);
for (const name of paramNames) {
  assert.ok(html.includes(`<code>${name}</code>`), `文档缺参数 ${name}，请重跑 node scripts/gen-api-docs.mjs`);
}
assert.ok(paramNames.size >= 13, `参数总数偏少：${paramNames.size}`);
ok();

// 4) 免责与口径必须在页面上，不能被优化掉
assert.ok(html.includes('semanticApproval'), '必须显式写出 semanticApproval=false');
assert.ok(html.includes('口径先说清楚'), '必须有口径说明区');
ok();

// 5) 17 个义类都列出（数据驱动，不是手抄）
const classDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'radical-semantic-class.json'), 'utf8'));
const classNames = Object.keys(classDoc.classes);
assert.equal(classNames.length, 17);
for (const name of classNames) assert.ok(html.includes(name), `文档缺义类 ${name}`);
ok();

// 6) 自包含：不得引用任何外部资源（GitHub Pages 上要能离线打开）
const external = [
  /<script[^>]+src=/i,
  /<link[^>]+href=["']https?:/i,
  /@import\s/i,
  /url\(\s*["']?https?:/i,
  /<img[^>]+src=["']https?:/i,
  /<iframe/i,
];
for (const re of external) {
  assert.ok(!re.test(html), `HTML 引用了外部资源（${re}），必须自包含`);
}
ok();

// 7) 体积合理：单文件、可在 Pages 上直接打开
const kb = Buffer.byteLength(html) / 1024;
assert.ok(kb > 5 && kb < 300, `文档体积异常：${kb.toFixed(1)}KB`);
assert.ok(html.includes('scripts/gen-api-docs.mjs'), '页脚必须标注生成来源，避免有人手改');
ok();

console.log(`API 文档通过 ${passed} 项（${kb.toFixed(1)}KB，${ENDPOINTS.length} 端点，${paramNames.size} 参数，${classNames.length} 义类）`);
if (passed !== 7) { console.error(`期望 7 项，实为 ${passed} 项`); process.exit(1); }
