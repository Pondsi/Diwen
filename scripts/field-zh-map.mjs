// field-zh-map.mjs — 193 个英文场名 → 中文原生场名映射
import fs from 'node:fs';
const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';

// 主力场（前 21）显式命名
const MAIN = {
  social: '社会', space: '空间', evaluation: '评价', speech: '言语',
  emotion2: '情感', everyday2a: '日常', health2: '健康', food2: '饮食',
  time: '时间', governance: '治理', technology: '技术', perception: '感知',
  commerce: '商贸', city: '城邑', animal3: '动物', education: '教育',
  plant1: '植物', quantity: '数量', media2: '传媒', office: '公务',
  causation: '因果', existence: '存在'
};

// 词族前缀 → 中文词根
const PREFIX = {
  social: '社会', space: '空间', evaluation: '评价', speech: '言语',
  emotion: '情感', everyday: '日常', health: '健康', food: '饮食',
  governance: '治理', technology: '技术', perception: '感知', commerce: '商贸',
  city: '城邑', animal: '动物', education: '教育', plant: '植物',
  quantity: '数量', media: '传媒', office: '公务', causation: '因果',
  existence: '存在', character: '品格', math: '数学', science: '科学',
  giving: '给予', religion: '宗教', occupation: '职业', sound: '声音',
  astronomy: '天文', sport: '体育', bodyNat: '身体自然', military: '军事',
  maritime: '海事', cooking: '烹饪', measure: '度量', conflict: '冲突',
  possession: '拥有', shape: '形状', universal: '普遍', objSoc: '社会客体',
  actVerb: '动作动词', qualAdj: '性质形容', coreSingle: '核心单字',
  corePron: '核心代词', freq: '频度', concrete: '具体', abstract: '抽象',
  color: '颜色', vehicle: '车船', time2: '时间次类', time3: '时间三类',
  place: '处所', family: '家庭', nation: '邦国', work: '劳作',
  finance: '金融', economy: '经济', legal: '法律', academic: '学术',
  transport: '运输', traffic: '交通', weather: '天气', geology: '地质',
  nature: '自然', material: '材料', tool: '工具', furniture: '家具',
  household: '家居', clothing: '衣着', textile: '纺织', craft: '工艺',
  kitchen: '厨具', gardening: '园艺', farming: '农事', hunting: '狩猎',
  fishing: '渔猎', leisure: '休闲', game: '游戏', music: '音乐',
  dance: '舞蹈', art: '艺术', literature: '文学', poetry: '诗赋',
  writing: '书写', language: '语言', mind: '心智', sensation: '感觉',
  volition: '意愿', motion: '运动', relation: '关系', changeVerb: '变化动词',
  verbSocial: '社会动词', verbDaily: '日常动词', verbBody: '身体动词',
  posture: '姿态', teaching: '教学', age: '年龄', container: '容器',
  symbol: '符号', number: '数词', region: '地域', interior: '内部',
  human: '人类', creature: '生物', object: '物体', substance: '物质',
  event: '事件', process: '过程', state: '状态', quality: '性质',
  action: '行为', agent: '施事', patient: '受事', instrument: '工具',
  location: '位置', direction: '方向', distance: '距离', boundary: '界限'
};

const roots = JSON.parse(fs.readFileSync(CWD + '/data/roots.json', 'utf8'));
const fields = [...new Set(roots.map(r => r.field).filter(Boolean))].sort();

// 拆解 "emotion2" → base=emotion, suffix=2；"everyday2a" → base=everyday2a? 需先试长前缀
const keys = Object.keys(PREFIX).sort((a, b) => b.length - a.length);
function toZh(field) {
  if (MAIN[field]) return MAIN[field];
  for (const k of keys) {
    if (field === k) return PREFIX[k];
    if (field.startsWith(k)) {
      const rest = field.slice(k.length);
      // rest 形如 "2" / "2a" / "0_0" / "3b"
      if (/^\d+(_\d+)?[a-z]?$/.test(rest)) {
        const zh = PREFIX[k];
        // 层级标记：2→次类，3→三类，_0→基础，_1→一级
        let tag = '';
        const m = rest.match(/^(\d+)(_(\d+))?([a-z])?$/);
        if (m) {
          const n = Number(m[1]);
          if (n === 0) tag = '·基';
          else if (n === 1) tag = '';
          else if (n === 2) tag = '·次';
          else if (n === 3) tag = '·三';
          else tag = '·' + n;
          if (m[4]) tag += m[4];
          if (m[3] !== undefined) tag += '·' + m[3];
        }
        return zh + tag;
      }
    }
  }
  return field; // 无映射则保留原名并标记
}

const map = {};
const unmapped = [];
for (const f of fields) {
  const zh = toZh(f);
  map[f] = zh;
  if (zh === f && !MAIN[f]) unmapped.push(f);
}

const out = {
  format: 'diwen-field-zh/1',
  language: 'zh',
  note: '英文场名 → 中文原生场名。英文原名保留在 alignment 层作跨语言参考，不参与接地',
  totalFields: fields.length,
  unmapped: unmapped.length,
  map
};
fs.writeFileSync(CWD + '/data/field-zh-map.json', JSON.stringify(out, null, 1), 'utf8');

console.log('场总数:', fields.length, '| 已映射:', fields.length - unmapped.length, '| 未映射:', unmapped.length);
if (unmapped.length) console.log('未映射:', unmapped.join(', '));
console.log('\n前 30 映射示例:');
for (const f of fields.slice(0, 30)) console.log('  ' + f.padEnd(18) + ' → ' + map[f]);
