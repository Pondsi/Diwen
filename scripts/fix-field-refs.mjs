// fix-field-refs.mjs — 修复迁移后的场名引用
import fs from 'node:fs';
const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';

// 1. grounding-report: field_zh -> field
{
  const p = CWD + '/scripts/grounding-report.mjs';
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = s.replace("const f = r.field_zh || '(未映射)';", "const f = r.field || '(未映射)';");
  if (s !== before) { fs.writeFileSync(p, s); console.log('✓ grounding-report.mjs'); }
  else console.log('· grounding-report.mjs 无需改动');
}

// 2. pollution-check: FUNC_FIELD 英文正则 -> 中文
{
  const p = CWD + '/scripts/qa/pollution-check.mjs';
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = s.replace(
    /const FUNC_FIELD = \/\^\(corePron\|quantity\|time\\d\?\|time3\|space\\d\?\|number\)\/;/,
    'const FUNC_FIELD = /^(核心代词|数量|时间|空间|数词)/;'
  );
  if (s !== before) { fs.writeFileSync(p, s); console.log('✓ pollution-check.mjs FUNC_FIELD'); }
  else console.log('· pollution-check.mjs 无需改动');
}

// 3. curate-local: FIELDS + 提示词 中文化
{
  const p = CWD + '/scripts/qa/fullcoverage/curate-local.mjs';
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = s.replace(
    /const FIELDS = new Set\(\[[^\]]*\]\);/,
    "const FIELDS = new Set(['饮食','运输','情感','技术','身体','自然','社会','健康','教育','商贸','城邑','传媒','言语','感知','时间','空间','数量','评价','治理','公务','日常','家庭','动物','植物','抽象']);"
  );
  s = s.replace(
    /'field：给每个词一个语义场标签[^']*'/,
    "'field：给每个词一个语义场标签，只能取：饮食/运输/情感/技术/身体/自然/社会/健康/教育/商贸/城邑/传媒/言语/感知/时间/空间/数量/评价/治理/公务/日常/家庭/动物/植物/抽象（拿不准填 抽象）。'"
  );
  if (s !== before) { fs.writeFileSync(p, s); console.log('✓ curate-local.mjs FIELDS'); }
  else console.log('· curate-local.mjs 无需改动');
}

// 4. field-consensus FIELD_MAP: 中文直通
{
  const p = CWD + '/scripts/qa/fullcoverage/field-consensus.mjs';
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  const MAP_ZH = "const FIELD_MAP = { 技术:'技术', 饮食:'饮食·2', 情感:'情感', 社会:'社会', 身体:'健康', 健康:'健康', 自然:'空间', 抽象:'抽象·2', 教育:'教育', 商贸:'商贸', 运输:'城邑', 城邑:'城邑', 传媒:'传媒', 言语:'言语', 感知:'感知', 时间:'时间', 空间:'空间', 数量:'数量', 评价:'评价', 治理:'治理', 公务:'公务', 日常:'日常', 家庭:'社会', 动物:'动物', 植物:'植物' };";
  s = s.replace(/const FIELD_MAP = \{[^}]*\};/, MAP_ZH);
  if (s !== before) { fs.writeFileSync(p, s); console.log('✓ field-consensus.mjs FIELD_MAP'); }
  else console.log('· field-consensus.mjs 无需改动');
}

// 5. tests/run-all.js: abstract1 引用 -> 中文抽象场（当前数据无该场，显示 0 即可）
{
  const p = CWD + '/tests/run-all.js';
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = s.replace(/lex\.byField\.get\('abstract1'\)/g, "lex.byField.get('抽象·2')");
  if (s !== before) { fs.writeFileSync(p, s); console.log('✓ tests/run-all.js abstract 场引用'); }
  else console.log('· tests/run-all.js 无需改动');
}
