// 流式解析顶层 JSON 数组：逐元素产出，不整体载入文档。
// 按原始字节扫描（UTF-8 安全：结构字节 " { } [ ] 不会出现在多字节序列内部），
// 任一时刻只物化一个元素字符串。来自 tmp/mimo-p1-work/json-array-stream.mjs（T76）。
import fs from 'node:fs';

const QUOTE = 0x22, BACKSLASH = 0x5c, LBRACE = 0x7b, RBRACE = 0x7d, LBRACK = 0x5b, RBRACK = 0x5d;

export async function* parseJsonArrayStream(filePath, highWaterMark = 1 << 20) {
  const stream = fs.createReadStream(filePath, { highWaterMark });
  let depth = 0;
  let inString = false;
  let escape = false;
  let startInfo = null;
  let parts = [];

  for await (const chunk of stream) {
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (escape) { escape = false; continue; }
      if (inString) {
        if (c === BACKSLASH) escape = true;
        else if (c === QUOTE) inString = false;
        continue;
      }
      if (c === QUOTE) { inString = true; continue; }
      if (c === LBRACE || c === LBRACK) {
        if (depth === 1 && !startInfo) startInfo = { chunk, i };
        depth++;
      } else if (c === RBRACE || c === RBRACK) {
        depth--;
        if (depth === 1 && startInfo) {
          let text;
          if (startInfo.chunk === chunk) {
            text = chunk.subarray(startInfo.i, i + 1).toString('utf8');
          } else {
            const pieces = [startInfo.chunk.subarray(startInfo.i), ...parts, chunk.subarray(0, i + 1)];
            text = Buffer.concat(pieces).toString('utf8');
          }
          yield JSON.parse(text);
          startInfo = null;
          parts = [];
        }
      }
    }
    if (startInfo && chunk !== startInfo.chunk) parts.push(chunk);
  }
}

// 峰值 RSS/heap 采样器；在同步大内存动作（如 JSON.parse）后调用 .sample()。
export function createMemMonitor(intervalMs = 20) {
  const peak = { rss: 0, heapTotal: 0, heapUsed: 0, external: 0 };
  const sample = () => {
    const m = process.memoryUsage();
    if (m.rss > peak.rss) peak.rss = m.rss;
    if (m.heapTotal > peak.heapTotal) peak.heapTotal = m.heapTotal;
    if (m.heapUsed > peak.heapUsed) peak.heapUsed = m.heapUsed;
    if (m.external > peak.external) peak.external = m.external;
    return m;
  };
  const timer = setInterval(sample, intervalMs);
  timer.unref();
  return {
    sample,
    stop() { clearInterval(timer); sample(); return { ...peak }; },
    get peak() { return { ...peak }; },
  };
}

export function mb(bytes) {
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}
