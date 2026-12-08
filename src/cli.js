#!/usr/bin/env node
// 迪文命令行入口
// 用法：node src/cli.js <command> [args]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, resolve as resolvePath } from 'node:path';
import { validateDocument } from './schema/index.js';
import { loadLexicon } from './lexicon/index.js';
import { PRIVATE_ID_MIN, privateLexiconPath, loadPrivateRoots, freeCoordinates, privateTemplate } from './lexicon/private.js';
import { exportPrivatePackage, writePrivatePackage, readPrivatePackage, validatePrivatePackage, importPrivatePackage, uninstallPrivatePackage, listPrivatePackages, resolvePrivateDir } from './lexicon/private-package.js';
import { nextPrivateVersion } from './lexicon/private-package.js';
import { checkTypes, resolveFrame } from './validate/l2.js';
import { S3A_GLYPHS, S3B_MARKERS, glyphToAscii, verifyConstraints } from './glyph/primitives.js';
import { renderCells, renderDocument, decodeCells, decodeDocument, flattenDocument, toSVG, toAscii } from './render/index.js';
import { parseOuterSvg, decodeOuter, encodeOuter, renderOuterSpec, verifyGrounding, FORCE_LEVELS } from './render/outer.js';
import { encode, decode, compareToJson, GcfSession } from './codec/gcf.js';
import { loadFrames, frameStats, matchFrame } from './frames/index.js';
import { DIWEN_VERSION } from './core/constants.js';
import { listJsonFiles, runBatch, formatBatchTable, docDiff, snapshotDir, diffSnapshots, summarizeChanges, isEmptyChanges } from './cli-tools.js';
import { KnowledgeBase, evaluateSpec, formatGuardReport } from './kb/index.js';
import { evaluateMapping, formatMappingReport } from './mapping/index.js';
import { mapChinese, describeConcept, fillContractToDoc } from './mapping/pipeline.js';
import { describeChar, findChars, groupChars, GROUP_AXES, SAMPLE_MAX, SORT_KEYS } from './grounding.mjs';
import { slimFindChar, serializeRows, EXPORT_FORMATS, FIND_ROW_KEYS, FIND_COLUMNS, projectRows } from './find-view.mjs';
import { mapChineseNoise } from './mapping/noise-gate.js';
import { auditSchemaKeywords } from './gcd/index.js';
import { runPerfSuite, formatPerfReport } from './bench/perf.js';
import { slotAccuracy, ROBUST_SLOTS } from './glyph/robustness.js';
import { SCHEMA } from './schema/index.js';

function usage() {
  return `迪文 CLI v${DIWEN_VERSION}

用法:
  node src/cli.js validate <doc.json>          机器层 Schema + L2 类型校验
  node src/cli.js render   <doc.json> [-o f] [--cells c.json] [--columns N | --width PX] [--ascii]
                                                JSON → 9 格（默认输出 SVG；支持多词版面，--width 自动换行）
  node src/cli.js decode   <cells.json>        9 格点阵 → JSON（支持单词 3×3 与多词文档）
  node src/cli.js gcf-encode <doc.json>        JSON → GCF1
  node src/cli.js gcf-decode <file.gcf>        GCF1 → JSON
  node src/cli.js lexicon                      词根词典统计
  node src/cli.js frames                       框架统计 / 触发词匹配
  node src/cli.js glyphs [s3a|s3b]             图案库自检与预览
  node src/cli.js kb <kb.json> <query> [--limit N]
                                                混合知识库：三态门控 + 双路并行检索
  node src/cli.js kb-eval <spec.json>          知识库门控评测（混淆矩阵 / 逐态指标）
  node src/cli.js demo                         生成演示文件 demo-diwen.svg
  node src/cli.js batch <dir> [-o outDir] [--no-recursive]
                                                目录批量校验+渲染（写 SVG 到 outDir）
  node src/cli.js diff  <a.json> <b.json>      两版文档差异（字段级 + 词级增删改）
  node src/cli.js watch <dir> [--cycles N] [--interval MS]
                                                目录监视（mtime+size 轮询，变更即重渲染）
  node src/cli.js mapping-eval <cases.json> [--lang zh|legacy] [--out report.md]
                                                显式中文预测；历史gold兼容，非独立中文验收
  node src/cli.js map <text|--file f> [--model auto|deterministic|off] [--provider p] [--noise] [--svg out.svg] [--json]
                                                中文文本 → 迪文§5填空契约（模型理解→填空，机械保规范；公理②）
  node src/cli.js concept <id> [--svg out.svg]  迪文概念 → 中文唯一释义 + 可选渲染（公理①）
  node src/cli.js char <汉字>                   单字档案：字义/字形/接地/康熙与汉语大字典页码（义阙照实标）
  node src/cli.js serve [--port N] [--host h]
                                                启动字义 HTTP 服务（默认 127.0.0.1:7788）
  node src/cli.js find [筛选] [--limit N] [--offset N] [--format F] [--out f]
                                                按义类/部首/声旁/构形/六书检索
      --class <义类>  --radical <部首>  --phonetic <声旁字>  --from <部首>
      --liushu <形声|会意|象形>  --liushu-source <shuowen-marker|structural-rule>
      --gap（只看义阙） --meaning（只看有释义） --scope <main|ext|all>
      --format table|tsv|csv|jsonl|json   导出格式（默认 table；csv 默认带 BOM 利于 Excel，--no-bom 关掉）
      --out <file>                        写文件；非 table 格式不给 --limit 时导出全部命中
  node src/cli.js private template [-o f]      生成私有迪文模板（用户自定义概念，id≥699051）
  node src/cli.js private free-coords [N]      列出空闲字形坐标（供私有概念挑选 s3a,s3b）
  node src/cli.js private validate [path]      校验私有迪文文件（id 分区/坐标碰撞/ schema）
  node src/cli.js private list                 列出已加载私有概念（需设 DIWEN_PRIVATE_LEXICON）
  node src/cli.js private export [-o f] [--zip]   导出私有包（概念 id≥699051；作者缺省 Pondsi，名字≤64，版本≤99.99.99）
  node src/cli.js private import <pkg> [--dry]    导入私有包（整包拒非法、幂等、完美卸载）
  node src/cli.js private uninstall <ns> [--dry]  卸载私有包（基础零丢失）
  node src/cli.js private version-next <x.y.z>   下一版本（99.99.99 → 00.00.01 循环）
  node src/cli.js selftest                     运行核心自检
`;
}

/**
 * 读文本：兼容 UTF-8 / UTF-8 BOM / UTF-16LE / UTF-16BE（Windows 重定向常见）。
 * @param {string} path 文件路径
 * @returns {string} 已去 BOM 的文本
 */
function readText(path) {
  const buf = readFileSync(path);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

function readJson(path) {
  const text = readText(path);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${path} 不是合法 JSON：${e.message}`);
  }
}

function argOf(argv, flag) {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : null;
}

export async function run(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  switch (cmd) {
    case 'validate': {
      if (!rest[0]) throw new Error('缺少文件参数');
      const doc = readJson(rest[0]);
      const schema = validateDocument(doc);
      const lex = loadLexicon();
      const frames = loadFrames().frames;
      const l2 = Array.isArray(doc?.words)
        ? checkTypes(doc.words, { lexicon: lex, frames })
        : { ok: false, violations: [{ layer: 'L2', type: 'BAD_DOCUMENT', message: 'words 必须是数组' }], resolved: [] };
      const ok = schema.valid && l2.ok;
      console.log(`Schema: ${schema.valid ? '通过' : '失败'}`);
      schema.errors.forEach((e) => console.log(`  - ${typeof e === 'string' ? e : JSON.stringify(e)}`));
      console.log(`L2 类型: ${l2.ok ? '通过' : '失败'}`);
      l2.violations.forEach((e) => console.log(`  - ${e.type}${e.message ? ` ${e.message}` : ''} ${JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => !['layer', 'type', 'message'].includes(k))))}`));
      return ok ? 0 : 1;
    }

    case 'render': {
      if (!rest[0]) throw new Error('缺少文件参数');
      const doc = readJson(rest[0]);
      const ascii = rest.includes('--ascii');
      const out = argOf(rest, '-o');
      const cellsOut = argOf(rest, '--cells');
      const columns = argOf(rest, '--columns');
      const widthArg = argOf(rest, '--width');
      const opts = { title: basename(rest[0]) };
      if (columns) {
        const n = Number(columns);
        if (!Number.isInteger(n) || n < 1) throw new Error('--columns 需要正整数');
        opts.columns = n;
      }
      if (columns && widthArg) throw new Error('--columns 与 --width 互斥');
      if (widthArg) {
        const w = Number(widthArg);
        if (!Number.isFinite(w) || w <= 0) throw new Error('--width 需要正数');
        opts.maxWidth = w;
      }
      const rendered = renderDocument(doc, opts);
      if (cellsOut) {
        writeFileSync(cellsOut, `${JSON.stringify(flattenDocument(rendered))}\n`, 'utf8');
        console.log(`已写入 ${cellsOut}（${rendered.words.length} 词，${rendered.layout.columns} 列 × ${rendered.layout.rows} 行）`);
      }
      if (ascii) {
        console.log(toAscii(doc));
        return 0;
      }
      const svg = toSVG(doc, opts);
      if (out) {
        writeFileSync(out, svg, 'utf8');
        console.log(`已写入 ${out}（${svg.length} 字节，${rendered.words.length} 词）`);
      } else if (!cellsOut) {
        process.stdout.write(svg);
      }
      return 0;
    }

    case 'decode': {
      if (!rest[0]) throw new Error('缺少文件参数');
      const payload = readJson(rest[0]);
      // 单词 3×3 走 decodeCells；文档级 {words:[...]} / flattenDocument 产物走 decodeDocument
      const isSingle = Array.isArray(payload) || (payload && Array.isArray(payload.cells));
      const res = isSingle ? decodeCells(payload) : decodeDocument(payload);
      console.log(JSON.stringify(res, null, 2));
      if (!isSingle && res.ok) {
        const { words, pragmatics } = res;
        console.log(`\n文档: ${words.length} 词`);
        const doc = { reasoning: payload?.reasoning ?? '', words };
        if (pragmatics) doc.pragmatics = pragmatics;
        console.log(JSON.stringify(doc, null, 2));
        if (pragmatics) console.log(`\n外环语用已恢复: ${JSON.stringify(pragmatics)}`);
        const confs = words.filter((w) => w.confidence).length;
        const grounds = words.filter((w) => w.grounding_id).length;
        if (confs || grounds) console.log(`外环字段回填: confidence ${confs} 词, grounding_id ${grounds} 词`);
      }
      return res.ok ? 0 : 1;
    }

    case 'gcf-encode': {
      if (!rest[0]) throw new Error('缺少文件参数');
      const doc = readJson(rest[0]);
      const enc = encode(doc, new GcfSession());
      const outFile = argOf(rest, '-o');
      if (outFile) {
        writeFileSync(outFile, `${enc.text}\n`, 'utf8');
        const cmp0 = compareToJson(doc, new GcfSession());
        console.log(`已写入 ${outFile}（GCF ${cmp0.gcfChars} 字符）`);
        return 0;
      }
      process.stdout.write(`${enc.text}\n`);
      const cmp = compareToJson(doc, new GcfSession());
      console.error(`# JSON ${cmp.jsonChars} 字符 / ${cmp.jsonTokens} tokens → GCF ${cmp.gcfChars} 字符 / ${cmp.gcfTokens} tokens（省 ${(cmp.savedRatio * 100).toFixed(1)}%）`);
      return 0;
    }

    case 'gcf-decode': {
      if (!rest[0]) throw new Error('缺少文件参数');
      const text = readText(rest[0]);
      const value = decode(text, new GcfSession());
      console.log(JSON.stringify(value, null, 2));
      return 0;
    }

    case 'lexicon': {
      const lex = loadLexicon();
      console.log(`词根: ${lex.size} 条，语义场: ${lex.fields().join(', ')}`);
      for (const field of lex.fields()) {
        const list = lex.byField.get(field);
        console.log(`  ${field}: ${list.length} 条 (${list.map((r) => r.lemma_zh).join('、')})`);
      }
      return 0;
    }

    case 'frames': {
      const { byName } = loadFrames();
      const stats = frameStats(byName);
      for (const s of stats) {
        console.log(`${s.name}（${s.zh}）extends=${s.extends ?? '—'} 自身槽位 ${s.own} → 最终 ${s.final}；触发词 ${s.triggers.join('/')}`);
      }
      if (rest[0]) {
        console.log(`\n触发词「${rest[0]}」匹配:`, JSON.stringify(matchFrame(rest[0], byName)));
      }
      return 0;
    }

    case 'glyphs': {
      const v = verifyConstraints();
      console.log(`图案库: ${v.ok ? '通过' : '失败'}  S3a 最小距离 ${v.minS3A}  S3b 最小距离 ${v.minS3B}`);
      v.violations.forEach((x) => console.log(`  - ${x}`));
      const which = rest[0] ?? 's3a';
      const idx = Number(rest[1] ?? 0);
      const list = which === 's3b' ? S3B_MARKERS : S3A_GLYPHS;
      console.log(glyphToAscii(list[idx] ?? list[0]));
      return v.ok ? 0 : 1;
    }

    case 'kb': {
      if (!rest[0]) throw new Error('缺少知识库规格文件参数');
      const spec = readJson(rest[0]);
      const query = rest[1] ?? '';
      const limit = Number(argOf(rest, '--limit') ?? 10);
      const kb = Array.isArray(spec)
        ? new KnowledgeBase(spec)
        : new KnowledgeBase(spec.entries ?? []);
      const st = kb.audit({ validate: validateDocument });
      console.log(
        `知识库: ${st.entries} 条（结构化 ${st.structured} 其中可用 ${st.usableStructured} / 损坏 ${st.invalidStructured} / 原文 ${st.raw}），索引词 ${st.terms}`,
      );
      if (!query) return 0;
      const gate = kb.query(query, { validate: validateDocument, limit });
      const dual = kb.searchParallel(query, { validate: validateDocument, limit });
      console.log(`门控态: ${gate.state}（${gate.reason}）`);
      console.log(`并行检索: 结构轨 ${dual.structured.length} / 原文轨 ${dual.raw.length} / 丢弃 ${dual.discarded.length}`);
      for (const h of dual.structured) console.log(`  [结构] ${h.entry.id} (score=${h.score}) ${h.entry.text}`);
      for (const h of dual.raw) console.log(`  [原文] ${h.entry.id} (score=${h.score}) ${h.entry.text}`);
      for (const h of dual.discarded) console.log(`  [丢弃] ${h.entry.id} 结构损坏且无原文: ${h.guardError.join('; ')}`);
      return 0;
    }

    case 'kb-eval': {
      if (!rest[0]) throw new Error('缺少评测规格文件参数');
      const spec = readJson(rest[0]);
      const { report } = evaluateSpec(spec, { validate: validateDocument });
      console.log(formatGuardReport(report));
      return report.failures.length === 0 ? 0 : 1;
    }

    case 'demo': {
      const doc = {
        reasoning: '演示：施事 S_A 执行 存在(0,0) 的谓词核',
        pragmatics: { class: 'ASSERTIVE', force: 'high' },
        words: [{ s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' }],
      };
      const svg = toSVG(doc, { title: 'demo' });
      writeFileSync('demo-diwen.svg', svg, 'utf8');
      const { cells } = renderCells(doc);
      writeFileSync('demo-diwen-cells.json', JSON.stringify(cells), 'utf8');
      console.log(`已写入 demo-diwen.svg（${svg.length} 字节）与 demo-diwen-cells.json`);

      // 多词版面演示
      const multi = {
        reasoning: '演示：三词文档版面',
        pragmatics: { class: 'ASSERTIVE', force: 'high' },
        words: [
          { s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N', confidence: { lower: 0.5, upper: 0.9 }, grounding_id: 'demo-ground-1' },
          { s1: 'S_O', s2: 'E', s3a: 10, s3b: 4, s4: 'REP', s5: 'PS', s6: 'PRED', s7: 'S', confidence: { lower: 0.3, upper: 0.7 } },
          { s1: 'S_I', s2: 'I', s3a: 20, s3b: 8, s4: 'ITU', s5: 'ZK', s6: 'ARG', s7: 'G' },
        ],
      };
      const multiSvg = toSVG(multi, { title: 'demo-multi' });
      writeFileSync('demo-diwen-multi.svg', multiSvg, 'utf8');
      const payload = flattenDocument(renderDocument(multi));
      writeFileSync('demo-diwen-multi-cells.json', JSON.stringify(payload), 'utf8');
      const back = decodeDocument(payload);
      console.log(`已写入 demo-diwen-multi.svg（${multiSvg.length} 字节，${payload.words.length} 词 ${payload.layout.columns} 列）与 demo-diwen-multi-cells.json`);
      console.log(`多词往返: ${back.ok ? 'OK' : 'FAIL'}`);
      const ring = parseOuterSvg(toSVG({ ...multi, words: [multi.words[0]] }));
      console.log(`外环回读: 语用 ${JSON.stringify(decodeOuter(ring).pragmatics)} · 置信 ${JSON.stringify(ring.confTicks)} · 接地指纹 ${ring.grounding?.hash ?? '无'}`);
      return back.ok ? 0 : 1;
    }

    case 'batch': {
      if (!rest[0]) throw new Error('缺少目录参数');
      const outDir = argOf(rest, '-o');
      const report = runBatch(rest[0], {
        outDir: outDir || undefined,
        recursive: !rest.includes('--no-recursive'),
      });
      console.log(formatBatchTable(report));
      return report.ok ? 0 : 1;
    }

    case 'diff': {
      if (!rest[0] || !rest[1]) throw new Error('需要两个文件参数：diff <a.json> <b.json>');
      const prev = readJson(rest[0]);
      const next = readJson(rest[1]);
      const d = docDiff(prev, next);
      console.log(`${rest[0]} → ${rest[1]}`);
      d.lines.forEach((l) => console.log(`  ${l}`));
      console.log(`\n变更统计：文档字段 ${d.ops.doc} · 词改 ${d.ops.mod} · 词增 ${d.ops.ins} · 词删 ${d.ops.del}`);
      return d.changed ? 1 : 0;
    }

    case 'watch': {
      if (!rest[0]) throw new Error('缺少目录参数');
      const cyclesArg = argOf(rest, '--cycles');
      const intervalArg = argOf(rest, '--interval');
      const cycles = cyclesArg ? Number(cyclesArg) : 0;
      const intervalMs = intervalArg ? Number(intervalArg) : 1000;
      if (!Number.isFinite(intervalMs) || intervalMs < 0) throw new Error('--interval 需要非负数');
      const total = Number.isFinite(cycles) && cycles > 0 ? Math.floor(cycles) : 0;
      let last = snapshotDir(rest[0]);
      console.log(`监视 ${rest[0]}（${last.size} 个文档），${total > 0 ? `${total} 轮后结束` : 'Ctrl+C 结束'}`);
      let round = 0;
      while (total === 0 || round < total) {
        await new Promise((r) => setTimeout(r, intervalMs));
        round += 1;
        const next = snapshotDir(rest[0]);
        const changes = diffSnapshots(last, next);
        if (!isEmptyChanges(changes)) {
          console.log(`[第 ${round} 轮] ${summarizeChanges(changes)}`);
          const report = runBatch(rest[0], {});
          console.log(formatBatchTable(report));
        }
        last = next;
      }
      return 0;
    }

    case 'structure': {
      if (!rest[0]) throw new Error('缺少文档参数');
      const doc = JSON.parse(readText(rest[0]));
      const v = validateDocument(doc);
      const words = Array.isArray(doc.words) ? doc.words : [];
      const rels = Array.isArray(doc.relations) ? doc.relations : [];
      const depthOf = (i, seen, memo) => {
        if (seen.has(i)) return Infinity;
        if (memo.has(i)) return memo.get(i);
        const w = words[i];
        const p = w && Number.isInteger(w.scope) ? w.scope : null;
        const d = p === null ? 1 : 1 + depthOf(p, new Set([...seen, i]), memo);
        memo.set(i, d);
        return d;
      };
      const memo = new Map();
      const depth = words.length ? Math.max(...words.map((_, i) => depthOf(i, new Set(), memo))) : 0;
      console.log(JSON.stringify({
        valid: v.valid,
        errors: v.errors,
        words: words.length,
        relations: rels.length,
        wid: words.filter((w) => w && w.wid).length,
        ref: words.filter((w) => w && w.ref).length,
        maxScopeDepth: Number.isFinite(depth) ? depth : 'cyclic',
      }, null, 2));
      return v.valid ? 0 : 1;
    }

    case 'mapping-eval': {
      if (!rest[0] || rest[0].startsWith('--')) throw new Error('缺少用例文件参数');
      const langFlags = rest.filter((x) => x === '--lang' || x.startsWith('--lang='));
      if (langFlags.length > 1) throw new Error('--lang 不得重复');
      if (langFlags.some((x) => x !== '--lang')) throw new Error('请使用 --lang <值>（空格分隔，不接受等号形式）');
      let lang;
      if (langFlags.length) {
        lang = argOf(rest, '--lang');
        if (lang !== 'zh' && lang !== 'legacy') throw new RangeError('--lang 仅支持 zh / legacy，且必须提供值；其他语言暂停');
      }
      const spec = JSON.parse(readText(rest[0]));
      const cases = Array.isArray(spec) ? spec : spec.cases;
      const result = evaluateMapping(cases, lang === undefined ? {} : { lang });
      const out = argOf(rest, '--out');
      const text = formatMappingReport(result);
      if (out) writeFileSync(out, text, 'utf8');
      console.log(text);
      console.error('> 解析模式：' + (result.mappingMode || 'legacy') + (lang === undefined ? '（默认）' : '（显式）'));
      return result.f1 >= 0.5 ? 0 : 1;
    }

    case 'map': {
      const fileFlag = argOf(rest, '--file');
      const text = fileFlag ? readText(fileFlag) : (rest[0] && !rest[0].startsWith('--') ? rest[0] : null);
      if (!text) throw new Error('缺少文本参数：map <text> 或 map --file <path>');
      const model = argOf(rest, '--model') || 'auto';
      if (!['auto', 'deterministic', 'off'].includes(model)) throw new Error('--model 仅支持 auto/deterministic/off');
      const provider = argOf(rest, '--provider');
      const opts = { model };
      if (provider) opts.providers = [provider];
      if (rest.includes('--noise')) {
        // 抗噪声路径（round186-续 #103）：correct-as-hypothesis never overwrite，原文保留+噪声 flag。
        const r = await mapChineseNoise(text, opts);
        console.log(`状态: ${r.contract.status}  抗噪声: 开  semanticApproval=false`);
        console.log(`概念(${r.contract.words.length}): ` + (r.contract.words.map((w) => `${w.surface}→${w.root.id}:${w.root.lemma_zh}[${w.root.field}]`).join('  ') || '无'));
        if (r.contract.uncovered.length) console.log(`verbatim缺口(${r.contract.uncovered.length}): ` + r.contract.uncovered.map((u) => u.surface).join('  '));
        console.log(`覆盖率: ${(r.contract.coverage.ratio * 100).toFixed(1)}%`);
        if (r.noise.flags.length) {
          console.log(`噪声标记(${r.noise.flags.length}):`);
          r.noise.flags.forEach((f) => console.log(`  - [${f.type}] ${f.surface || (f.a + '↔' + f.b)}: ${f.reason}`));
        } else console.log('噪声标记: 无（未检出矛盾/误用/纠正假设）');
        if (rest.includes('--json')) console.log(JSON.stringify({ contract: r.contract, noise: r.noise }, null, 2));
        return r.contract.status === 'REJECT' ? 1 : 0;
      }
      const r = await mapChinese(text, opts);
      const svgOut = argOf(rest, '--svg');
      console.log(`状态: ${r.contract.status}  模型: ${r.modelUsed ? (r.selection.provider + '/' + r.selection.model) : '未用（' + r.fallbackReason + '）'}  规范校验: ${r.validation.valid ? '通过' : '失败'}`);
      console.log(`概念(${r.contract.words.length}): ` + (r.contract.words.map((w) => `${w.surface}→${w.root.id}:${w.root.lemma_zh}[${w.root.field}]`).join('  ') || '无'));
      if (r.contract.uncovered.length) console.log(`verbatim缺口(${r.contract.uncovered.length}): ` + r.contract.uncovered.map((u) => u.surface).join('  '));
      console.log(`覆盖率: ${(r.contract.coverage.ratio * 100).toFixed(1)}%  semanticApproval=false（机械规范通过≠语义批准）`);
      if (!r.validation.valid) r.validation.errors.forEach((e) => console.log('  - ' + e));
      if (svgOut) {
        const doc = fillContractToDoc(r.contract, '迪文填空：' + text);
        if (doc.words.length === 0) {
          console.log(`无可渲染概念（status=${r.contract.status}），未写 SVG`);
        } else {
          const svg = toSVG(doc);
          writeFileSync(svgOut, svg, 'utf8');
          console.log(`已写入 ${svgOut}（${svg.length} 字节，${doc.words.length} 词）`);
        }
      }
      if (rest.includes('--json')) console.log(JSON.stringify(r.contract, null, 2));
      return r.validation.valid ? 0 : 1;
    }

    case 'concept': {
      if (!rest[0]) throw new Error('缺少概念 id 参数');
      const id = Number(rest[0]);
      if (!Number.isInteger(id)) throw new Error('概念 id 须为整数');
      const d = describeConcept(id);
      if (!d.ok) { console.log(d.error); return 1; }
      console.log(`迪文概念 ${d.id}（${d.coord}）→ 中文：${d.lemma_zh}`);
      if (d.resolvedFrom != null) console.log(`（合并桩 ${d.resolvedFrom} 已并入本概念；原始 id 可查但语义收敛于此）`);
      console.log(`语义场: ${d.field}  本体: ${d.bfo_type}  NSM: ${(d.nsm || []).join(',')}${d.pinyin ? '  读音:' + d.pinyin : ''}`);
      if (d.definitions.length) {
        console.log('词典释义:');
        d.definitions.forEach((x) => console.log(`  - [${x.surface}/${x.sense_key}]${x.pinyin ? '(' + x.pinyin + ')' : ''} ${x.definitionZh || ''}${x.source ? '  来源:' + x.source : ''}`));
      } else console.log('词典释义: （候选库无该概念释义；lemma_zh 为权威表面词）');
      const svgOut = argOf(rest, '--svg');
      if (svgOut) {
        const svg = toSVG({ reasoning: '迪文概念' + id + '：' + d.lemma_zh, words: d.slots });
        writeFileSync(svgOut, svg, 'utf8');
        console.log(`已写入 ${svgOut}（${svg.length} 字节）`);
      }
      console.log('semanticApproval=false（迪文→中文唯一释义；机械呈现≠人工批准）');
      return 0;
    }

    case 'gcd': {
      const audit = auditSchemaKeywords(SCHEMA);
      console.log(JSON.stringify({ ok: audit.ok, keywords: audit.keywords, forbidden: audit.forbidden, unknown: audit.unknown }, null, 2));
      return audit.ok ? 0 : 1;
    }

    case 'perf': {
      const it = Number(argOf(rest, '--iterations') || 3);
      const result = runPerfSuite({ iterations: Number.isFinite(it) && it > 0 ? it : 3, sizes: [20, 100], edgeCounts: [10] });
      console.log(formatPerfReport(result));
      return 0;
    }

    case 'robustness': {
      const rows = [1, 2, 4].map((factor) => {
        const accs = ROBUST_SLOTS.map((s) => slotAccuracy(s, { factor, flips: 0 }).accuracy);
        return { size: (8 / factor) + 'x' + (8 / factor), min: Number(Math.min(...accs).toFixed(3)), avg: Number((accs.reduce((a, b) => a + b, 0) / accs.length).toFixed(3)) };
      });
      console.log(JSON.stringify(rows, null, 2));
      return 0;
    }

    case 'selftest': {
      const v = verifyConstraints();
      const lex = loadLexicon();
      console.log(`图案库: ${v.ok ? 'OK' : 'FAIL'} (S3a=${v.minS3A}, S3b=${v.minS3B})`);
      console.log(`词典: ${lex.size} 条`);
      const doc = { reasoning: 't', words: [{ s1: 'S_A', s2: 'A', s3a: 0, s3b: 3, s4: 'OBS', s5: 'LG', s6: 'PRED', s7: 'N' }] };
      const { cells } = renderCells(doc);
      const back = decodeCells(cells);
      console.log(`往返: ${back.ok ? 'OK' : 'FAIL'}`);
      return v.ok && back.ok ? 0 : 1;
    }

    case 'private': {
      const sub = rest[0];
      const baseLex = loadLexicon(undefined, { privatePath: null, privateDir: null, noCache: true });
      if (sub === 'template') {
        const out = argOf(rest, '-o');
        const json = JSON.stringify(privateTemplate(baseLex.roots), null, 2);
        if (out) { writeFileSync(out, json, 'utf8'); console.log(`私有迪文模板已写入 ${out}`); }
        else console.log(json);
        console.log(`# 私有概念 id 须 ≥ ${PRIVATE_ID_MIN}；(s3a,s3b) 须避开基础概念（diwen private free-coords 查空闲坐标）`);
        return 0;
      }
      if (sub === 'free-coords') {
        const n = Number(rest[1] || 20);
        console.log(JSON.stringify(freeCoordinates(baseLex.roots, Number.isFinite(n) && n > 0 ? n : 20), null, 2));
        return 0;
      }
      if (sub === 'validate') {
        const path = rest[1] || privateLexiconPath();
        if (!path) throw new Error('用法: diwen private validate <path>（或设 DIWEN_PRIVATE_LEXICON）');
        const roots = loadPrivateRoots(path, baseLex.roots);
        console.log(`私有迪文校验通过: ${roots.length} 个私有概念（id ≥ ${PRIVATE_ID_MIN}，字形坐标无冲突）`);
        return 0;
      }
      if (sub === 'list') {
        const pkgs = listPrivatePackages();
        if (pkgs.length) {
          console.log(`私有包目录 ${resolvePrivateDir()}：${pkgs.length} 个包`);
          pkgs.forEach((p) => console.log(`  ${p.namespace}@${p.version} seq=${p.seq} 概念=${p.counts?.concepts ?? '?'} 义项=${p.counts?.senses ?? '?'}`));
        }
        const p = privateLexiconPath();
        if (p) {
          const llex = loadLexicon(undefined, { noCache: true });
          const priv = llex.roots.filter((r) => r.private);
          console.log(`旧单文件 ${p}: ${priv.length} 个概念`);
        }
        if (!pkgs.length && !p) console.log('无私有包（设 DIWEN_PRIVATE_DIR 或用 diwen private import 导入）');
        return 0;
      }
      if (sub === 'version-next') {
        // round274：版本循环规则（99.99.99 → 00.00.01）的 CLI 入口
        const v = rest[1];
        if (!v) throw new Error('用法: diwen private version-next <x.y.z>');
        console.log(nextPrivateVersion(v));
        return 0;
      }
      if (sub === 'export') {
        const out = argOf(rest, '-o') || 'private.diwenpkg';
        const llex = loadLexicon(undefined, { noCache: true });
        const pkg = exportPrivatePackage(llex, { name: argOf(rest, '--name'), namespace: argOf(rest, '--namespace'), version: argOf(rest, '--version'), author: argOf(rest, '--author'), license: argOf(rest, '--license'), candidates: rest.includes('--candidates'), enhance: rest.includes('--enhance') });
        writePrivatePackage(out, pkg, { zip: rest.includes('--zip') });
        console.log(`私有包已导出 ${out}（概念 ${pkg.concepts.length}）`);
        return 0;
      }
      if (sub === 'import') {
        const target = rest[1];
        if (!target) throw new Error('用法: diwen private import <pkg目录|.diwenpkg> [--dry]');
        const res = importPrivatePackage(target, baseLex.roots, null, { dry: rest.includes('--dry') });
        console.log(JSON.stringify({ added: res.added, remapped: res.remapped?.length ?? 0, rejected: res.rejected, noop: res.noop ?? false, conflicts: res.conflicts }, null, 1));
        return res.rejected?.length ? 2 : 0;
      }
      if (sub === 'uninstall') {
        const ns = rest[1];
        if (!ns) throw new Error('用法: diwen private uninstall <namespace> [--dry] [--backup]');
        const res = uninstallPrivatePackage(ns, { baseRoots: baseLex.roots, dry: rest.includes('--dry'), backup: rest.includes('--backup') });
        console.log(JSON.stringify({ removedConcepts: res.removedConcepts, removedSenses: res.removedSenses, baseIntact: res.baseIntact, noop: res.noop ?? false, notFound: res.notFound ?? false }, null, 1));
        return 0;
      }
      throw new Error('用法: diwen private <template|free-coords|validate|list|export|import|uninstall|version-next>');
    }

    case '--help':
    case '-h':
    case undefined:
      process.stdout.write(usage());
      return 0;

    case 'char': {
      const q = rest[0];
      if (!q) throw new Error('缺少汉字参数');
      const chars = [...q];
      if (chars.length !== 1) throw new Error(`一次查一个字，「${q}」是 ${chars.length} 个字符`);
      const d = describeChar(chars[0]);
      if (!d.ok) { console.log(d.error); return 1; }
      const SCOPE = { main: '主表（基本区+扩展A）', extension: '扩展区参考档（扩展B及以后）', 'l0-only': '仅字级基' };
      console.log(`「${d.char}」 ${d.cp || ''}`);
      console.log(`归属: ${SCOPE[d.scope] || d.scope}`);
      const form = [d.radicalZh ? `部首 ${d.radicalZh}` : null, d.strokes ? `${d.strokes} 画` : null, d.pinyin ? `读 ${d.pinyin}` : null, d.liushu || null]
        .filter(Boolean).join(' · ');
      if (form) console.log(`字形: ${form}`);
      if (d.hasMeaning) {
        console.log(`释义: ${d.meaningZh}`);
        console.log(`来源: ${d.meaningSource}   字义接地: ${d.grounding}${d.primitives.length ? `（原语 ${d.primitives.join('')}）` : ''}`);
      } else {
        console.log(`释义: （${d.notAvailable}）`);
        console.log(`字义接地: ${d.grounding}`);
      }
      if (d.semanticClass) {
        const sc = d.semanticClass;
        const rm = sc.radicalMeaning ? `：${String(sc.radicalMeaning).slice(0, 40)}` : '';
        console.log(`义类: ${sc.class}（形旁「${sc.radical}」${rm}）`);
      }
      if (d.ids) {
        const st = d.ids.structure ? ` = ${d.ids.structure}` : '';
        const comps = (d.ids.components || []).join('');
        console.log(`构形: ${d.ids.primary || '(无)'}${st}${comps ? `   构件 ${comps}` : ''}`);
      }
      if (d.composition) {
        console.log(`构形描述: ${d.composition.text}（${d.composition.confidence}，对说文真值两处全对 ${(d.composition.measuredAccuracy * 100).toFixed(1)}%）`);
      }
      if (d.liushuClass) {
        const L = d.liushuClass;
        const src = L.source === 'shuowen-marker' ? '说文直接标注' : `结构规则推断，实测准确率 ${(L.measuredAccuracy * 100).toFixed(1)}%`;
        console.log(`六书: ${L.type}（${src}）`);
      }
      if (d.phoneticCandidate) {
        const p = d.phoneticCandidate;
        const LV = { high: '高', medium: '中', low: '低' };
        console.log(`声旁候选: 「${p.char}」（${p.method}，精确率 ${(p.measuredPrecision * 100).toFixed(1)}%，置信 ${LV[p.confidence] || p.confidence}）`);
      }
      if (d.semanticClass) {
        const EV = { 'radical-in-components': '部首在构件内', 'radical-absent': '部首不在构件内', 'no-ids': '无 IDS' };
        console.log(`义类证据: ${EV[d.classEvidence] || d.classEvidence || '—'}（义类一致率 78.30% [75.89, 80.70]，仅供缩小检索，不作结论）`);
      }
      const refs = [
        d.kangxiRef ? `康熙 ${d.kangxiRef}` : null,
        d.kangxiPath ? `字典路径 ${d.kangxiPath}` : null,
        d.hanyuDazidianRef ? `汉语大字典 ${d.hanyuDazidianRef}` : null,
      ].filter(Boolean);
      if (refs.length) console.log(`可查证: ${refs.join(' · ')}`);
      if (d.variantOf) console.log(`异体: 同「${d.variantOf}」`);
      const st = d.stats || {};
      if (st.main && st.extension) {
        const f = (s) => {
          const sc = s.semanticClass || {};
          return `释义 ${(s.coverageByMeaning * 100).toFixed(2)}% · 语义锚点 ${((sc.anchorRate ?? 0) * 100).toFixed(2)}%`;
        };
        console.log(`口径: 主表 ${f(st.main)}；扩展区 ${f(st.extension)}`);
      }
      if (!d.hasMeaning) console.log('语义审批: semanticApproval=false（义阙不回退为猜测，只给字形档与页码引用）');
      return 0;
    }

    case 'find': {
      const filters = {};
      const F = {
        '--class': 'class', '--radical': 'radical', '--phonetic': 'phonetic',
        '--from': 'compositionFrom', '--liushu': 'liushu',
        '--liushu-source': 'liushuSource', '--scope': 'scope',
      };
      for (const [flag, key] of Object.entries(F)) {
        const v = argOf(rest, flag);
        if (!v) continue;
        // --class 甲,乙 → 同轴多值「或」；单值仍是字符串
        const list = v.split(',').map(s => s.trim()).filter(Boolean);
        filters[key] = list.length > 1 ? list : (list[0] ?? v);
      }
      if (rest.includes('--gap')) filters.gap = true;
      if (rest.includes('--meaning')) filters.meaning = true;
      // 排序：默认笔画升序；--sort char|cp|meaning-first 换一种
      const sort = argOf(rest, '--sort');
      if (sort) {
        if (!SORT_KEYS.includes(sort)) throw new Error(`未支持的排序: ${sort}（可选 ${SORT_KEYS.join(' / ')}）`);
        if (sort !== 'strokes') filters.sort = sort;
      }

      // 聚合模式：--group-by <轴>，与 HTTP 的 groupBy 同一套轴名（见 GROUP_AXES）。
      // 给了它就不必再给筛选条件：全表按某个轴怎么分，本身就是常用问题。
      const groupBy = argOf(rest, '--group-by');
      if (groupBy) {
        if (!GROUP_AXES.includes(groupBy)) {
          throw new Error(`未支持的聚合轴: ${groupBy}（可选 ${GROUP_AXES.join(' / ')}）`);
        }
        // --sample N：每组带几个例字。例字顺序与 find 的行顺序一致。
        const sampleArg = argOf(rest, '--sample');
        const sample = sampleArg ? Math.max(0, Math.min(SAMPLE_MAX, Math.floor(Number(sampleArg) || 0))) : 0;
        const g = groupChars({ ...filters, sample }, groupBy);
        const outFile = argOf(rest, '--out');
        const asJson = rest.includes('--json') || argOf(rest, '--format') === 'json';
        const payload = asJson
          ? JSON.stringify({ groupBy, total: g.total, sample, groups: g.groups, filters: g.filters }, null, 1) + '\n'
          : [`按 ${groupBy} 聚合，命中 ${g.total} 字，${g.groups.length} 组`,
            [`${groupBy}`, '命中数', '占比'].concat(sample ? ['例字'] : []).join('\t')]
            .concat(g.groups.map(x => [`${x.value ?? '(无)'}`, x.count, `${(x.count / (g.total || 1) * 100).toFixed(2)}%`]
              .concat(sample ? [(x.sample || []).join('')] : []).join('\t')))
            .join('\n') + '\n';
        if (outFile) {
          mkdirSync(dirname(resolvePath(outFile)), { recursive: true });
          writeFileSync(outFile, payload, 'utf8');
          process.stderr.write(`已写入 ${outFile}：${g.groups.length} 组（共 ${g.total} 字）\n`);
        } else {
          process.stdout.write(payload);
        }
        return 0;
      }

      if (!Object.keys(filters).length) {
        throw new Error('至少给一个筛选条件：--class / --radical / --phonetic / --from / --liushu / --liushu-source / --gap / --meaning，或用 --group-by 取聚合');
      }

      const format = argOf(rest, '--format') || (rest.includes('--json') ? 'json' : 'table');
      if (!EXPORT_FORMATS.includes(format)) {
        throw new Error(`未支持的格式: ${format}（可选 ${EXPORT_FORMATS.join(' / ')}）`);
      }

      // 行投影：--fields char,pinyin。与 HTTP 同一套白名单与同一条限制——
      // 只对 json 生效，导出列由 FIND_COLUMNS 定死，投影会把表头和数据列搞成两回事。
      let fields = null;
      const fieldsArg = argOf(rest, '--fields');
      if (fieldsArg) {
        if (format !== 'json') {
          throw new Error('fields 只能与 --format json 一起用（导出格式请用 --columns 裁剪列）');
        }
        fields = [...new Set(fieldsArg.split(',').map(s => s.trim()).filter(Boolean))];
        const unknown = fields.filter(k => !FIND_ROW_KEYS.includes(k));
        if (!fields.length || unknown.length) {
          throw new Error(unknown.length
            ? `未知的字段名: ${unknown.join(', ')}（可选 ${FIND_ROW_KEYS.join(' / ')}）`
            : 'fields 不能为空');
        }
      }

      // 导出列裁剪：--columns char,meaning。与 --fields 是两套键——
      // 导出列可能取嵌套值（class ← semanticClass.class），行键是 JSON 顶层字段名。
      let columns = null;
      const columnsArg = argOf(rest, '--columns');
      if (columnsArg) {
        if (format === 'json') {
          throw new Error('columns 只能与导出格式一起用（json 请用 --fields 投影行键）');
        }
        columns = [...new Set(columnsArg.split(',').map(s => s.trim()).filter(Boolean))];
        const unknown = columns.filter(k => !FIND_COLUMNS.some(c => c.key === k));
        if (!columns.length || unknown.length) {
          throw new Error(unknown.length
            ? `未知的列名: ${unknown.join(', ')}（可选 ${FIND_COLUMNS.map(c => c.key).join(' / ')}）`
            : 'columns 不能为空');
        }
      }

      const out = argOf(rest, '--out');
      const off = argOf(rest, '--offset');
      const afterArg = argOf(rest, '--after');
      // offset 是行号游标，after 是排序键游标：混用会让「翻到第几页」失去意义
      if (afterArg && off) {
        throw new Error('after 与 --offset 互斥（offset 是行号游标，after 是排序键游标）');
      }
      const offset = off ? Number(off) : 0;
      const lim = argOf(rest, '--limit');
      // 导出格式没显式给 --limit 就导出全部命中：默认 50 条会静默截断文件。
      const limit = format === 'json' || format === 'table'
        ? (lim ? Number(lim) : 50)
        : (lim ? Number(lim) : null);

      const r = findChars({ ...filters, limit, offset, after: afterArg });
      let rows = r.chars.map(slimFindChar);
      if (fields) rows = projectRows(rows, fields);

      if (format !== 'table') {
        // Excel 在 Windows 上按 GBK 解无 BOM 的 UTF-8 CSV，中文会成乱码；csv 默认带 BOM，--no-bom 可关。
        const bom = format === 'csv' && !rest.includes('--no-bom');
        const payload = format === 'json'
          ? JSON.stringify({
            total: r.total, offset: r.offset, limit: r.limit, sort: r.sort,
            ...(fields ? { fields } : {}),
            returned: r.returned, hasMore: r.hasMore,
            nextOffset: r.nextOffset, nextCursor: r.nextCursor,
            filters: r.filters, chars: rows,
          }, null, 1) + '\n'
          : serializeRows(rows, format, { bom, columns });
        if (out) {
          const dir = dirname(resolvePath(out));
          mkdirSync(dir, { recursive: true });
          writeFileSync(out, payload, 'utf8');
          const n = format === 'json' ? rows.length : payload.trimEnd().split(/\r?\n/).length - 1;
          process.stderr.write(`已写入 ${out}：${n} 行（共命中 ${r.total} 字，${format.toUpperCase()}）\n`);
        } else {
          process.stdout.write(payload);
        }
        // 有下一页时给下一步提示。游标模式下 nextOffset 是 null，不能再打印 --offset null。
        if (r.hasMore) {
          process.stderr.write(r.nextCursor
            ? `注意：只导出了本页 ${r.returned} 字，共命中 ${r.total}；用 --after ${r.nextCursor} 取下一页。\n`
            : `注意：只导出了本页 ${r.returned} 字，共命中 ${r.total}；用 --offset ${r.nextOffset} 取下一页。\n`);
        }
        return 0;
      }

      console.log(`命中 ${r.total} 字，本页 ${r.returned} 条（${afterArg ? 'after ' + afterArg : 'offset ' + r.offset}）`);
      console.log('字\t码位\t部首\t画\t读音\t义类\t六书\t构形\t释义');
      for (const c of rows) {
        console.log([
          c.char, c.cp || '', c.radical || '', c.strokes || '', c.pinyin || '',
          c.semanticClass?.class || '', c.liushu?.type || '', c.composition?.text || '',
          c.gap ? '（义阙）' : String(c.meaning || '').replace(/\t/g, ' ').slice(0, 28),
        ].join('\t'));
      }
      if (r.hasMore) {
        console.log(r.nextCursor
          ? `… 还有 ${r.total - r.offset - r.returned} 字，用 --after ${r.nextCursor} 翻页`
          : `… 还有 ${r.total - r.offset - r.returned} 字，用 --offset ${r.nextOffset} 翻页`);
      }
      return 0;
    }

    case 'serve': {
      const port = Number(argOf(rest, '--port') || 7788);
      const host = argOf(rest, '--host') || '127.0.0.1';
      const { startServer } = await import('./server.mjs');
      const { server, url } = await startServer({ port, host });
      console.log(`迪文字义服务已启动: ${url}`);
      console.log('  GET /health   /stats   /char/<汉字>   /find?class=...');
      console.log('  Ctrl+C 停止');
      await new Promise((resolve) => {
        process.on('SIGINT', () => server.close(() => resolve()));
      });
      return 0;
    }

    default:
      process.stderr.write(`未知命令: ${cmd}\n\n${usage()}`);
      return 2;
  }
}

const isDirect = process.argv[1] && process.argv[1].endsWith('cli.js');
if (isDirect) {
  try {
    process.exitCode = await run();
  } catch (err) {
    process.stderr.write(`错误: ${err.message}\n`);
    process.exitCode = 1;
  }
}
