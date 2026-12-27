/** @file 发版增量更新与桌宠目录签名前置校验器：SemVer、Release 标签、公私钥配对与 NSIS 封装标记核验。 */
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 应用增量更新签名信封格式标识（与 Rust `updater::manifest::ENVELOPE_FORMAT` 严格一致）。 */
export const UPDATE_ENVELOPE_FORMAT = 'zaiji-update-envelope-v1' as const;
/** 应用增量更新签名载荷固定域分离标识。 */
export const APP_UPDATE_MANIFEST_KIND = 'zaiji-app-update' as const;
/** 桌崽远程模型目录签名载荷固定域分离标识。 */
export const PET_CATALOG_MANIFEST_KIND = 'zaiji-pet-catalog' as const;
/** 单份增量补丁包最大允许字节数（250 MiB，与 Rust `MAX_DELTA_DOWNLOAD_BYTES` 严格一致）。 */
export const MAX_DELTA_DOWNLOAD_BYTES = 250 * 1024 * 1024;
/** 单份完整覆盖安装包最大允许字节数（350 MiB，与 Rust `MAX_FULL_INSTALLER_BYTES` 严格一致）。 */
export const MAX_FULL_INSTALLER_BYTES = 350 * 1024 * 1024;
/** 单份增量补丁允许的最大文件操作条目数（与 Rust `manifest_validate.rs` 256 上限严格一致）。 */
export const MAX_DELTA_FILE_OPS = 256;

/** 仓库内置默认发布验签公钥路径（`apps/desktop/src-tauri/updater.pub`）。 */
export const DEFAULT_UPDATER_PUBKEY_PATH = resolve(
  fileURLToPath(new URL('../../../../', import.meta.url)),
  'apps/desktop/src-tauri/updater.pub',
);

const STRICT_RELEASE_SEMVER_RE =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:alpha|beta|rc|test)\.[1-9]\d*)?$/;
const SAFE_RELEASE_TOKEN_RE = /^[A-Za-z0-9._-]{1,120}$/;
const TAURI_UNK_MARKER = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK', 'ascii');
const TAURI_NSS_MARKER = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_NSS', 'ascii');

/**
 * 校验发版或模型包版本号：严禁带前导 `v`，必须符合标准无前导零 SemVer。
 * @param raw 待校验版本号。
 * @param label 错误提示字段名。
 * @returns 去除首尾空白的合法版本号。
 */
export function validateReleaseSemver(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('v') || trimmed.startsWith('V')) {
    throw new Error(`${label}禁止包含前导 v（请传入纯 SemVer，如 0.1.1）：${raw}`);
  }
  if (!STRICT_RELEASE_SEMVER_RE.test(trimmed)) {
    throw new Error(`${label}不符合严格 SemVer 规范（x.y.z 或 x.y.z-(alpha|beta|rc).N）：${raw}`);
  }
  return trimmed;
}

/**
 * 校验 GitHub Release 标签或资产文件名，与客户端 Rust `validate_safe_token` 严格对齐。
 * @param raw 待校验标签。
 * @param label 错误提示字段名。
 * @returns 去除首尾空白的安全标签。
 */
export function validateSafeReleaseToken(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('..') ||
    !SAFE_RELEASE_TOKEN_RE.test(trimmed)
  ) {
    throw new Error(`${label}包含非法字符或路径段：${raw}`);
  }
  return trimmed;
}

/**
 * 核验签名私钥导出的 Ed25519 公钥是否与目标 `updater.pub` 一致，防止误用错私钥导致客户端验签失败。
 * @param privateKeyPem Ed25519 PKCS#8 私钥 PEM 文本。
 * @param pubkeyPath 仓库公钥文件路径（默认 `apps/desktop/src-tauri/updater.pub`）。
 * @returns 校验通过的 32 字节原始公钥 Base64。
 */
export function assertPrivateKeyMatchesPubkey(
  privateKeyPem: string,
  pubkeyPath: string = DEFAULT_UPDATER_PUBKEY_PATH,
): string {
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
 * 核验参与增量差分的主程序 `Zaiji.exe` 确系从 NSIS 安装包解包提取（含 `__TAURI_BUNDLE_TYPE_VAR_NSS`），
 * 严防误拿 `target/release` 未封装的 `__TAURI_BUNDLE_TYPE_VAR_UNK` 原始二进制导致全量用户哈希失配。
 * @param exeBytes `Zaiji.exe` 完整字节。
 * @param dirLabel 所在目录描述。
 */
export function assertNsisBundledExecutable(exeBytes: Buffer, dirLabel: string): void {
  if (exeBytes.includes(TAURI_UNK_MARKER)) {
    throw new Error(
      `目录 ${dirLabel} 中的 Zaiji.exe 含未封装标记 __TAURI_BUNDLE_TYPE_VAR_UNK，严禁直接使用 target/release 原始编译产物，请使用 7-Zip 解压 NSIS 安装包后的目录。`,
    );
  }
  if (!exeBytes.includes(TAURI_NSS_MARKER)) {
    throw new Error(
      `目录 ${dirLabel} 中的 Zaiji.exe 缺少 NSIS 安装包封装标记 __TAURI_BUNDLE_TYPE_VAR_NSS。`,
    );
  }
}

/** 仅收集允许纳入增量同步的普通实体应用文件（拒绝任何符号链接与目录联接逃逸）。 */
export function collectInstallFiles(rootDir: string): Map<string, Buffer> {
  const realRoot = realpathSync(rootDir);
  const result = new Map<string, Buffer>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      if (name.startsWith('.') || name === 'uninstall.exe' || name === '$PLUGINSDIR') continue;
      const full = join(dir, name);
      const info = lstatSync(full);
      if (info.isSymbolicLink()) {
        throw new Error(`发版打包目录拒绝符号链接：${full}`);
      }
      const realFull = realpathSync(full);
      const relReal = relative(realRoot, realFull);
      if (relReal === '..' || relReal.startsWith(`..${sep}`) || isAbsolute(relReal)) {
        throw new Error(`发版打包目录检测到重解析点越界：${full}`);
      }
      if (info.isDirectory()) {
        walk(full);
      } else if (info.isFile()) {
        const rel = relative(rootDir, full).replace(/\\/g, '/');
        if (rel === 'Zaiji.exe' || rel.startsWith('readers/') || rel.startsWith('pet-models/')) {
          result.set(rel, readFileSync(full));
        }
      }
    }
  };
  walk(rootDir);
  return result;
}
