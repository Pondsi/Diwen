// make-license.mjs — 签发离线许可证（只跑在控制方机器；产物与台账放私人仓 licenses/）
// 用法:
//   node scripts/lic/make-license.mjs --licensee="客户A" [--mode=machine|pass] [--machine=<指纹>] [--pass=<口令>] [--days=365] [--note=""]
//   机器绑定模式下，客户先用 `npx diwen-fingerprint` 生成指纹并发给你。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SCRYPT, b64, deriveKEK, sealCEK, signLicense, sha256 } from './common.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIC = path.join(ROOT, 'licenses');
const argOf = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const licensee = argOf('licensee', '');
if (!licensee) { console.error('必须指定 --licensee="客户名"'); process.exit(1); }
const mode = argOf('mode', 'pass');
const machine = argOf('machine', '');
if (mode === 'machine' && !machine) { console.error('mode=machine 时必须提供客户机器指纹 --machine='); process.exit(1); }
const days = parseInt(argOf('days', '365'), 10);
const note = argOf('note', '');
const cekInfo = JSON.parse(fs.readFileSync(path.join(LIC, '_content-key.json'), 'utf8'));
const cek = Buffer.from(cekInfo.cek, 'base64');
const privPem = fs.readFileSync(path.join(LIC, '_master.ed25519.pem'), 'utf8');
// 口令：未给出则生成（交客户保管；台账不存明文）
const passphrase = argOf('pass', '') || crypto.randomBytes(12).toString('base64url');
const salt = crypto.randomBytes(16);
const kek = deriveKEK(passphrase, salt, mode === 'machine' ? machine : '');
const wrapped = sealCEK(cek, kek);
const issuedAt = new Date().toISOString();
const expires = new Date(Date.now() + days * 86400000).toISOString();
const licId = 'DW-' + crypto.randomBytes(4).toString('hex').toUpperCase();
const watermark = crypto.createHash('sha256').update(licId + licensee).digest('hex').slice(0, 12);
const lic = {
  v: 1,
  id: licId,
  kid: cekInfo.kid,
  licensee,
  mode,
  machine: mode === 'machine' ? machine : '',
  issuedAt,
  expires,
  salt: b64(salt),
  scrypt: SCRYPT,
  wrapped,
  watermark,
  note,
};
const signed = signLicense(lic, privPem);
fs.mkdirSync(path.join(LIC, 'issued'), { recursive: true });
const slug = licensee.replace(/[^\w\u4e00-\u9fa5-]+/g, '_').slice(0, 24);
const file = path.join(LIC, 'issued', `${slug}-${licId}.lic`);
fs.writeFileSync(file, JSON.stringify(signed, null, 1) + '\n');
// 台账（不存口令明文，只存其 sha256 前 12 位便于核对）
const regPath = path.join(LIC, 'REGISTRY.md');
if (!fs.existsSync(regPath)) fs.writeFileSync(regPath, '# 许可台账（私人仓，不随包分发）\n\n| 许可ID | 客户 | kid | 模式 | 机器指纹 | 签发日 | 到期 | 水印 | 口令指纹 | 文件 |\n|---|---|---|---|---|---|---|---|---|---|\n');
const row = `| ${licId} | ${licensee} | ${lic.kid} | ${mode} | ${machine || '-'} | ${issuedAt.slice(0, 10)} | ${expires.slice(0, 10)} | ${watermark} | ${sha256(passphrase).slice(0, 12)} | issued/${path.basename(file)} |\n`;
fs.appendFileSync(regPath, row);
console.log('许可已签发：' + path.relative(ROOT, file));
console.log('  客户口令（仅本次输出，请另行安全交付）: ' + passphrase);
console.log('  许可ID ' + licId + ' | kid ' + lic.kid + ' | 模式 ' + mode + ' | 到期 ' + expires.slice(0, 10) + ' | 水印 ' + watermark);
console.log('客户使用方式：把 .lic 放到项目根目录命名为 diwen.lic，并设置环境变量 DIWEN_LICENSE_KEY=<口令>');
