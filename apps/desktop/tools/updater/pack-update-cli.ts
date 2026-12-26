/** @file 发版增量更新打包命令行入口（供 `pnpm pack:update` 调用），强制校验私钥与仓库公钥匹配。 */
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packUpdateRelease } from './pack-update.ts';

/**
 * 核验签名私钥导出的 Ed25519 公钥是否与目标 `updater.pub` 一致，防止误用错私钥导致旧客户端验签失败。
 * @param privateKeyPem Ed25519 PKCS#8 私钥 PEM 文本。
 * @param pubkeyPath 仓库公钥文件路径（默认 `apps/desktop/src-tauri/updater.pub`）。
 * @returns 校验通过的 32 字节原始公钥 Base64。
 */
export function assertPrivateKeyMatchesPubkey(privateKeyPem: string, pubkeyPath: string): string {
  const pubLines = readFileSync(resolve(pubkeyPath), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
  const expectedPub = pubLines[0];
  if (!expectedPub) {
    throw new Error(`公钥文件 ${pubkeyPath} 缺少有效 Ed25519 公钥行，已中止打包。`);
  }
  const spkiDer = createPublicKey(createPrivateKey(privateKeyPem)).export({
    type: 'spki',
    format: 'der',
  });
  if (spkiDer.length !== 44) {
    throw new Error(`签名私钥不是合法 Ed25519 密钥（SPKI 长度 ${spkiDer.length}）。`);
  }
  const derivedPub = spkiDer.subarray(12).toString('base64');
  if (derivedPub !== expectedPub) {
    throw new Error(
      `签名私钥与公钥文件不匹配（防止旧版客户端验签失败已中止）：\n` +
        `  预期公钥（${pubkeyPath}）：${expectedPub}\n` +
        `  私钥导出公钥：${derivedPub}`,
    );
  }
  return derivedPub;
}

/**
 * 解析 `--prev-dir <版本>=<目录路径>` 参数，仅按首个 `=` 切分以完整保留含 `=` 的本地目录路径。
 * @param raw 原始参数文本。
 * @returns 版本号与基准目录对。
 */
export function parsePrevDirArg(raw: string): { version: string; dir: string } {
  const eq = raw.indexOf('=');
  const ver = eq > 0 ? raw.slice(0, eq).trim() : '';
  const dir = eq > 0 ? raw.slice(eq + 1).trim() : '';
  if (!ver || !dir) {
    throw new Error('--prev-dir 格式必须为 <版本>=<解压目录>');
  }
  return { version: ver, dir };
}

/** 解析命令行参数并执行发版增量更新产物生成。 */
function runCli(): void {
  const args = process.argv.slice(2);
  const readFlag = (flag: string): string | undefined => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const prevDirs: { version: string; dir: string }[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--prev-dir' && args[i + 1]) {
      prevDirs.push(parsePrevDirArg(args[i + 1]!));
    }
  }
  const version = readFlag('--version');
  const newDir = readFlag('--new-dir');
  const fullInstallerPath = readFlag('--full-installer');
  if (!version || !newDir || !fullInstallerPath) {
    throw new Error(
      '用法：pnpm pack:update --version <0.1.1> --new-dir <新版目录> --full-installer <setup.exe> [--prev-dir <0.1.0>=<旧目录>] [--private-key <私钥.pem>] [--pubkey <updater.pub>] [--out <目录>]',
    );
  }
  const keyFile = readFlag('--private-key');
  const privateKeyPem = keyFile
    ? readFileSync(resolve(keyFile), 'utf8')
    : process.env.ZAIJI_UPDATER_PRIVATE_KEY;
  if (!privateKeyPem) {
    throw new Error('缺少签名私钥：请传入 --private-key 或设置环境变量 ZAIJI_UPDATER_PRIVATE_KEY');
  }
  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
  const pubkeyPath =
    readFlag('--pubkey') ?? resolve(repoRoot, 'apps/desktop/src-tauri/updater.pub');
  assertPrivateKeyMatchesPubkey(privateKeyPem, pubkeyPath);

  const notesFile = readFlag('--notes-file');
  const notes = notesFile
    ? readFileSync(resolve(notesFile), 'utf8').trim()
    : (readFlag('--notes') ?? '');
  if (notesFile && !notes) {
    throw new Error(`更新说明文件为空：${notesFile}`);
  }
  const summary = packUpdateRelease({
    version,
    releaseTag: readFlag('--release-tag') ?? `v${version}`,
    notes,
    newDir,
    fullInstallerPath,
    previousDirs: prevDirs,
    privateKeyPem,
    outDir: resolve(readFlag('--out') ?? 'dist-update'),
  });
  console.log(JSON.stringify(summary, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
