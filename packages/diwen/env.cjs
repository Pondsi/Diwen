const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const MASK = Buffer.from('24x5ohwpVnh/7ItfYukE4XB4kAxteuNXjwN0Ud6yz9I=', 'base64');
const MASKED = Buffer.from('EGC+cj9OQY0PMV5IVv28BzV7DhkwadVRCCVWKOhfav0=', 'base64');
const key = Buffer.from(MASKED.map((b, i) => b ^ MASK[i]));
const enc = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'dist', 'data.enc'))).toString('utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diwen-data-'));
for (const [rel, o] of Object.entries(enc)) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(o.iv, 'base64'));
  d.setAuthTag(Buffer.from(o.tag, 'base64'));
  const ct = Buffer.concat([d.update(Buffer.from(o.ct, 'base64')), d.final()]);
  const pt = o.pack === 'gzip' ? zlib.gunzipSync(ct) : ct;
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, pt);
}
process.env.DIWEN_DATA_DIR = dir;
