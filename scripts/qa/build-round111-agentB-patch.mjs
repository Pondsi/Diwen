// 第111轮 agentB 批次（深老干）策展合并：取 agentB 真实 zdic 证据，主线裁定概念映射
// （仅 深/deep→1247 明显匹配现有词根；老/干 无单字词根，全 verbatim），规范 source 为可访问的非 www URL，
// 附策展歧义句（surface 恰好一次），产出合并 patch。semanticApproval=false。
import fs from 'node:fs';
import { locate } from './curate-sentence.mjs';

const ev = JSON.parse(fs.readFileSync(new URL('../../tmp/research-20261117/round111-sense-expand/agentB/zdic-evidence.json', import.meta.url), 'utf8'));
const VNOTE = '迪文暂无该义项对应概念；如实指向原文（决策⑬），概念批次待主人裁定。';
// 主线概念裁定：surface|sense_key → concept id（仅明显匹配现有词根）
const MAP = { '深|deep': 1247 };
// 策展歧义句（每义项≥2句，surface 恰好出现一次）
const SENT = {
  深: {
    deep: ['这口井很深。', '水深莫测。'],
    depth: ['测量水的深度。', '深度不足。'],
    long_time: ['深夜无人。', '年深日久。'],
    profound: ['深思熟虑。', '造诣很深。'],
    dark_color: ['深红色显眼。', '颜色太深。'],
  },
  老: {
    old: ['这棵树很老。', '老朋友见面。'],
    elder_honorific: ['吴老德高望重。', '老人家慢走。'],
    very: ['他老早来了。', '老羞成怒。'],
    elderly: ['扶老携幼。', '养老院安静。'],
    always: ['他老是生病。', '老迟到不好。'],
    former: ['回老地方看看。', '老规矩不变。'],
  },
  干: {
    dry: ['衣服干了。', '干燥的天气。'],
    involve: ['这事互不相干。', '干系重大。'],
    offend: ['干扰他人。', '干涉内政。'],
    do: ['他干活认真。', '干事利落。'],
    trunk: ['树干粗壮。', '躯干挺直。'],
    capable: ['他是干才。', '干练的职员。'],
  },
};

const entries = [];
const sentences = [];
const errors = [];
for (const e of ev.entries) {
  const surface = e.surface;
  const senses = e.senses.map((s) => {
    const key = surface + '|' + s.sense_key;
    const concept = MAP[key] !== undefined ? MAP[key] : null;
    const example = s.example.replace(/。。/g, '。'); // 清理 agent 采集的双句号笔误
    return {
      sense_key: s.sense_key, pinyin: s.pinyin, concept,
      definitionZh: s.definitionZh, example, source: 'https://zdic.net/hans/' + surface,
      verbatim: concept === null, ...(concept === null ? { verbatimNote: VNOTE } : {}),
    };
  });
  entries.push({ surface, senses });
  for (const [sk, texts] of Object.entries(SENT[surface] || {})) {
    const sense = senses.find((s) => s.sense_key === sk);
    if (!sense) { errors.push('句集义项不在证据: ' + surface + '/' + sk); continue; }
    for (const text of texts) {
      const loc = locate(surface, text);
      if (!loc.ok) { errors.push(surface + '/' + sk + ': ' + loc.reason + ' @ ' + text); continue; }
      sentences.push({ surface, sense_key: sk, sentence: text, start: loc.start, end: loc.end, concept: sense.concept, verbatim: sense.verbatim });
    }
  }
}
if (errors.length) { console.error('策展校验失败：', errors); process.exit(1); }
const patch = { format: 'diwen-zh-sense-expand-patch/1', batch: 'round111-agentB-深老干', semanticApproval: false, entries, sentences };
fs.writeFileSync(new URL('../../tmp/research-20261117/round111-sense-expand/agentB-patch.json', import.meta.url), JSON.stringify(patch, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ surfaces: entries.length, senses: entries.reduce((s, e) => s + e.senses.length, 0), sentences: sentences.length, mapped: entries.flatMap((e) => e.senses).filter((s) => !s.verbatim).length, verbatim: entries.flatMap((e) => e.senses).filter((s) => s.verbatim).length }, null, 2));