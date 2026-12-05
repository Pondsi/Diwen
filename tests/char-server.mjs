// char-server.mjs —— 字义服务端点回归
// 启动临时端口，验证 /health /stats /char /find 的契约与边界行为。
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from '../src/server.mjs';
import { SCHEMA_VERSION } from '../src/api-spec.mjs';

let passed = 0;
const ok = () => { passed += 1; };

const { server, url } = await startServer({ port: 0, host: '127.0.0.1' });
const base = url.replace(/\/$/, '');
const PORT = Number(base.match(/:(\d+)$/)[1]);
const get = async (path) => {
  const r = await fetch(base + path);
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body, headers: r.headers };
};
// 发原样路径（不经 URL 规范化），用于测畸形编码这类边界
const rawPath = (path) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: PORT, path, method: 'GET' }, (res) => {
    res.resume();
    res.on('end', () => resolve({ status: res.statusCode }));
  });
  req.on('error', reject);
  req.end();
});

try {
  // 1) /health
  {
    const r = await get('/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.l0Chars, 55000);
    assert.equal(r.body.semanticApproval, false);
    ok();
  }

  // 2) /stats 三层口径齐备
  {
    const r = await get('/stats');
    assert.equal(r.status, 200);
    assert.equal(r.body.semanticApproval, false);
    assert.ok(r.body.main && r.body.extension);
    assert.equal(r.body.main.total + r.body.extension.total, 55000);
    // 语义锚点必须是 100%，释义覆盖率必须低于它（两者不可混为一谈）
    assert.equal(r.body.main.semanticAnchor.anchorRate, 1);
    assert.equal(r.body.extension.semanticAnchor.anchorRate, 1);
    assert.ok(r.body.extension.coverageByMeaning < 1);
    ok();
  }

  // 3) /char 有释义字
  {
    const r = await get('/char/' + encodeURIComponent('水'));
    assert.equal(r.status, 200);
    assert.equal(r.body.char, '水');
    assert.equal(r.body.gap, false);
    assert.ok(r.body.meaning && r.body.meaning.length > 0);
    assert.ok(r.body.semanticClass && r.body.semanticClass.class);
    assert.ok(r.body.ids && r.body.ids.primary);
    ok();
  }

  // 4) /char 义阙字：meaning 必须为 null，且给出义阙说明与页码
  {
    const r = await get('/char/' + encodeURIComponent('𠀓'));
    assert.equal(r.status, 200);
    assert.equal(r.body.gap, true);
    assert.equal(r.body.meaning, null);
    assert.ok(String(r.body.gapNote).includes('义阙'));
    assert.ok(r.body.refs.kangxi, '义阙字必须有康熙页码');
    ok();
  }

  // 5) /char 非单字被拒
  {
    const r = await get('/char/' + encodeURIComponent('两个'));
    assert.equal(r.status, 400);
    ok();
  }

  // 6) /char 不在 L0 的字返回 404
  {
    const r = await get('/char/' + encodeURIComponent('A'));
    assert.equal(r.status, 404);
    ok();
  }

  // 7) /find 无筛选条件被拒
  {
    const r = await get('/find');
    assert.equal(r.status, 400);
    assert.ok(Array.isArray(r.body.available));
    ok();
  }

  // 8) /find 按义类 + 义阙 + 扩展区
  {
    const r = await get('/find?class=' + encodeURIComponent('自然·水火') + '&gap=1&scope=ext&limit=5');
    assert.equal(r.status, 200);
    assert.ok(r.body.total > 0);
    assert.ok(r.body.returned <= 5);
    for (const c of r.body.chars) {
      assert.equal(c.gap, true);
      assert.equal(c.meaning, null);
      assert.equal(c.semanticClass.class, '自然·水火');
    }
    ok();
  }

  // 9) /find limit 上限被夹紧
  {
    const r = await get('/find?radical=' + encodeURIComponent('水') + '&limit=9999');
    assert.equal(r.status, 200);
    assert.ok(r.body.returned <= 500);
    ok();
  }

  // 10) /find 按六书 + 来源层
  {
    const r = await get('/find?liushu=' + encodeURIComponent('形声') + '&limit=3');
    assert.equal(r.status, 200);
    for (const c of r.body.chars) assert.equal(c.liushuFinal.type, '形声');
    ok();
  }

  // 10b) 分页：offset 生效、hasMore/nextOffset 自洽、两页不重叠
  {
    const a = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&offset=0');
    const b = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&offset=3');
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    assert.equal(a.body.total, b.body.total, '不同 offset 的 total 必须一致');
    assert.equal(a.body.offset, 0); assert.equal(b.body.offset, 3);
    assert.equal(a.body.returned, 3); assert.equal(b.body.returned, 3);
    assert.equal(a.body.hasMore, true);
    assert.equal(a.body.nextOffset, 3);
    const sa = new Set(a.body.chars.map(c => c.char));
    for (const c of b.body.chars) assert.ok(!sa.has(c.char), '两页不得重叠');
    ok();
  }

  // 10c) 越界 offset 返回空页且 hasMore=false
  {
    const r = await get('/find?radical=' + encodeURIComponent('水') + '&limit=5&offset=99999');
    assert.equal(r.status, 200);
    assert.equal(r.body.returned, 0);
    assert.equal(r.body.hasMore, false);
    assert.equal(r.body.nextOffset, null);
    ok();
  }

  // 11) 未知路径 404 + 非 GET 405
  {
    const r = await get('/nope');
    assert.equal(r.status, 404);
    const r2 = await fetch(base + '/health', { method: 'POST' });
    assert.equal(r2.status, 405);
    ok();
  }

  // 11b) 畸形百分号编码不得打死服务（decodeURIComponent 会抛，必须接住）
  //      用 http.request 直发原始路径——fetch 会把 % 规范成 %25，测不到 decode 那一层。
  {
    const r = await rawPath('/char/%E0%A4%A');
    assert.equal(r.status, 400);
    const alive = await get('/health');
    assert.equal(alive.status, 200, '一个坏 URL 不能让服务进程崩');
    ok();
  }

  // 12) JSON content-type 与 UTF-8
  {
    const r = await get('/char/' + encodeURIComponent('水'));
    assert.ok(String(r.headers.get('content-type')).includes('application/json'));
    assert.ok(String(r.headers.get('content-type')).includes('utf-8'));
    ok();
  }

  // 13) liushuSource：六书来源层可筛（说文直读 / 结构规则不得混着算）
  {
    const marker = await get('/find?liushuSource=shuowen-marker&limit=3');
    assert.equal(marker.status, 200);
    assert.equal(marker.body.total, 1455);
    for (const c of marker.body.chars) assert.equal(c.liushu.source, 'shuowen-marker');
    const rule = await get('/find?liushuSource=structural-rule-v3&limit=1');
    assert.equal(rule.body.total, 53545);
    ok();
  }

  // 14) groupBy：只出计数不出行，各组之和等于 total
  {
    const r = await get('/find?groupBy=' + encodeURIComponent('class'));
    assert.equal(r.status, 200);
    assert.equal(r.body.groupBy, 'class');
    assert.equal(r.body.total, 55000);
    assert.equal(r.body.chars, undefined, 'groupBy 模式不该返回行');
    const sum = r.body.groups.reduce((a, g) => a + g.count, 0);
    assert.equal(sum, 55000);
    assert.ok(r.body.groups.length >= 17);
    ok();
  }

  // 16) groupBy + sample：每组带例字，数目受上限约束
  {
    const r = await get('/find?radical=' + encodeURIComponent('水') + '&groupBy=liushu&sample=2');
    assert.equal(r.status, 200);
    assert.equal(r.body.sample, 2);
    for (const g of r.body.groups) {
      assert.ok(Array.isArray(g.sample), '给了 sample 就每组都该有例字');
      assert.ok(g.sample.length <= 2);
      for (const ch of g.sample) assert.equal([...ch].length, 1, '例字必须是单字');
    }
    const capped = await get('/find?groupBy=class&sample=999');
    assert.equal(capped.body.sample, 10, 'sample 上限是 10');
    const plain = await get('/find?groupBy=class');
    assert.equal(plain.body.sample, 0);
    assert.ok(plain.body.groups.every(g => !('sample' in g)), '不给 sample 时每组不该有空数组');
    ok();
  }
  // 17) groupBy 支持带筛选 + 非法轴被拒并回可选轴
  {
    const r = await get('/find?radical=' + encodeURIComponent('水') + '&groupBy=liushu');
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 1639);
    assert.deepEqual(r.body.groups.map(g => g.value).sort(), ['会意', '形声', '象形']);
    const bad = await get('/find?groupBy=nope');
    assert.equal(bad.status, 400);
    assert.ok(Array.isArray(bad.body.available) && bad.body.available.length === 8);
    ok();
  }
  // 18) 同轴多值「或」+ sort 参数
  {
    const single = await get('/find?class=' + encodeURIComponent('自然·水火'));
    const multi = await get('/find?class=' + encodeURIComponent('自然·水火,植物'));
    const plant = await get('/find?class=' + encodeURIComponent('植物'));
    assert.equal(multi.status, 200);
    assert.equal(multi.body.total, single.body.total + plant.body.total, '互斥义类多值应等于两者之和');
    assert.deepEqual(multi.body.filters.class, ['自然·水火', '植物'], 'filters 回显应为数组');
    assert.equal(multi.body.sort, 'strokes');

    const cp = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&sort=cp');
    assert.equal(cp.status, 200);
    assert.equal(cp.body.sort, 'cp');
    assert.notDeepEqual(cp.body.chars.map(c => c.char), (await get('/find?radical=' + encodeURIComponent('水') + '&limit=3')).body.chars.map(c => c.char));

    const bad = await get('/find?sort=nope');
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body.available, ['strokes', 'char', 'cp', 'meaning-first']);
    ok();
  }
  // 19) fields= 行投影：只回要的键，顺序按请求
  {
    const r = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&fields=meaning,char,pinyin');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.fields, ['meaning', 'char', 'pinyin'], 'fields 回显必须按请求顺序');
    assert.equal(r.body.total, 1639, '投影不得改变 total');
    for (const row of r.body.chars) {
      assert.deepEqual(Object.keys(row), ['meaning', 'char', 'pinyin'], '每行只含请求的键，且顺序一致');
    }
    // 不投影时必须是全字段（防止投影悄悄变成默认行为）
    const full = await get('/find?radical=' + encodeURIComponent('水') + '&limit=1');
    assert.ok(Object.keys(full.body.chars[0]).length >= 16, '默认响应不该被投影');
    ok();
  }
  {
    const bad = await get('/find?radical=' + encodeURIComponent('水') + '&fields=nope');
    assert.equal(bad.status, 400);
    assert.ok(Array.isArray(bad.body.available) && bad.body.available.includes('char'), '应回可用键清单');
    const both = await get('/find?radical=' + encodeURIComponent('水') + '&format=csv&fields=char');
    assert.equal(both.status, 400, 'fields 与导出格式互斥');
    ok();
  }

  // 20) after 游标翻页：与 offset 翻页一致，且两种游标互斥
  {
    const p1 = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3');
    assert.equal(p1.status, 200);
    assert.ok(p1.body.nextCursor, '每页都该给 nextCursor');
    const p2 = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&after=' + encodeURIComponent(p1.body.nextCursor));
    assert.equal(p2.status, 200);
    assert.equal(p2.body.total, p1.body.total, 'total 是筛选条件的总数，不随游标变化');
    assert.equal(p2.body.nextOffset, null, '游标模式下 nextOffset 必须为 null');
    assert.ok(p2.body.nextCursor, '还有下一页时应给游标');
    const set = new Set(p1.body.chars.map(c => c.char));
    assert.ok(p2.body.chars.every(c => !set.has(c.char)), '两页不得重叠');

    const conflict = await get('/find?radical=' + encodeURIComponent('水') + '&after=' + encodeURIComponent(p1.body.nextCursor) + '&offset=3');
    assert.equal(conflict.status, 400, 'after 与 offset 互斥');
    const broken = await get('/find?radical=' + encodeURIComponent('水') + '&after=zzz');
    assert.equal(broken.status, 400, '坏游标必须报错');
    ok();
  }

  // 21) 游标与导出格式可以组合：游标走响应头 x-next-cursor，每页都带表头
  {
    const p1 = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&format=tsv');
    assert.equal(p1.status, 200);
    const lines1 = p1.body.replace(/\n$/, '').split('\n');
    assert.equal(lines1.length, 4, '第一页 = 表头 + 3 行');
    const cursor = p1.headers.get('x-next-cursor');
    assert.ok(cursor, '导出响应必须通过响应头给出游标（体里没有地方放）');
    assert.ok(cursor.startsWith('strokes|'), '游标必须带排序前缀');

    const p2 = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&format=tsv&after=' + encodeURIComponent(cursor));
    assert.equal(p2.status, 200);
    const lines2 = p2.body.replace(/\n$/, '').split('\n');
    assert.equal(lines2.length, 4, '第二页同样 = 表头 + 3 行（导出格式每页都带表头）');
    assert.equal(lines2[0], lines1[0], '两页表头必须一致');
    const rows1 = lines1.slice(1).map(l => l.split('\t')[0]);
    const rows2 = lines2.slice(1).map(l => l.split('\t')[0]);
    const set = new Set(rows1);
    assert.ok(rows2.every(c => !set.has(c)), '两页数据行不得重叠');
    assert.ok(p2.headers.get('x-next-cursor'), '还有下一页时响应头应继续给游标');
    ok();
  }

  // 22) columns 导出列裁剪（HTTP）
  {
    const cut = await get('/find?radical=' + encodeURIComponent('水') + '&limit=3&format=csv&columns=char,class,meaning');
    assert.equal(cut.status, 200);
    const lines = cut.body.replace(/\r\n$/, '').split('\r\n');
    assert.equal(lines[0].split(',').length, 3, '裁剪后列数必须是 3');
    assert.equal(lines[0], '字,义类,释义', '表头必须按请求的列');
    for (const line of lines.slice(1)) assert.equal(line.split(',').length, 3);

    // 与 format=json 互斥（json 用 fields 投影行键）
    const conflict = await get('/find?radical=' + encodeURIComponent('水') + '&columns=char');
    assert.equal(conflict.status, 400);
    assert.ok(conflict.body.error.includes('columns 只能与导出格式一起用'));

    const bad = await get('/find?radical=' + encodeURIComponent('水') + '&columns=nope&format=csv');
    assert.equal(bad.status, 400);
    assert.ok(bad.body.available.includes('char'), '应回可用列清单');
    ok();
  }

  // 26) round269 S4 加固：超长 URL → 414；响应带 nosniff（OWASP 基线头）
  {
    const long = base + '/' + 'a'.repeat(9000);
    const r414 = await fetch(long);
    assert.equal(r414.status, 414, '超长 URL 须 414');
    const r = await fetch(base + '/health');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', '响应须带 nosniff');
    assert.equal(r.headers.get('x-schema-version'), SCHEMA_VERSION, '版本头保持');
    ok();
  }

} finally {
  await new Promise(res => server.close(res));
}

console.log(`字义服务端点通过 ${passed} 项`);
if (passed !== 26) { console.error(`期望 26 项，实为 ${passed} 项`); process.exit(1); }
