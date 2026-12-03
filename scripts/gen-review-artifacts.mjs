// gen-review-artifacts.mjs —— 生成外部专家复核所需的两份材料
//   1) docs/review/radical-class-worksheet.md  214 部首义类复核工作表（可打印勾选）
//   2) tmp/mimo-p1-work/out/target-chars.tsv   授权谈判用目标字表
import fs from 'node:fs';
import path from 'node:path';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const rsc = JSON.parse(fs.readFileSync(CWD + '/data/radical-semantic-class.json', 'utf8'));
const ext = JSON.parse(fs.readFileSync(CWD + '/data/l0-zh-meanings-ext.json', 'utf8'));
const main = JSON.parse(fs.readFileSync(CWD + '/data/l0-zh-meanings.json', 'utf8'));
const GAP = new Set(['tier2b-structural', 'kangxi-pron-only']);

// ── 1. 复核工作表 ──
const rows = Object.entries(rsc.radicals)
  .map(([rad, v]) => ({ rad, ...v }))
  .sort((a, b) => b.count - a.count);

const byClass = new Map();
for (const r of rows) {
  if (!byClass.has(r.class)) byClass.set(r.class, []);
  byClass.get(r.class).push(r);
}

let md = `# 康熙 214 部首义类复核工作表

> 生成时间：${new Date().toISOString().slice(0, 19)}Z
> 待复核文件：\`data/radical-semantic-class.json\`（CC0-1.0，214 行）
> 用途：请语言学/文字学方向的审阅人逐行确认「部首 → 义类」是否成立。

## 审阅须知

1. 本表 214 行，按扩展区字数降序排列，**预计 45–60 分钟可完成**。
2. 只需看「部首 / 现定义类 / 部首本义」三列是否自洽。
3. 若认为归类不当，在「复核」列填建议类名；若认同，填 ✓。
4. 义类共 17 个，定义如下表。**类目本身是否合理也欢迎质疑**。
5. 这张表直接决定扩展区义类档的 78.30% 一致率能否对外使用，是当前最高优先级的复核项。

## 义类清单

| 义类 | 含义 |
|---|---|
| 人体·形躯 | 身体部位与人的实体 |
| 人体·动作 | 人的动作、行走、站止 |
| 心理·情志 | 心理与情绪 |
| 言语·声音 | 说话、声音、语气 |
| 感知·视听 | 看、听、察觉 |
| 饮食·气味 | 食物、味道、气味 |
| 服饰·纺织 | 衣、巾、丝麻 |
| 器物·工具 | 器具、武器、车船、钱财、器皿 |
| 建筑·居所 | 房舍、门户、围合 |
| 自然·天象 | 日月、风雨、时辰 |
| 自然·地理 | 土地、山石、田邑、盐泽 |
| 自然·水火 | 水、火、气、冰 |
| 植物 | 草木、竹、禾谷、瓜蔬 |
| 动物 | 家畜、野兽、虫鱼、鸟、龙龟 |
| 数量·度量 | 数字、长度容量 |
| 颜色 | 诸色 |
| 抽象·其他 | 与具体物象无直接关系的记号、状态、抽象 |

`;

for (const [cls, list] of [...byClass.entries()].sort((a, b) => b[1].length - a[1].length)) {
  md += `\n## ${cls}（${list.length} 个部首，扩展区 ${list.reduce((s, r) => s + r.count, 0)} 字）\n\n`;
  md += `| 部首 | 扩展区字数 | 部首本义（摘） | 复核 |\n|---|---:|---|---|\n`;
  for (const r of list) {
    const m = String(r.radicalMeaning || '—').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 46);
    md += `| ${r.rad} | ${r.count} | ${m} | |\n`;
  }
}

const outDir = path.join(CWD, 'docs/review');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'radical-class-worksheet.md'), md, 'utf8');
console.log(`工作表: docs/review/radical-class-worksheet.md  ${(md.length / 1024).toFixed(0)} KB, ${rows.length} 行`);

// ── 2. 目标字表（授权谈判用）──
const gapChars = ext.chars.filter(c => GAP.has(c.source));
const tsv = ['字\t码位\t部首\t笔画\t读音\t义类']
  .concat(gapChars.map(c => [c.char, c.cp, c.radicalZh || '', c.strokes || '', c.pinyin || '', c.semanticClass?.class || ''].join('\t')))
  .join('\n');
const outT = path.join(CWD, 'tmp/mimo-p1-work/out');
fs.mkdirSync(outT, { recursive: true });
fs.writeFileSync(path.join(outT, 'target-chars.tsv'), tsv, 'utf8');
console.log(`目标字表: tmp/mimo-p1-work/out/target-chars.tsv  ${gapChars.length} 行`);

// ── 3. 复核用统计 ──
const mainGap = main.chars.filter(c => GAP.has(c.source)).length;
console.log(`\n复核材料摘要:`);
console.log(`  义类 ${byClass.size} 个，部首 ${rows.length} 个`);
console.log(`  义阙字 主表 ${mainGap} + 扩展 ${gapChars.length} = ${mainGap + gapChars.length}`);
console.log(`  授权谈判目标字 ${gapChars.length} 个（扩展区）`);
