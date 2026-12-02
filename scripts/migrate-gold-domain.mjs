// migrate-gold-domain.mjs — 金标数据 domain 值中文化
import fs from 'node:fs';
import crypto from 'node:crypto';
const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';
const fmap = JSON.parse(fs.readFileSync(CWD + '/data/field-zh-map.json', 'utf8')).map;
const BACKUP = CWD + '/tmp/mimo-p1-work/backup';

const FILES = ['mapping-eval.json', 'mapping-holdout.json', 'zh-sense-gold-draft.json', 'zh-sense-gold-holdout.json'];

for (const f of FILES) {
  const p = CWD + '/data/' + f;
  const raw = fs.readFileSync(p);
  const sha = crypto.createHash('sha256').update(raw).digest('hex');
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(`${BACKUP}/${f}.pre-domain-zh-${ts}.sha256`, sha);

  const j = JSON.parse(raw.toString());
  const arr = Array.isArray(j) ? j : (j.entries || j.cases || j.items || []);
  let changed = 0;
  const unmapped = new Set();
  for (const x of arr) {
    if (!x || typeof x.domain !== 'string') continue;
    const zh = fmap[x.domain];
    if (zh) { x.domain = zh; changed++; }
    else unmapped.add(x.domain);
  }
  fs.writeFileSync(p, JSON.stringify(j, null, 1), 'utf8');
  console.log(`${f}: 迁移 ${changed} 条${unmapped.size ? '  未映射: ' + [...unmapped].join(',') : ''}`);
}
