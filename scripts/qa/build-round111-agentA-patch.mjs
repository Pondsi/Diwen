// 第111轮 agentA 批次（打花光）策展合并：取 agentA 真实 zdic 证据，主线裁定概念映射
// （打/hit→1016、花/flower→525、光/light→1418 明显匹配现有词根；其余 verbatim），
// 规范 source 为可访问的非 www URL，附策展歧义句（surface 恰好一次），产出合并 patch。semanticApproval=false。
import fs from 'node:fs';
import { locate } from './curate-sentence.mjs';

const ev = JSON.parse(fs.readFileSync(new URL('../../tmp/research-20261117/round111-sense-expand/agentA/zdic-evidence.json', import.meta.url), 'utf8'));
const VNOTE = '迪文暂无该义项对应概念；如实指向原文（决策⑬），概念批次待主人裁定。';
const MAP = { '打|hit': 1016, '花|flower': 525, '光|light': 1418 };
const SENT = {
  打: {
    hit: ['他打鼓。', '殴打他人。'],
    emit: ['打炮庆祝。', '打信号弹。'],
    make: ['打首饰。', '打家具。'],
    play: ['打球健身。', '孩子打秋千。'],
    fetch: ['去打水。', '打鱼为生。'],
    dozen: ['一打铅笔。', '买了两打鸡蛋。'],
  },
  花: {
    flower: ['这朵花很美。', '花开了。'],
    ornamental_plant: ['种花养草。', '花木繁茂。'],
    flower_shaped: ['雪花飘落。', '浪花飞溅。'],
    patterned: ['花布好看。', '印花衬衫。'],
    blurred: ['头昏眼花。', '眼睛花了。'],
    spend: ['花钱大方。', '花费时间。'],
  },
  光: {
    light: ['阳光灿烂。', '月光明亮。'],
    honor: ['欢迎光临。', '光顾小店。'],
    smooth: ['桌面光滑。', '光洁如新。'],
    used_up: ['吃光了。', '用光积蓄。'],
    bare: ['光膀子干活。', '光脚走路。'],
    only: ['光剩一口气。', '光说不做。'],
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
    return {
      sense_key: s.sense_key, pinyin: s.pinyin, concept,
      definitionZh: s.definitionZh, example: s.example.replace(/。。/g, '。'),
      source: 'https://zdic.net/hans/' + surface,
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
const patch = { format: 'diwen-zh-sense-expand-patch/1', batch: 'round111-agentA-打花光', semanticApproval: false, entries, sentences };
fs.writeFileSync(new URL('../../tmp/research-20261117/round111-sense-expand/agentA-patch.json', import.meta.url), JSON.stringify(patch, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ surfaces: entries.length, senses: entries.reduce((s, e) => s + e.senses.length, 0), sentences: sentences.length, mapped: entries.flatMap((e) => e.senses).filter((s) => !s.verbatim).length, verbatim: entries.flatMap((e) => e.senses).filter((s) => s.verbatim).length }, null, 2));