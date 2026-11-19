// 义项键归一化（候选外一律 null，不发明；聚合模型输出可能带拼音后缀/括注须归一）。
export function normalizeKey(raw, senses) {
  if (raw == null) return null;
  const ks = senses.map((s) => s.sense_key);
  const s = String(raw).trim();
  if (ks.includes(s)) return s;
  const stripped = s.split(/[\s(（\[，,：:]/)[0];
  if (ks.includes(stripped)) return stripped;
  const hit = ks.find((k) => s.startsWith(k + ' ') || s.startsWith(k + '(') || s.startsWith(k + '（'));
  if (hit) return hit;
  if (/^(null|none|__none__|无|无概念|verbatim)$/i.test(s)) return null;
  return null;
}
