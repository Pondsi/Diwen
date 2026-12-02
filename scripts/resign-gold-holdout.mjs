// resign-gold-holdout.mjs — 域值迁移后重算冻结签名
import fs from 'node:fs';
import { holdoutSignature } from './qa/gold-holdout.mjs';

const CWD = 'C:/Users/p/.openclaw/workspace-cloud/tmp/Diwen';

for (const f of ['zh-sense-gold-holdout.json', 'zh-sense-gold-draft.json']) {
  const p = CWD + '/data/' + f;
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!Array.isArray(j.entries)) { console.log(f, '无 entries，跳过'); continue; }
  if (j.signature !== undefined) {
    const old = j.signature;
    j.signature = holdoutSignature(j.entries);
    fs.writeFileSync(p, JSON.stringify(j, null, 1), 'utf8');
    console.log(`${f}: 签名重算 ${String(old).slice(0, 12)}… → ${j.signature.slice(0, 12)}…`);
  } else {
    console.log(`${f}: 无 signature 字段（frozen=${j.frozen}）`);
  }
}
