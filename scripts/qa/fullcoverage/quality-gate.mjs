// 全量策展缺陷治理（round186-续，研究落地）：
// ① 专名检测（THUOCL 地名/人名 + 机构/品牌后缀）→ 标 proper(verbatim) 不立 content 概念（防专名膨胀）。
// ② 质量门（循环/泛泛/同义反复/过短/英文）→ 拒建概念（防质量稀释）。
// ③ 多源交叉（mapull + xinhua 共识）→ 源溯源（降单一源风险）。
// 判据保守（防过度拒绝合法定义）；研究据 Data-Juicer/SelfCheckGPT/THUOCL/chinese-xinhua。
import fs from 'node:fs';
const D = new URL('../../../', import.meta.url);
const FC = new URL('tmp/fullcoverage/', D);
let _proper = null, _xh = null;
export function loadProperSet() {
  if (_proper) return _proper;
  const set = new Set();
  const readWords = (f) => { try { return fs.readFileSync(new URL(f, FC), 'utf8').split(/[\r\n]+/).map((l) => l.split('\t')[0].trim()).filter(Boolean); } catch { return []; } };
  for (const w of readWords('thucol-diming.txt')) set.add(w);
  for (const w of readWords('thucol-people.txt')) set.add(w);
  _proper = set; return set;
}
export function loadXinhuaSet() {
  if (_xh) return _xh;
  const set = new Set();
  try { for (const e of JSON.parse(fs.readFileSync(new URL('xinhua-ci.json', FC), 'utf8'))) if (e && e.ci) set.add(e.ci); } catch {}
  _xh = set; return set;
}
// 机构/品牌后缀（词=2+字+后缀，长度≥4，避免「公司」等普通词误判）
const ORG_SUFFIX = /(公司|集团|大学|学院|医院|银行|报社|电视台|出版社|博物馆|饭店|酒店|超市|研究院|研究所|协会|基金会)$/;
// 专名判定（高精度，保守）：THUOCL 人名/地名命中「且非普通词」不易判 → 仅机构/品牌后缀(长度≥4)。
// 注：THUOCL 含同名地/人污染（万古=地名亦普通词），模型类型判定已验证可靠(北京/李白→proper)，
//     故专名门只补模型易漏的机构/品牌，不覆盖普通词，防误伤 content 义（研究：命中只标 verbatim 不硬删）。
export function isProper(word, properSet) {
  if (!word) return false;
  if ([...word].length >= 4 && ORG_SUFFIX.test(word)) return true; // 高精度：X公司/X大学/X医院（X≥2字）
  return false;
}
// 质量门（精确判据，防过拒）：仅拒纯泛（无种差）/循环/同义反复(0.7)。「一种+具体属词」（一种白细胞/一种电磁波）是标准词典定义，保留。
const PURE_GENERIC = /^(一种|某种|一类)?(事物|东西|概念|现象|活动|行为|过程|方法|系统|工具|情况|状态)$/;
function bigrams(s) { const a = [...s]; const out = new Set(); for (let i = 0; i + 1 < a.length; i++) out.add(a[i] + a[i + 1]); return out; }
export function qualityReject(def, lemma) {
  const d = String(def || '');
  const n = [...d].filter((c) => /[\u4e00-\u9fff]/.test(c)).length;
  if (n < 4) return 'too-short';                         // 纯中文<4字
  if (/[A-Za-z]/.test(d)) return 'english-leak';         // 英文泄漏
  // 循环/自我指涉：仅拒「定义==词头」（精确；"X是Y""七叶树科…"等标准词典格式保留）
  if (d === lemma) return 'circular';
  // 纯泛（无任何种差）：「一种事物」「某种东西」「事物的状态」等
  if (PURE_GENERIC.test(d.replace(/[的\s]/g, ''))) return 'pure-generic';
  // 同义反复：与词头 char-bigram Jaccard ≥0.7（高阈值防过拒）
  const lb = bigrams(lemma), db = bigrams(d);
  if (lb.size && db.size) { let inter = 0; for (const g of lb) if (db.has(g)) inter++; const j = inter / (lb.size + db.size - inter); if (j >= 0.7) return 'tautology'; }
  return null;
}
// 多源溯源：mapull（必有）+ xinhua（若有）+ proper（若在 THUOCL 专名表）
export function sourceProvenance(word, xinhuaSet, properSet) {
  const src = ['mapull'];
  if (xinhuaSet.has(word)) src.push('xinhua');
  if (properSet.has(word)) src.push('thucol-proper');
  return src;
}