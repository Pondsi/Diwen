// 创建 GitHub Release v6.15.2（公开 dsh-diwen + 私有 Diwen）。token 从 git remote 内存提取，绝不打印/提交。
import { execSync } from 'node:child_process';
const remoteUrl = execSync('git config --get remote.origin.url', { encoding: 'utf8' }).trim();
const TOKEN = (remoteUrl.match(/https:\/\/[^:]+:([^@]+)@github\.com/) || [])[1];
if (!TOKEN) { console.error('NO_TOKEN'); process.exit(1); }
const H = { Authorization: 'Bearer ' + TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'diwen-release', 'Content-Type': 'application/json' };
const TAG = process.argv[2] || 'v6.15.2';
const NAME = '迪文 ' + TAG + ' — 中文词汇义全量策展完成（roots 218,419）+ 匹配器确定性修复 + 简繁词形归属治理';
const gh = async (m, u, b) => {
  const r = await fetch(u, { method: m, headers: H, body: b ? JSON.stringify(b) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(m + ' ' + r.status + ' ' + JSON.stringify(j).slice(0, 160));
  return j;
};
const body = [
  '## 迪文（Diwen）' + TAG + '（round187，2026-11-23）',
  '',
  '> **中文语义全量覆盖完成 + 四类缺陷根治**。npm 已发 `diwen@6.15.2`；交付语言 **zh 简体 + zh-TW 繁体**（共享坐标系）。',
  '',
  '### 1. 词汇义全量策展（#96 收口）',
  '- mapull(MIT) 词源 **264,723 词全部策展完成**：content 191,589 / proper 64,106 / function 8,736；残留 error+unknown ~450（0.17%，质量门拒 + 模型随机漏答）。',
  '- **roots 64,166 → 218,419**（194 语义场），门控安全合并（shadowsGuard 挡遮蔽评测词形 99 处、质量精确判据、多源溯源）。',
  '',
  '### 2. 语义场塌缩修复与溯源分级（发布口径）',
  '- 根因：本地策展提示曾不含 `field` → 9.3 万概念塌缩 `abstract1`（已发布 6.14.0 亦受影响）。修复=提示补 25 粗标签 + merge COLLAPSE GUARD + **跨家族共识（≥2 家族一致才写场）**。',
  '- 五轮共识累计写场 **30,454**；本轮再复核后：**T1 双家族一致 28,208｜T2 自标获云端独立复核 9,606（一致率代理 0.6432）｜T1b 第三票 2-of-3 裁决 2,295｜双家族同判 abstract 8,174**。',
  '- 场门按承诺收紧为 **`max(2000, 45%词根)`**（绝对上限若留 100000 在 21.8 万下=45.8%，会架空收紧）；`abstract1` **88,515 = 40.5%**，其余如实标未验证。',
  '',
  '### 3. 匹配器确定性缺陷根治（生产路径）',
  '- 原实现贪心最长匹配**先消费文本、事后分词过滤再删词且不回退** → 扩张新增的非词词形（不退/我身/小女）吞住位置后整句零命中。修法=把复合词守卫与分词边界判据前移进候选选择，不合格改试更短候选。',
  '- **C1 复合词级准确率 0.9369 → 0.9660**（206 例，**原 gold 未重建**；单字构件 <0.766，增益门 >20pp）。',
  '',
  '### 4. 简繁/异写词形归属治理（公理⑤：词形差异不产生新概念）',
  '- 以 HEAD 工件 diff 查出 **54 个既有 zh-TW 词形被扩张静默改指**（網路/湯匙/社群/視窗…），另按「最旧主张者」规则修 58 处扩张概念彼此顶位。',
  '- **22 个异写重复概念删除 + id 压实**（roots 218,441→218,419；gold/holdout 经按字段审计确认零影响）；**10 个区域异词保留双概念**、词形判归本词；`步行` 判归自身概念（HEAD 的 步行=散步 是同义拉伸错误）。',
  '- merge 新增**异写族守卫**（`variantReused`）与**词形冲突安全写**（`formCollisions`），防止删除后下一轮从草案复活；回归不变式三条：最旧主张者持形、简繁共享词形同归属、每概念简体可达。',
  '',
  '### 5. 工程与分发',
  '- **data.enc 容器 v2：先 gzip 后加密**（密文不可压，旧实现等于没压）：**74.4MB → 11.7MB**，包 12.1MB / 9 文件。',
  '- 私有仓库 ≥40MB 工件（roots/yaml/owl/bulk）以 **`.gz` + `data/GZ-MANIFEST.json`(sha256)** 发布，克隆后 `node scripts/unpack-data.mjs` 校验还原。',
  '- 并发读写撕裂根治：`scripts/qa/fullcoverage/safe-io.mjs`（原子写 tmp+rename / 解析重试 / 快照禁 copyFileSync），10 处裸读机械替换 + 7 例 selftest。',
  '- **npm 包页 README 每次构建从仓库 README 生成**（相对链接转绝对）；README/说明.md 已按本轮实况全量重写并逐条对代码/数据复核。',
  '',
  '### 6. 验收（全部实测）',
  'run-all **720/0 + SELFTEST OK**｜standalone **62/62**｜typecheck exit 0｜MCP **45/45**｜dsh **ALL PASS**｜cross-pack 11/11｜regional 15/15｜natural-entry 18/18｜全库 Diwen→中文往返 0 身份失败 / 0 确定性失败｜双源交叉 82.4%｜定义合格率 99.98%。',
  '',
  '### 7. 诚实边界（未做的事不说成已做）',
  '- 新增概念绝大多数仍 **`semanticApproval=false`**（机器策展待审定，代批流水线是下一阶段主任务）。',
  '- gold 仍是扩张前 **2889 句**：机械基线 0.2111 的 overMap 上升源于新词覆盖变宽，**非匹配器回退**；±3pp 认证 CI 仍为 round181 数值，待按新词库重测。',
  '- 读音有 **2,414** 概念仍为 `model_curated_pending_verify` 待复核；C1 有 7 例陈旧 gold 有意保留（避免用重建 gold 掩盖信号）。',
  '- 其余 **25 语言**未开始（主人令暂停，框架与规范已就绪）；优美渲染、ASR 清理项目为设计存档、未实现。',
  '',
  '许可：**允许商用（免费、无需另行授权）、禁止再分发、必须署名** —— Diwen / 迪文 · 作者 **Pondsi** · https://github.com/Pondsi/dsh-diwen',
].join('\n');

for (const repo of ['Pondsi/dsh-diwen', 'Pondsi/Diwen']) {
  try {
    const rel = await gh('POST', 'https://api.github.com/repos/' + repo + '/releases', { tag_name: TAG, target_commitish: 'main', name: NAME, body, draft: false, prerelease: false });
    console.log(repo, 'release created:', rel.html_url);
  } catch (e) {
    if (/422|already_exists/.test(e.message)) {
      const cur = await gh('GET', 'https://api.github.com/repos/' + repo + '/releases/tags/' + TAG);
      const upd = await gh('PATCH', 'https://api.github.com/repos/' + repo + '/releases/' + cur.id, { name: NAME, body });
      console.log(repo, 'release updated:', upd.html_url);
    } else { console.log(repo, 'FAILED', e.message); }
  }
}
console.log('RELEASE DONE', TAG);
