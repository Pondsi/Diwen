# 迪文离线许可体系（离线加密 v3）

**目标**：不依赖服务器，让未授权者拿不到可用词典；已授权者可离线使用。
**代价**：客户端能自动解密 ⇒ 持证者可提取明文（DRM 不可能性）。本方案把「保密」换成「授权 + 可追责」，并消除「密钥随包分发」的致命缺陷。

## 一、密钥与工件

| 工件 | 内容 | 存放位置 | 是否随包 |
|---|---|---|---|
| `licenses/_master.ed25519.pem` | Ed25519 **私钥**，签许可证 | **仅私人仓** | ❌ |
| `licenses/_master.ed25519.pub.pem` | 对应公钥 | 私人仓（内联进 `env.cjs`） | ✅ 公钥无害 |
| `licenses/_content-key.json` | 随机 **CEK**（32 B，kid 前 16 位） | **仅私人仓** | ❌ |
| `packages/diwen/dist/data.enc` | v3 容器，CEK 加密 + gzip | 分发仓 | ✅ 但无 CEK 不可解 |
| `licenses/issued/*.lic` | 已签发许可 | **仅私人仓** | ❌ |
| `licenses/REGISTRY.md` | 许可台账（含口令 sha256 前 12 位，不存明文） | **仅私人仓** | ❌ |

## 二、签发流程（控制方，全部离线）

```bash
# 0) 只跑一次：生成签名密钥对与 CEK（产出 licenses/，提交到私人仓）
node scripts/lic/keygen.mjs

# 1) 数据加密到 v3 容器（改数据后重跑；会备份旧 data.enc）
node scripts/lic/rotate-enc.mjs            # 目标默认 ../dsh-diwen/packages/diwen/dist/data.enc

# 2) 签发许可
node scripts/lic/make-license.mjs --licensee="客户A" --mode=pass --days=365
node scripts/lic/make-license.mjs --licensee="客户B" --mode=machine --machine=<客户指纹> --days=365
```

客户侧：`npx diwen-fingerprint` 取本机指纹 → 发给你 → 你把 `.lic` 与口令分别交付。
客户使用：`.lic` 命名为 `diwen.lic` 放项目根目录，`DIWEN_LICENSE_KEY=<口令>` 设为环境变量。

## 三、运行期校验（`env.cjs`，零依赖）

1. 找许可（`DIWEN_LICENSE` → `./diwen.lic` → 包目录）；
2. **Ed25519 验签**（公钥内联）→ 防止伪造/篡改；
3. 校验到期日、`kid` 与 `data.enc` 一致；
4. 机器绑定模式下比对本机指纹；
5. `scrypt(口令 [+ 指纹], salt)` 派生 KEK → 解开包裹的 CEK → AES-256-GCM 解 `data.enc` → 临时目录 → 设 `DIWEN_DATA_DIR`，并导出 `DIWEN_LICENSE_ID / DIWEN_LICENSEE / DIWEN_LICENSE_WATERMARK`。

## 四、实测结果（2026-11-25）

| 用例 | 结果 |
|---|---|
| 正确口令 + 对应许可 | 通过，解出 45 个顶层条目，`roots.json` 就位 |
| 错误口令 | 拒绝：「许可口令不正确…」 |
| 篡改许可字段（licensee） | 拒绝：「许可证签名无效」 |
| 机器绑定 + 本机指纹一致 | 通过 |
| 机器绑定 + 篡改指纹 | 拒绝：「许可证签名无效」 |
| 无许可 | 拒绝并提示 `npx diwen-fingerprint` |

## 五、边界与追责

- **持证者可提取明文**：这是客户端加密的固有极限，不可能根治。
- **可追责**：每张许可带唯一 `id` 与 `watermark`（`sha256(id+licensee)` 前 12 位），运行期导出到环境变量；泄漏样本可回溯到客户。
- **数据级水印**（把客户标识嵌入 `data.enc` 内容）需要**按客户单独打包**，本版未做；若需要可按客户重跑 `rotate-enc.mjs --watermark=<id>` 生成专属副本。
- **口令交付**：口令只在签发时输出一次，台账仅存 `sha256` 前 12 位；遗失只能重发许可。

## 六、轮换与吊销

- **轮换 CEK**：`node scripts/lic/keygen.mjs --force` → 重跑 `rotate-enc.mjs` → 旧许可全部失效（kid 变化），需重发。
- **吊销单个许可**：从 `licenses/issued/` 删除该 `.lic` 记录并在台账标注；由于是离线校验，实际吊销需配合发新版本数据（kid 变更）才能强制生效。

## ��Դ������2026-11-25��

������תΪ**��ȫ��Դ**�����ݲ��ټ��ܡ��������Ž���ΨһҪ���Ǳ����������� **Pondsi**���� LICENSE����

- ���֣����� + Gitee������**ȫ������**��ȫ��Դ�롢���ݡ������ĵ������ԡ�δ���ƻ���docs/ROADMAP-*.md����ǩ��/�������ߡ�
- https://github.com/Pondsi/Diwen ������**�û�����**���ݣ����롢README��ʹ��˵����LICENSE��������
- https://github.com/Pondsi/dsh-diwen �����ã�ԭ open-core �ַ��֣���
- npm��diwen@6.16.0 ��Ϊ���Ű棨���� dist/data.gz ���� gzip���������ɣ���
