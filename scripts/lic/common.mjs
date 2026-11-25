// common.mjs — 许可体系共用逻辑（仅签发侧使用；运行时逻辑内联在 env.cjs，零依赖）
import crypto from 'node:crypto';
import fs from 'node:fs';

export const SCRYPT = { N: 32768, r: 8, p: 1 };
export const b64 = (b) => Buffer.from(b).toString('base64');
export const unb64 = (s) => Buffer.from(s, 'base64');
export const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

export function deriveKEK(passphrase, salt, machine, params = SCRYPT) {
  const material = machine ? `${passphrase}\u0000${machine}` : passphrase;
  return crypto.scryptSync(material, salt, 32, { N: params.N, r: params.r, p: params.p, maxmem: 256 * 1024 * 1024 });
}

export function sealCEK(cek, kek) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', kek, iv);
  const ct = Buffer.concat([c.update(cek), c.final()]);
  return { iv: b64(iv), tag: b64(c.getAuthTag()), ct: b64(ct) };
}

export function openCEK(wrapped, kek) {
  const d = crypto.createDecipheriv('aes-256-gcm', kek, unb64(wrapped.iv));
  d.setAuthTag(unb64(wrapped.tag));
  return Buffer.concat([d.update(unb64(wrapped.ct)), d.final()]);
}

// 许可规范化（签名对象）：去掉 sig，键排序后 JSON
export function canonical(obj) {
  const clone = {};
  for (const k of Object.keys(obj).sort()) if (k !== 'sig') clone[k] = obj[k];
  return Buffer.from(JSON.stringify(clone), 'utf8');
}

export function signLicense(lic, privPem) {
  const sig = crypto.sign(null, canonical(lic), crypto.createPrivateKey(privPem));
  return { ...lic, sig: b64(sig) };
}

export function verifyLicense(lic, pubPem) {
  try {
    return crypto.verify(null, canonical(lic), crypto.createPublicKey(pubPem), unb64(lic.sig));
  } catch {
    return false;
  }
}

export function machineFingerprint() {
  const os = require('node:os');
  const nets = os.networkInterfaces();
  const macs = Object.values(nets).flat().filter((n) => n && !n.internal && n.mac && n.mac !== '00:00:00:00:00:00').map((n) => n.mac).sort();
  const parts = [os.hostname(), os.platform(), os.arch(), os.cpus()?.[0]?.model || '', String(Math.round(os.totalmem() / 1073741824)), macs[0] || ''];
  return sha256(parts.join('|')).slice(0, 32);
}

export function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
