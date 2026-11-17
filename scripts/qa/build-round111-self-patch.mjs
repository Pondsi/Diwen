// 第111轮自采批次（满空真假）策展构建：真实 zdic 证据 + 保守概念映射（仅本义挂现有词根，其余 verbatim）。
// 自动计算 span 并校验"surface 恰好出现一次"，产出合并 patch。semanticApproval=false。
import fs from 'node:fs';
import { locate } from './curate-sentence.mjs';

const SRC = (ch) => 'https://zdic.net/hans/' + ch;
const VNOTE = '迪文暂无该义项对应概念；如实指向原文（决策⑬），概念批次待主人裁定。';
// sense: [sense_key, pinyin, definitionZh, example, concept|null]
const data = {
  满: {
    senses: [
      ['full', 'mǎn', '全部充实，没有余地。', '～足。～意。充～。饱～。美～。～腔热血。琳琅～目。～载而归。', 54],
      ['reach_limit', 'mǎn', '到了一定的限度。', '～员。～月。不～周岁。', null],
      ['conceited', 'mǎn', '骄傲，不虚心。', '自～。志得意～。', null],
      ['whole', 'mǎn', '十分，全。', '～世界（到处）。～堂灌。～天飞。～园春色。', null],
      ['fill', 'mǎn', '使满，斟酒。', '～上一杯酒。', null],
    ],
    sentences: {
      full: ['杯子满了。', '仓库装满了粮食。'],
      reach_limit: ['假期满了。', '工期已满。'],
      conceited: ['他骄傲自满。', '虚心使人进步，自满使人落后。'],
      whole: ['满世界都是人。', '满堂喝彩。'],
      fill: ['给他满上一杯酒。', '满上这碗。'],
    },
  },
  空: {
    senses: [
      ['empty', 'kōng', '不包含什么，没有内容。', '～洞。～泛。～话。～旷。～乏。～～如也。～前绝后。凭～（无根据）。真～（没有任何东西）。', 53],
      ['in_vain', 'kōng', '没有结果的，白白地。', '～跑了一趟。～口无凭。', null],
      ['sky', 'kōng', '离开地面的，在地上面的地方。', '～军。～气。～投。～运。', null],
      ['vacate', 'kòng', '使空，腾出来。', '～一个格。～出一间房来。', null],
      ['unused', 'kòng', '闲着，没被利用的。', '～白。～地。～额。～房。～缺。', null],
    ],
    sentences: {
      empty: ['房间是空的。', '盒子空了。'],
      in_vain: ['他空跑了一趟。', '空口无凭。'],
      sky: ['空军出发了。', '空气清新。'],
      vacate: ['空出一个格子。', '请空出一间房。'],
      unused: ['这块空地闲置。', '填补空白。'],
    },
  },
  真: {
    senses: [
      ['true', 'zhēn', '与客观事实相符合，与“假”、“伪”相对。', '～诚。～谛。～挚。～心。逼～。认～。～才实学。～知灼见。', 57],
      ['indeed', 'zhēn', '确实，的确。', '～好。～正。～切。', null],
      ['clear', 'zhēn', '清楚，显明。', '看得～。咬字很～。', null],
      ['nature', 'zhēn', '本性，本原。', '纯～。天～。', null],
      ['portrait', 'zhēn', '人的肖像。', '传（chuán）～。写～。', null],
    ],
    sentences: {
      true: ['这是真的。', '真心待人。'],
      indeed: ['他真好。', '跑得真快。'],
      clear: ['看得真。', '咬字很真。'],
      nature: ['天真烂漫。', '返璞归真。'],
      portrait: ['他画了一幅写真。', '留真纪念。'],
    },
  },
  假: {
    senses: [
      ['false', 'jiǎ', '不真实的，不是本来的，与“真”相对。', '～山。～话。～冒。～释。～死。虚～。真～。弄虚作～。', 58],
      ['borrow', 'jiǎ', '借用，利用。', '～借。～货。～道（借路）。～手（利用他人为自己办事）。～公济私。不～思索（用不着想）。', null],
      ['suppose', 'jiǎ', '据理推断，有待验证的。', '～设。～使。～令。～如。～若。', null],
      ['vacation', 'jià', '照规定或经请求批准暂时离开工作或学习场所。', '～日。～条。病～。', null],
    ],
    sentences: {
      false: ['这是假的。', '假话连篇。'],
      borrow: ['假手于人。', '狐假虎威。'],
      suppose: ['假设成立。', '假如明天下雨。'],
      vacation: ['他请假了。', '暑假到了。'],
    },
  },
};

const entries = [];
const sentences = [];
const errors = [];
for (const [surface, def] of Object.entries(data)) {
  const senses = def.senses.map(([sk, py, dz, ex, concept]) => ({
    sense_key: sk, pinyin: py, concept, definitionZh: dz, example: ex, source: SRC(surface),
    verbatim: concept === null, ...(concept === null ? { verbatimNote: VNOTE } : {}),
  }));
  entries.push({ surface, senses });
  for (const [sk, texts] of Object.entries(def.sentences)) {
    const sense = senses.find((s) => s.sense_key === sk);
    for (const text of texts) {
      const loc = locate(surface, text);
      if (!loc.ok) { errors.push(surface + '/' + sk + ': ' + loc.reason + ' @ ' + text); continue; }
      sentences.push({ surface, sense_key: sk, sentence: text, start: loc.start, end: loc.end, concept: sense.concept, verbatim: sense.verbatim });
    }
  }
}
if (errors.length) { console.error('策展校验失败：', errors); process.exit(1); }
const patch = { format: 'diwen-zh-sense-expand-patch/1', batch: 'round111-self-满空真假', semanticApproval: false, entries, sentences };
const out = new URL('../../tmp/research-20261117/round111-sense-expand/self-patch.json', import.meta.url);
fs.writeFileSync(out, JSON.stringify(patch, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ surfaces: entries.length, senses: entries.reduce((s, e) => s + e.senses.length, 0), sentences: sentences.length, mapped: entries.flatMap((e) => e.senses).filter((s) => !s.verbatim).length, verbatim: entries.flatMap((e) => e.senses).filter((s) => s.verbatim).length }, null, 2));