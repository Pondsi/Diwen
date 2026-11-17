import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// 看护 hold 门禁（2026-11-16 第56轮新增）
// 起因：第55轮在 control.json 写入 autoAdvanceHold=true 表示"等待主人决策，暂停自动推进"，
// 但 tick.mjs 判定链未读取该字段，导致随后连续收到 12 个滞留唤醒批次，每次都要人工拒收。
// 本测试确保：autoAdvanceHold=true 时 tick 必须跳过，且优先级高于时间窗/去重判定。
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const TICK = path.join(ROOT, 'tmp/auto-continue/tick.mjs');
const CONTROL = path.join(ROOT, 'tmp/auto-continue/control.json');
const OUT = path.join(ROOT, 'tmp/auto-continue/tick-result.json');

let passed = 0;

const original = fs.readFileSync(CONTROL, 'utf8');
const originalOut = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : null;

try {
  // 构造一个"时间窗已到、无去重阻挡"的 control，只把 autoAdvanceHold 设为 true
  const c = JSON.parse(original);
  c.paused = false;
  c.wholeTaskComplete = false;
  c.roundStatus = 'completed';
  c.pendingWake = false;
  c.autoAdvanceHold = true;
  c.nextEligibleAtMs = 0;
  c.lastRoundEndedAtMs = 0;
  c.lastWakeAtMs = 0;
  fs.writeFileSync(CONTROL, JSON.stringify(c, null, 2), 'utf8');

  execFileSync(process.execPath, [TICK], { stdio: 'pipe' });
  const r = JSON.parse(fs.readFileSync(OUT, 'utf8'));

  assert.equal(r.action, 'skip', 'hold=true 时必须 skip');
  assert.equal(r.reason, 'auto-advance-hold', '原因必须是 auto-advance-hold');
  passed += 2;

  // 反向对照：hold=false 且其余条件满足时必须 send
  c.autoAdvanceHold = false;
  fs.writeFileSync(CONTROL, JSON.stringify(c, null, 2), 'utf8');
  execFileSync(process.execPath, [TICK], { stdio: 'pipe' });
  const r2 = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  assert.equal(r2.action, 'send', 'hold=false 且条件满足时应 send');
  passed += 1;
} finally {
  fs.writeFileSync(CONTROL, original, 'utf8');
  if (originalOut !== null) fs.writeFileSync(OUT, originalOut, 'utf8');
}

console.log(JSON.stringify({ passed, total: passed, role: 'watcher hold gate, restores control.json after run' }, null, 2));
