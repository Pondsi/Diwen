// 数据目录解析：默认仓库 data/；open-core 打包时由 loader 设 DIWEN_DATA_DIR 指向解密目录。
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = dirname(fileURLToPath(import.meta.url));
export function dataDir() {
  return process.env.DIWEN_DATA_DIR || join(__dirname, '..', 'data');
}