// server-entry.mjs —— 发布包内的服务入口（会被 esbuild 打包成 dist/serve.mjs）
// 由外层 serve.mjs 先加载 env.cjs（解密数据、设 DIWEN_DATA_DIR），再执行到这里。
import { startServer } from './server.mjs';

const argv = process.argv.slice(2);
const argOf = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};

const port = Number(argOf('--port', 7788));
const host = argOf('--host', '127.0.0.1');

const { url } = await startServer({ port, host });
console.log(`迪文字义服务已启动: ${url}`);
console.log('  GET /health   /stats   /char/<汉字>   /find?class=...');
console.log('  Ctrl+C 停止');

await new Promise((resolve) => {
  process.on('SIGINT', () => {
    console.log('\n已停止');
    resolve();
  });
});
process.exit(0);
