// 监督/长跑脚本的间隔参数解析：纯数字 >180 视为毫秒（兼容 600000），≤180 视为分钟；后缀 s/m/h 显式指定。
// 独立成模块是为了能被机械断言覆盖——曾把 interval 当分钟传 10，实际按 10ms 空转，十几分钟耗尽一批监督周期。
export function parseInterval(raw, dflt = '600000') {
  const s = String(raw == null || raw === '' ? dflt : raw).trim();
  const m = /^(\d+(?:\.\d+)?)(s|m|h)?$/.exec(s);
  if (!m) throw new Error('无效 interval: ' + s);
  const n = Number(m[1]);
  if (m[2]) return n * { s: 1000, m: 60000, h: 3600000 }[m[2]];
  return n <= 180 ? n * 60000 : n;
}
