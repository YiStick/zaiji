/** @file 生成崽记应用增量更新专用 Ed25519 密钥对：私钥强制写到仓库外安全路径，公钥可写入 `updater.pub`。 */
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ed25519 密钥对生成结果（公钥为 32 字节原始公钥的 Base64，私钥为 PKCS#8 PEM）。 */
export interface UpdaterKeypair {
  readonly publicKeyBase64: string;
  readonly privateKeyPem: string;
}

/** 判断目标路径是否落在当前 Git 仓库根目录内部。 */
function isInsideRepo(repoRoot: string, targetPath: string): boolean {
  const rel = relative(resolve(repoRoot), resolve(targetPath));
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

/**
 * 使用 Node 原生密码学模块生成 Ed25519 签名密钥对，返回 32 字节原始公钥 Base64 与 PKCS#8 私钥 PEM。
 * @returns 公钥 Base64 与私钥 PEM。
 */
export function generateUpdaterKeypair(): UpdaterKeypair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  // Ed25519 SPKI DER 固定为 12 字节算法头 + 32 字节原始公钥。
  if (spkiDer.length !== 44) {
    throw new Error(`意外的 Ed25519 SPKI 长度：${spkiDer.length}`);
  }
  const rawPublicKey = spkiDer.subarray(12);
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  return {
    publicKeyBase64: rawPublicKey.toString('base64'),
    privateKeyPem,
  };
}

/** 格式化写入 `apps/desktop/src-tauri/updater.pub` 的带中文说明文本。 */
export function formatPubkeyFileContent(publicKeyBase64: string): string {
  return [
    '# 崽记应用增量更新 Ed25519 发布公钥（单行 Base64，解码后为 32 字节原始公钥）。',
    '# 对应私钥必须保存在仓库外或 GitHub Actions Secrets（ZAIJI_UPDATER_PRIVATE_KEY），严禁提交入库。',
    publicKeyBase64.trim(),
    '',
  ].join('\n');
}

function runCli(): void {
  const args = process.argv.slice(2);
  const readFlag = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const privateOut = readFlag('--private-out');
  if (!privateOut) {
    throw new Error(
      '用法：pnpm update:keygen --private-out <仓库外私钥保存路径.pem> [--write-pubkey]',
    );
  }
  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
  const resolvedPrivate = resolve(privateOut);
  if (isInsideRepo(repoRoot, resolvedPrivate)) {
    throw new Error('安全红线：禁止将 Ed25519 签名私钥输出到 Git 仓库目录内，请选择仓库外路径。');
  }
  const pair = generateUpdaterKeypair();
  mkdirSync(dirname(resolvedPrivate), { recursive: true });
  writeFileSync(resolvedPrivate, pair.privateKeyPem, { encoding: 'utf8', mode: 0o600 });
  console.log(`[update:keygen] 私钥已安全写入：${resolvedPrivate}`);
  console.log(`[update:keygen] 公钥（Base64）：${pair.publicKeyBase64}`);

  if (args.includes('--write-pubkey')) {
    const pubPath = resolve(repoRoot, 'apps/desktop/src-tauri/updater.pub');
    writeFileSync(pubPath, formatPubkeyFileContent(pair.publicKeyBase64), 'utf8');
    console.log(`[update:keygen] 公钥已写入：${pubPath}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
