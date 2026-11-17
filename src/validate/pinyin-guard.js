// 决策⑦ pinyin 护栏 R1–R7（2026-11-16，第104轮落地；ESM 化，源自 round103 补丁包 §2.3）
// 约定：
//  - 只读 entries，不写盘；_pinyin_status 为运行时注入字段（Object.defineProperty，不可枚举）
//  - senseKey = e.sense_key || e.lemma_en   （lemma_en 命名不统一，仅作兜底）
//  - 同形同音多义：必须在 pinyin-exempt.json 显式登记才能通过 R2
import fs from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../data-dir.js';

export const SOURCE_ENUM = new Set([
  'unihan@15.1',
  'tongyong_guifan@2013',
  'xiandai_hanyu_cidian@7',
  'manual_verified',
]);

// R4 字符集：小写拉丁 + 带调元音 + ü（禁止 v / 数字 / 大写 / 空格）
const PY_CHARSET = /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/;
const TONE_MARK = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g;

export function isValidPinyin(s) {
  if (typeof s !== 'string' || s.length === 0) return false;
  if (!PY_CHARSET.test(s)) return false;          // 拒 zhong4 / Zhong / "zhong 4" / lv
  if (s.includes('v')) return false;              // 必须用 ü
  const marks = s.match(TONE_MARK) || [];
  if (marks.length > 1) return false;             // 一声多调符 = 写错
  return true;                                    // 0 个 = 轻声，允许
}

function setStatus(e, status) {
  Object.defineProperty(e, '_pinyin_status', {
    value: status, enumerable: false, configurable: true, writable: true,
  });
}

function loadExempt(exemptPath) {
  // 任何读取失败都视为「空白名单」并回一条 warning，绝不静默放行
  try {
    const doc = JSON.parse(fs.readFileSync(exemptPath, 'utf8'));
    return { set: new Set((doc.exempt || []).map((x) => `${x.lemma_zh}\u0000${x.sense_key}`)), doc, ok: true };
  } catch (err) {
    return { set: new Set(), doc: { exempt: [] }, ok: false, err };
  }
}

const DEFAULT_EXEMPT = join(dataDir(), 'pinyin-exempt.json');

export function validatePinyin(entries, opts = {}) {
  const errors = [];
  const warnings = [];
  const strict = (opts.mode || 'warn') === 'strict';
  const emit = (rule, msg, ctx) => {
    const rec = { rule, msg, ...ctx };
    // R2/R4 在 warn 灰度期降级；R6 升硬门禁（决策4，第113轮）：同形多义必须 sense_key 区分。
    // roots lemma_zh 全唯一（run-all「无重复词形」门禁），故 R6 当前 0 触发；升硬为未来多条目防复发。
    if (rule === 'R2' || rule === 'R4') (strict ? errors : warnings).push(rec);
    else warnings.push(rec);
  };

  const exempt = loadExempt(opts.exemptPath || DEFAULT_EXEMPT);
  if (!exempt.ok) warnings.push({ rule: 'R5b', msg: `pinyin-exempt.json 读取失败，白名单按空处理：${exempt.err && exempt.err.message}` });

  // ── R4 / R5 / R1：逐条
  for (const e of entries) {
    const py = e.pinyin;
    const hasPy = Array.isArray(py) && py.length > 0;

    if (!hasPy) {                                  // R1 缺失 → unverified，不阻断
      setStatus(e, 'unverified');
      warnings.push({ rule: 'R1', id: e.id, lemma_zh: e.lemma_zh, msg: 'pinyin 缺失，标记 unverified（不阻断）' });
      continue;
    }

    // R4 格式
    const bad = py.filter((p) => !isValidPinyin(p));
    if (bad.length) {
      emit('R4', `pinyin 格式违规：${JSON.stringify(bad)}（要求小写+声调符号，禁数字声调/大写/v/空格）`, { id: e.id, lemma_zh: e.lemma_zh });
      setStatus(e, 'unverified_format');
      continue;
    }

    // R5 来源
    if (!e.pinyin_source || !SOURCE_ENUM.has(e.pinyin_source)) {
      setStatus(e, 'unverified_source');
      warnings.push({ rule: 'R5', id: e.id, lemma_zh: e.lemma_zh, msg: `pinyin_source 缺失或不在枚举内：${JSON.stringify(e.pinyin_source)}` });
      continue;
    }

    // 多读音并存需说明
    if (py.length > 1 && !e.pinyin_note) {
      warnings.push({ rule: 'R4b', id: e.id, lemma_zh: e.lemma_zh, msg: 'pinyin 数组长度>1 但无 pinyin_note 说明' });
    }

    setStatus(e, 'verified');
  }

  // ── R2 / R3 / R6：按 lemma_zh 分组
  const groups = new Map();
  for (const e of entries) {
    if (!e.lemma_zh) continue;
    if (!groups.has(e.lemma_zh)) groups.set(e.lemma_zh, []);
    groups.get(e.lemma_zh).push(e);
  }

  for (const [zh, list] of groups) {
    if (list.length < 2) continue;
    const senseKey = (e) => (e.sense_key || e.lemma_en || '').trim();

    // R6：重复 lemma_zh 的组内，sense_key 必须非空且互不相同
    const keys = list.map(senseKey);
    if (keys.some((k) => !k)) {
      errors.push({ rule: 'R6', lemma_zh: zh, msg: '同形多条目存在 sense_key 缺失（R6），无法支撑同音异义判定' });
    }
    const dup = keys.filter((k, i) => k && keys.indexOf(k) !== i);
    if (dup.length) {
      errors.push({ rule: 'R6', lemma_zh: zh, msg: `组内 sense_key 重复：${[...new Set(dup)].join(',')}` });
    }

    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i], b = list[j];
        const pa = Array.isArray(a.pinyin) ? a.pinyin : [];
        const pb = Array.isArray(b.pinyin) ? b.pinyin : [];
        if (!pa.length || !pb.length) continue;               // R1 已处理
        const inter = pa.filter((x) => pb.includes(x));
        const ka = senseKey(a), kb = senseKey(b);

        if (inter.length) {
          // R2：同形 + 同音 + 义项不同 → error，除非白名单登记
          if (ka && kb && ka !== kb) {
            const e1 = `${zh}\u0000${ka}`, e2 = `${zh}\u0000${kb}`;
            if (exempt.set.has(e1) && exempt.set.has(e2)) {
              warnings.push({ rule: 'R2-exempt', lemma_zh: zh, msg: `同音异义已豁免：${ka} / ${kb} @ ${inter.join(',')}` });
            } else {
              emit('R2', `同 lemma_zh「${zh}」+ 同读音 ${inter.join('/')}，但义项冲突（${ka} vs ${kb}）；如属合法同音异义，请登记 pinyin-exempt.json`,
                { id: [a.id, b.id], lemma_zh: zh });
            }
          } else {
            // 同音且义项无法区分：本身即 R6 缺 sense_key 的后果（硬门禁）
            errors.push({ rule: 'R6', lemma_zh: zh, msg: `同音 ${inter.join('/')} 但 sense_key 无法区分（id=${a.id},${b.id}）` });
          }
        } else {
          // R3：不同音但义项相同 → 疑似重复录入
          if (ka && kb && ka === kb) {
            warnings.push({ rule: 'R3', lemma_zh: zh, msg: `同义项（${ka}）却有两个读音 ${pa.join('/')} vs ${pb.join('/')}，疑似重复录入`, id: [a.id, b.id] });
          }
        }
      }
    }
  }

  // ── R7 覆盖率看板（非阻断）
  const total = entries.length;
  const withPy = entries.filter((e) => Array.isArray(e.pinyin) && e.pinyin.length > 0).length;
  const verified = entries.filter((e) => e._pinyin_status === 'verified').length;
  const unverified = entries.filter((e) => typeof e._pinyin_status === 'string' && e._pinyin_status.startsWith('unverified')).length;
  const TARGET = ['长', '重', '数', '藏', '恶', '干', '少', '难', '教', '折', '累', '好', '背', '差', '积', '熟', '松', '白'];
  const stats = {
    entries_total: total,
    with_pinyin: withPy,
    verified,
    unverified,
    error: errors.length,
    warn: warnings.length,
    target_chars: TARGET.length,
    target_has_both_senses: TARGET.filter((zh) => {
      const g = groups.get(zh) || [];
      return new Set(g.map((e) => e.sense_key || e.lemma_en)).size >= 2;
    }).length,
  };

  return { ok: errors.length === 0, errors, warnings, stats };
}
