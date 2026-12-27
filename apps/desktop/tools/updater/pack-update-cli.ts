/** @file 发版增量更新打包命令行入口（供 `pnpm pack:update` 调用），强制校验私钥与仓库公钥匹配。 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packUpdateRelease } from './pack-update.ts';
import {
  DEFAULT_UPDATER_PUBKEY_PATH,
  assertPrivateKeyMatchesPubkey,
} from './pack-update-verify.ts';

export { assertPrivateKeyMatchesPubkey };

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
  const pubkeyPath = readFlag('--pubkey') ?? DEFAULT_UPDATER_PUBKEY_PATH;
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
    pubkeyPath,
    outDir: resolve(readFlag('--out') ?? 'dist-update'),
  });
  console.log(JSON.stringify(summary, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
