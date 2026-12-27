/** @file 生成崽记应用增量更新专用 Ed25519 密钥对：私钥强制写到仓库外安全路径、防联接逃逸并先锁 Windows ACL 再写私钥。 */
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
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

/** 向上回溯最近已存在祖先目录并解析真实物理路径，拦截经外部目录联接或符号链接指回仓库内的绕过。 */
function resolveRealTargetPath(targetPath: string): string {
  const tail: string[] = [];
  let current = resolve(targetPath);
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    tail.unshift(basename(current));
    current = parent;
  }
  const realBase = existsSync(current) ? realpathSync(current) : current;
  return resolve(realBase, ...tail);
}

/** 判断目标真实物理路径是否落在当前 Git 仓库根目录内部。 */
function isInsideRepo(repoRoot: string, targetPath: string): boolean {
  const realRepo = existsSync(repoRoot) ? realpathSync(repoRoot) : resolve(repoRoot);
  const realTarget = resolveRealTargetPath(targetPath);
  const normRepo = process.platform === 'win32' ? realRepo.toLowerCase() : realRepo;
  const normTarget = process.platform === 'win32' ? realTarget.toLowerCase() : realTarget;
  const rel = relative(normRepo, normTarget);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

/**
 * 使用 Node 原生密码学模块生成 Ed25519 签名密钥对，返回 32 字节原始公钥 Base64 与 PKCS#8 私钥 PEM。
 * @returns 公钥 Base64 与私钥 PEM。
 */
export function generateUpdaterKeypair(): UpdaterKeypair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  if (spkiDer.length !== 44) {
    throw new Error(`意外的 Ed25519 SPKI 长度：${spkiDer.length}`);
  }
  return {
    publicKeyBase64: spkiDer.subarray(12).toString('base64'),
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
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

function lockWindowsPrivateKeyAcl(filePath: string): void {
  const account = process.env.USERDOMAIN
    ? `${process.env.USERDOMAIN}\\${userInfo().username}`
    : userInfo().username;
  execFileSync(
    'icacls',
    [
      filePath,
      '/inheritance:r',
      '/grant:r',
      '*S-1-5-18:(F)',
      '*S-1-5-32-544:(F)',
      `${account}:(R,W)`,
    ],
    { stdio: 'ignore' },
  );
}

/**
 * 将 Ed25519 私钥安全落盘：核验真实物理路径不在仓库内、拒绝符号链接与非强制覆写，
 * Windows 上先创建 0 字节空文件锁定 `icacls` DACL 成功后才写入私钥明文，失败即刻清理空文件。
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
  let existingStat: ReturnType<typeof lstatSync> | null = null;
  try {
    existingStat = lstatSync(resolvedPrivate);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (existingStat) {
    if (existingStat.isSymbolicLink()) {
      throw new Error(`安全红线：目标私钥路径禁止为符号链接：${resolvedPrivate}`);
    }
    if (!existingStat.isFile()) {
      throw new Error(`目标私钥路径不是普通文件：${resolvedPrivate}`);
    }
    if (!options.force) {
      throw new Error(
        `目标私钥文件已存在，已拒绝覆盖以保护既有客户端信任链：${resolvedPrivate}（如确需轮换请显式传 --force）`,
      );
    }
  }

  mkdirSync(dirname(resolvedPrivate), { recursive: true });
  if (isInsideRepo(options.repoRoot, resolvedPrivate)) {
    throw new Error('安全红线：解析父目录真实路径后位于 Git 仓库目录内，已拒绝输出私钥。');
  }

  writeFileSync(resolvedPrivate, '', {
    encoding: 'utf8',
    mode: 0o600,
    flag: options.force ? 'w' : 'wx',
  });
  try {
    if (process.platform === 'win32') {
      lockWindowsPrivateKeyAcl(resolvedPrivate);
    }
    writeFileSync(resolvedPrivate, privateKeyPem, { encoding: 'utf8', mode: 0o600, flag: 'w' });
  } catch (error) {
    try {
      unlinkSync(resolvedPrivate);
    } catch {
      /* 忽略回滚删除异常，向上抛出原始安全错误。 */
    }
    throw error;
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
