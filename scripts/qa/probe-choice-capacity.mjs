// 决策模型选项能力探测（round147）：硬上限（接口报错 "at most N"）+ 有效判别上限（真实义项+N-1干扰项，准确率崩塌点）。
// 上限按模型各异、非固定；本脚本实测产出 data/decision-model-caps.json，供守卫判定模型是否可用。
// 用法：node scripts/qa/probe-choice-capacity.mjs [model1,model2,...]
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').replace(/[⠀-⣿─-╿]/g, ' ');
const models = (process.argv[2] || 'tev1:0.8b,d3:4b,clef-flash:latest,clef:latest').split(',');
const CASES = [
  { surface: '面', sentence: '我吃一碗面', key: 'noodle', desc: '由面粉和水做成的条状食物。' },
  { surface: '老', sentence: '一位老人', key: 'elderly', desc: '老年人。' },
];
const Ns = [7, 16, 32, 64, 128, 255];
const tmp = path.join(os.tmpdir(), 'diwen-cap-' + process.pid + '.txt');
const run = (model, question, choices, sentence) => {
  fs.writeFileSync(tmp, sentence, 'utf8');
  const args = choices.map((c) => `--choice ${c.key}="${c.desc}"`).join(' ');
  let out = '', err = '';
  try { out = execSync(`ollama run ${model} --ask "${question}" ${args} < "${tmp}"`, { encoding: 'utf8', timeout: 120000, stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch (e) { err = strip(String(e.stderr || e.message || e)); out = String(e.stdout || ''); }
  const m = strip(out).match(/(__none__|[a-z][a-z0-9_]*)\s+(\d+)%/i);
  return { key: m ? m[1] : null, conf: m ? +m[2] : null, err };
};
const report = {};
for (const model of models) {
  // 硬上限：探 N=256 取 "at most N"。
  let hardMax = null;
  const ch256 = Array.from({ length: 256 }, (_, i) => ({ key: 'c' + i, desc: '类别' + i }));
  const r256 = run(model, '选最匹配', ch256, '测试');
  const cm = r256.err.match(/at most (\d+)/);
  hardMax = cm ? +cm[1] : (r256.key ? 256 : null);
  // 有效判别上限：正确义项 + (N-1) 干扰项。
  const discrimination = {};
  let effectiveMax = null;
  for (const N of Ns) {
    if (hardMax && N > hardMax) break;
    let correct = 0;
    for (const c of CASES) {
      const choices = [{ key: c.key, desc: c.desc }];
      for (let i = 1; i < N; i++) choices.push({ key: 'd' + i, desc: '与句意无关的干扰类别' + i });
      // 打乱顺序，避免正确项恒在首位。
      for (let i = choices.length - 1; i > 0; i--) { const j = (i * 7 + N) % (i + 1); [choices[i], choices[j]] = [choices[j], choices[i]]; }
      const r = run(model, `「${c.sentence}」中「${c.surface}」最匹配哪个义项`, choices, c.sentence);
      if (r.key === c.key) correct++;
    }
    const acc = correct / CASES.length;
    discrimination[N] = acc;
    if (acc >= 0.999) effectiveMax = N;
    console.log(model, 'N=' + N, 'acc=' + acc, 'hardMax=' + hardMax);
  }
  report[model] = { hardMaxChoices: hardMax, effectiveMaxChoices: effectiveMax, discrimination, allowed: true, note: '硬上限=接口报错；有效上限=判别准确率100%的最大N（干扰项法）' };
}
try { fs.unlinkSync(tmp); } catch {}
fs.writeFileSync('data/decision-model-caps.json', JSON.stringify(report, null, 2));
console.log('saved data/decision-model-caps.json', JSON.stringify(Object.fromEntries(Object.entries(report).map(([k, v]) => [k, { hard: v.hardMaxChoices, eff: v.effectiveMaxChoices }]))));