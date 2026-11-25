// keygen.mjs — 生成 Ed25519 许可签名密钥对 + 内容密钥 CEK（只跑一次，产物放私人仓 licenses/）
// 用法: node scripts/lic/keygen.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { b64, sha256 } from './common.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIC = path.join(ROOT, 'licenses');
fs.mkdirSync(LIC, { recursive: true });
const privPath = path.join(LIC, '_master.ed25519.pem');
const pubPath = path.join(LIC, '_master.ed25519.pub.pem');
const cekPath = path.join(LIC, '_content-key.json');
const force = process.argv.includes('--force');
if (fs.existsSync(privPath) && !force) { console.log('已存在密钥，若确需重建请加 --force（会使已发许可失效）'); process.exit(0); }
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
const cek = crypto.randomBytes(32);
const kid = sha256(cek).slice(0, 16);
fs.writeFileSync(privPath, privPem, { mode: 0o600 });
fs.writeFileSync(pubPath, pubPem);
fs.writeFileSync(cekPath, JSON.stringify({ kid, cek: b64(cek), note: '内容密钥；仅存私人仓。轮换后需重建 data.enc 并重发许可' }, null, 1) + '\n', { mode: 0o600 });
console.log('已生成:');
console.log('  私钥 ' + path.relative(ROOT, privPath) + '（务必只留在私人仓）');
console.log('  公钥 ' + path.relative(ROOT, pubPath));
console.log('  CEK  ' + path.relative(ROOT, cekPath) + '  kid=' + kid);
console.log('\n公钥（需内联进 dsh-diwen 的 env.cjs 供运行期验签）：');
console.log(pubPem);
