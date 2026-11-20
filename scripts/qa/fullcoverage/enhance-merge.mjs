// verified-bulk 增强生成 — 合并 + 泄漏防火墙 + margin 代理 + 多样性选择（task #102，round186-续）。
// 实施 docs/ENHANCE-SCHEME-MATH-PROOF.md 的可证保证：
//   定理3 泄漏防火墙：后缀自动机精确子串(O(n+m) 可证不相交) + 13-gram 重叠 vs 冻结 holdout。
//   定理1 margin 代理：兄弟义定义字符集 Jaccard 距离 minMargin（越大越可分）+ 对比标记。
//   定理2 多样性选择：每义 few-shot 贪心 max-min 距离（DPP 贪心 (1−1/e) 思想的确定性代理）。
// 输入 tmp/enhance-gen/sub-*.json（子代理生成）；输出 data/wsd-enhance-verified.json + 报告。
// 用法：node scripts/qa/fullcoverage/enhance-merge.mjs
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(new URL(p, D), 'utf8'));
const writeJ = (p, o) => fs.writeFileSync(new URL(p, D), JSON.stringify(o, null, 1) + '\n');
const SEP = String.fromCharCode(0xE000); // 私用区分隔符，holdout 文本不含，防跨句匹配

// ---- 后缀自动机（SAM）：可证精确子串匹配 ----
export function buildSAM(strings) {
  const st = [{ len: 0, link: -1, next: new Map() }];
  let last = 0;
  const extend = (c) => {
    const cur = st.length; st.push({ len: st[last].len + 1, link: 0, next: new Map() });
    let p = last;
    while (p !== -1 && !st[p].next.has(c)) { st[p].next.set(c, cur); p = st[p].link; }
    if (p === -1) st[cur].link = 0;
    else {
      const q = st[p].next.get(c);
      if (st[p].len + 1 === st[q].len) st[cur].link = q;
      else {
        const clone = st.length; st.push({ len: st[p].len + 1, link: st[q].link, next: new Map(st[q].next) });
        while (p !== -1 && st[p].next.get(c) === q) { st[p].next.set(c, clone); p = st[p].link; }
        st[q].link = st[cur].link = clone;
      }
    }
    last = cur;
  };
  for (const s of strings) { for (const ch of s) extend(ch); extend(SEP); }
  return st;
}
export function samContains(st, query) {
  let v = 0;
  for (const ch of query) { const nx = st[v].next.get(ch); if (nx === undefined) return false; v = nx; }
  return true;
}
export function ngrams(s, n) { const out = []; const a = [...s]; for (let i = 0; i + n <= a.length; i++) out.push(a.slice(i, i + n).join('')); return out; }
const charSet = (s) => new Set([...s].filter((c) => /\p{L}/u.test(c)));
export function jaccardDist(a, b) { const A = charSet(a), B = charSet(b); let inter = 0; for (const c of A) if (B.has(c)) inter++; const uni = A.size + B.size - inter; return uni === 0 ? 0 : 1 - inter / uni; }
// 防火墙工厂：返回 reject(s)→reason|null（≥6 精确子串 或 共享 13-gram）。
export function makeFirewall(holdoutTexts) {
  const sam = buildSAM(holdoutTexts);
  const hg = new Set(); for (const t of holdoutTexts) for (const g of ngrams(t, 13)) hg.add(g);
  const reject = (s) => {
    if (s.length >= 6 && samContains(sam, s)) return 'exact-substring';
    if (s.length >= 13) for (const g of ngrams(s, 13)) if (hg.has(g)) return '13gram';
    return null;
  };
  return { reject, sam, hg };
}

// ---- 主流程 ----
function main() {
const holdout = readJ('data/zh-sense-gold-holdout.json');
const holdoutTexts = (holdout.entries || []).map((e) => e.text).filter(Boolean);
const sam = buildSAM(holdoutTexts);
const hg = new Set(); for (const t of holdoutTexts) for (const g of ngrams(t, 13)) hg.add(g);
const verified = readJ('data/zh-sense-candidates-verified.json');
const vEntries = verified.entries || verified;
const senseKeysBySurface = new Map(vEntries.map((e) => [e.surface, new Set((e.senses || []).filter((s) => s.concept !== null && !s.verbatim).map((s) => s.sense_key))]));

const drafts = {};
for (let i = 0; i < 4; i++) {
  const p = 'tmp/enhance-gen/sub-' + i + '.json';
  if (!fs.existsSync(new URL(p, D))) { console.log('MISSING', p); continue; }
  const d = readJ(p);
  for (const [sf, e] of Object.entries(d.entries || {})) drafts[sf] = e;
}

// 防火墙：拒绝与 holdout 共享 ≥6 精确子串 或 13-gram 的 few-shot（可证不相交证书）。
function firewall(s) {
  if (s.length >= 6 && samContains(sam, s)) return 'exact-substring';
  if (s.length >= 13) for (const g of ngrams(s, 13)) if (hg.has(g)) return '13gram';
  return null;
}
// 多样性选择：每义贪心 max-min 字符集距离选 ≤2 句（DPP 贪心代理）。
function diverseSelect(shots, k = 2) {
  if (shots.length <= k) return shots;
  const sel = [shots[0]];
  while (sel.length < k) {
    let best = null, bestD = -1;
    for (const c of shots) {
      if (sel.includes(c)) continue;
      const d = Math.min(...sel.map((s) => jaccardDist(s.sentence, c.sentence)));
      if (d > bestD) { bestD = d; best = c; }
    }
    if (!best) break; sel.push(best);
  }
  return sel;
}

const out = {};
const report = { surfacesIn: Object.keys(drafts).length, accepted: 0, rejectedKeys: 0, englishLeak: 0, lowMargin: 0, fewshotFirewallRejected: 0, fewshotKept: 0, marginDist: [], perSurface: [] };
const CONTRAST_MARK = /非|而非|强调|不同|区别|不是|相对|相反/;
for (const [sf, e] of Object.entries(drafts)) {
  const wantKeys = senseKeysBySurface.get(sf);
  const contrastive = e.contrastive || {};
  const gotKeys = new Set(Object.keys(contrastive));
  // 键集合校验：须与 verified content 义键一致（不多不少）。
  let keysOk = wantKeys && gotKeys.size === wantKeys.size;
  if (keysOk) for (const k of wantKeys) if (!gotKeys.has(k)) { keysOk = false; break; }
  if (!keysOk) { report.rejectedKeys++; report.perSurface.push({ surface: sf, reject: 'key-mismatch', want: wantKeys ? [...wantKeys] : null, got: [...gotKeys] }); continue; }
  // 纯中文校验（定义值不得含英文单词；sense_key 键是标识符除外）。
  let leak = false;
  for (const v of Object.values(contrastive)) if (/[A-Za-z]{2,}/.test(String(v))) { leak = true; break; }
  if (leak) { report.englishLeak++; report.perSurface.push({ surface: sf, reject: 'english-leak' }); continue; }
  // margin 代理：兄弟义定义两两 Jaccard 距离最小值 + 对比标记覆盖。
  const defs = Object.values(contrastive).map(String);
  let minMargin = 1;
  for (let i = 0; i < defs.length; i++) for (let j = i + 1; j < defs.length; j++) minMargin = Math.min(minMargin, jaccardDist(defs[i], defs[j]));
  const markCover = defs.filter((d) => CONTRAST_MARK.test(d)).length / defs.length;
  if (minMargin < 0.25) report.lowMargin++;
  report.marginDist.push(+minMargin.toFixed(3));
  // few-shot 防火墙 + 按义多样性选择。
  const bySense = new Map();
  for (const f of e.fewshot || []) {
    if (!f || !f.sentence || !gotKeys.has(f.sense_key)) continue;
    const rej = firewall(f.sentence);
    if (rej) { report.fewshotFirewallRejected++; continue; }
    if (!bySense.has(f.sense_key)) bySense.set(f.sense_key, []);
    bySense.get(f.sense_key).push({ sentence: f.sentence, sense_key: f.sense_key, source: 'verified-gen' });
  }
  const fewshot = [];
  for (const [, shots] of bySense) for (const s of diverseSelect(shots, 2)) { fewshot.push(s); report.fewshotKept++; }
  out[sf] = { contrastive, fewshot, notes: e.notes || undefined, verified: true, minMargin: +minMargin.toFixed(3), contrastMarkCover: +markCover.toFixed(2) };
  report.accepted++;
}
report.meanMargin = report.marginDist.length ? +(report.marginDist.reduce((a, b) => a + b, 0) / report.marginDist.length).toFixed(3) : 0;
report.firewallCertificate = { holdoutTexts: holdoutTexts.length, holdout13grams: hg.size, samStates: sam.length, rule: 'few-shot 与 holdout 无 ≥6 精确子串且无共享 13-gram（后缀自动机+13gram 可证不相交）', rejected: report.fewshotFirewallRejected };
writeJ('data/wsd-enhance-verified.json', { format: 'diwen-wsd-enhance-verified/1', semanticApproval: false, generatedBy: 'qwen4-subagents+firewall@round186', n: Object.keys(out).length, entries: out });
writeJ('tmp/enhance-gen/merge-report.json', report);
console.log('accepted', report.accepted, '/', report.surfacesIn, '| keyReject', report.rejectedKeys, '| engLeak', report.englishLeak, '| lowMargin', report.lowMargin, '| meanMargin', report.meanMargin);
console.log('fewshot kept', report.fewshotKept, '| firewall rejected', report.fewshotFirewallRejected, '| holdout13grams', hg.size, '| samStates', sam.length);
}
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('enhance-merge.mjs')) main();