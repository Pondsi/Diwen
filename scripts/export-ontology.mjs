// 导出 YAML 词典与 OWL 本体原型：npm run ontology

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadLexicon } from '../src/lexicon/index.js';
import { toYaml, toOwl } from '../src/lexicon/export.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const lex = loadLexicon();
fs.writeFileSync(join(ROOT, 'data', 'roots.yaml'), toYaml(lex.roots), 'utf8');
fs.writeFileSync(join(ROOT, 'data', 'diwen-ontology.owl'), toOwl(lex.roots), 'utf8');
console.log('exported roots=' + lex.roots.length);
