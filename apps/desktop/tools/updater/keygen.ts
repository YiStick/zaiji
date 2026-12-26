/** @file 生成崽记应用增量更新专用 Ed25519 密钥对：私钥强制写到仓库外安全路径、防静默覆写并收紧 Windows ACL。 */
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ed25519 密钥对生成结果（公钥为 32 字节原始公钥的 Base64，私钥为 PKCS#8 PEM）。 */
export interface UpdaterKeypair {
  readonly publicKeyBase64: string;
  readonly privateKeyPem: string;
}

/** 私钥安全落盘选项。 */
export interface WritePrivateKeyOptions {
  /** 仓库根目录绝对路径，用于拦截私钥误写入 Git 仓库内。 */
  readonly repoRoot: string;
  /** 是否显式允许覆盖既有私钥文件（默认 false，使用 `wx` 独占创建）。 */
  readonly force?: boolean;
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

/**
 * 将 Ed25519 私钥安全落盘：拒绝仓库内路径、默认拒绝覆写既有私钥，并在 Windows 上通过 `icacls` 剥离继承仅保留当前用户与管理员读写。
 * @param targetPath 私钥输出路径。
 * @param privateKeyPem PKCS#8 私钥文本。
 * @param options 仓库根目录与覆盖开关。
 */
export function writePrivateKeySecurely(
  targetPath: string,
  privateKeyPem: string,
  options: WritePrivateKeyOptions,
): string {
  const resolvedPrivate = resolve(targetPath);
  if (isInsideRepo(options.repoRoot, resolvedPrivate)) {
    throw new Error('安全红线：禁止将 Ed25519 签名私钥输出到 Git 仓库目录内，请选择仓库外路径。');
  }
  if (!options.force && existsSync(resolvedPrivate)) {
    throw new Error(
      `目标私钥文件已存在，已拒绝覆盖以保护既有客户端信任链：${resolvedPrivate}（如确需轮换请显式传 --force）`,
    );
  }
  mkdirSync(dirname(resolvedPrivate), { recursive: true });
  writeFileSync(resolvedPrivate, privateKeyPem, {
    encoding: 'utf8',
    mode: 0o600,
    flag: options.force ? 'w' : 'wx',
  });
  if (process.platform === 'win32') {
    const account = process.env.USERDOMAIN
      ? `${process.env.USERDOMAIN}\\${userInfo().username}`
      : userInfo().username;
    execFileSync(
      'icacls',
      [
        resolvedPrivate,
        '/inheritance:r',
        '/grant:r',
        '*S-1-5-18:(F)',
        '*S-1-5-32-544:(F)',
        `${account}:(R,W)`,
      ],
      { stdio: 'ignore' },
    );
  }
  return resolvedPrivate;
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
      '用法：pnpm update:keygen --private-out <仓库外私钥保存路径.pem> [--write-pubkey] [--force]',
    );
  }
  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
  const pair = generateUpdaterKeypair();
  const resolvedPrivate = writePrivateKeySecurely(privateOut, pair.privateKeyPem, {
    repoRoot,
    force: args.includes('--force'),
  });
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
