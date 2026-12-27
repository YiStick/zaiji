/** @file 发版增量更新打包库：按历史安装目录生成 `ZJDELTA1` 增量 ZIP、完整包副本与 Ed25519 签名清单。 */
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildZipBuffer, type ZipEntryInput } from '../zip-writer.ts';
import { decodeZaijiDelta, encodeZaijiDelta } from './delta-codec.ts';
import {
  APP_UPDATE_MANIFEST_KIND,
  DEFAULT_UPDATER_PUBKEY_PATH,
  MAX_DELTA_DOWNLOAD_BYTES,
  MAX_DELTA_FILE_OPS,
  MAX_FULL_INSTALLER_BYTES,
  UPDATE_ENVELOPE_FORMAT,
  assertNsisBundledExecutable,
  assertPrivateKeyMatchesPubkey,
  collectInstallFiles,
  validateReleaseSemver,
  validateSafeReleaseToken,
} from './pack-update-verify.ts';

/** 发版打包输入参数。 */
export interface PackUpdateOptions {
  /** 新版目标版本号（SemVer，例如 `0.1.1`）。 */
  readonly version: string;
  /** GitHub Release 标签（例如 `v0.1.1`）。 */
  readonly releaseTag: string;
  /** 面向用户的更新日志说明。 */
  readonly notes: string;
  /** 新版解压后的完整安装目录（含 `Zaiji.exe`、`readers/`、`pet-models/`）。 */
  readonly newDir: string;
  /** 新版完整 NSIS 安装包路径。 */
  readonly fullInstallerPath: string;
  /** 历史基准安装目录列表，供生成多代增量补丁。 */
  readonly previousDirs: readonly { readonly version: string; readonly dir: string }[];
  /** Ed25519 PKCS#8 私钥 PEM 文本。 */
  readonly privateKeyPem: string;
  /** 可选仓库验签公钥文件路径（默认核对 `apps/desktop/src-tauri/updater.pub`）。 */
  readonly pubkeyPath?: string;
  /** 产物输出目录（默认 `dist-update/`）。 */
  readonly outDir: string;
}

/** 增量补丁内单文件操作条目。 */
interface DeltaFileOpRecord {
  readonly path: string;
  readonly op: 'patch' | 'replace' | 'delete';
  readonly baseSha256?: string;
  readonly targetSha256?: string;
  readonly patchEntry?: string;
}

/** 打包产出摘要。 */
export interface PackUpdateSummary {
  readonly manifestPath: string;
  readonly fullInstallerAsset: string;
  readonly fullBytes: number;
  readonly deltas: readonly {
    readonly fromVersion: string;
    readonly assetFile: string;
    readonly sizeBytes: number;
    readonly fileOpCount: number;
  }[];
}

function sha256Buffer(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

/** 为单个历史基准目录生成增量补丁 ZIP 并双端验证差分还原一致。 */
function buildDeltaForBase(
  fromVersion: string,
  toVersion: string,
  prevDir: string,
  newFiles: Map<string, Buffer>,
  outDir: string,
) {
  const prevFiles = collectInstallFiles(prevDir);
  const prevExe = prevFiles.get('Zaiji.exe');
  if (!prevExe) throw new Error(`历史基准目录 ${prevDir} 缺少 Zaiji.exe`);
  assertNsisBundledExecutable(prevExe, prevDir);

  const ops: DeltaFileOpRecord[] = [];
  const entries: ZipEntryInput[] = [];

  for (const [rel, targetBytes] of newFiles) {
    const targetSha = sha256Buffer(targetBytes);
    const baseBytes = prevFiles.get(rel);
    if (!baseBytes) {
      const entryName = `replace/${rel}`;
      entries.push({ name: entryName, data: targetBytes });
      ops.push({ path: rel, op: 'replace', targetSha256: targetSha, patchEntry: entryName });
      continue;
    }
    const baseSha = sha256Buffer(baseBytes);
    if (baseSha === targetSha) continue;

    const patchBuf = encodeZaijiDelta(baseBytes, targetBytes);
    if (patchBuf.length < targetBytes.length) {
      const verified = decodeZaijiDelta(baseBytes, patchBuf);
      if (sha256Buffer(verified) !== targetSha) {
        throw new Error(`差分自校验失败：${rel}`);
      }
      const entryName = `patches/${rel}.zjp`;
      entries.push({ name: entryName, data: patchBuf });
      ops.push({
        path: rel,
        op: 'patch',
        baseSha256: baseSha,
        targetSha256: targetSha,
        patchEntry: entryName,
      });
    } else {
      const entryName = `replace/${rel}`;
      entries.push({ name: entryName, data: targetBytes });
      ops.push({ path: rel, op: 'replace', targetSha256: targetSha, patchEntry: entryName });
    }
  }

  for (const rel of prevFiles.keys()) {
    if (!newFiles.has(rel)) ops.push({ path: rel, op: 'delete' });
  }
  if (ops.length === 0 || ops.length > MAX_DELTA_FILE_OPS) {
    throw new Error(
      `基准版本 ${fromVersion} 增量操作数 ${ops.length} 无效（须在 1..=${MAX_DELTA_FILE_OPS} 范围内）。`,
    );
  }
  const assetFile = `zaiji-delta-${fromVersion}-to-${toVersion}.zip`;
  const zipBuffer = buildZipBuffer(entries);
  if (zipBuffer.length > MAX_DELTA_DOWNLOAD_BYTES) {
    throw new Error(`增量包 ${assetFile} 体积超出上限 ${MAX_DELTA_DOWNLOAD_BYTES}。`);
  }
  writeFileSync(join(outDir, assetFile), zipBuffer);
  return {
    fromVersion,
    baseExeSha256: sha256Buffer(prevExe),
    assetFile,
    sizeBytes: zipBuffer.length,
    sha256: sha256Buffer(zipBuffer),
    files: ops,
  };
}

/**
 * 生成完整发布更新产物（增量补丁 ZIP、ASCII 命名完整安装包副本与 Ed25519 签名信封 `update-manifest.json`）。
 * @param options 版本、目录、私钥与输出配置。
 * @returns 打包产物统计摘要。
 */
export function packUpdateRelease(options: PackUpdateOptions): PackUpdateSummary {
  const cleanVersion = validateReleaseSemver(options.version, '目标版本号');
  const cleanReleaseTag = validateSafeReleaseToken(options.releaseTag, 'Release 标签');
  const seenFrom = new Set<string>();
  const cleanPrevDirs = options.previousDirs.map((prev) => {
    const fromVersion = validateReleaseSemver(prev.version, '历史基准版本号');
    if (fromVersion === cleanVersion || seenFrom.has(fromVersion)) {
      throw new Error(`历史基准版本号重复或与目标版本号相同：${fromVersion}`);
    }
    seenFrom.add(fromVersion);
    return { version: fromVersion, dir: resolve(prev.dir) };
  });
  assertPrivateKeyMatchesPubkey(
    options.privateKeyPem,
    options.pubkeyPath ?? DEFAULT_UPDATER_PUBKEY_PATH,
  );

  mkdirSync(options.outDir, { recursive: true });
  const newFiles = collectInstallFiles(resolve(options.newDir));
  const newExe = newFiles.get('Zaiji.exe');
  if (!newExe) throw new Error(`新版目录 ${options.newDir} 缺少 Zaiji.exe`);
  assertNsisBundledExecutable(newExe, options.newDir);
  const fullAssetFile = `zaiji-${cleanVersion}-x64-setup.exe`;
  const fullDest = join(options.outDir, fullAssetFile);
  copyFileSync(resolve(options.fullInstallerPath), fullDest);
  const fullBytes = readFileSync(fullDest);
  if (fullBytes.length === 0 || fullBytes.length > MAX_FULL_INSTALLER_BYTES) {
    throw new Error(`完整安装包体积超出客户端上限 ${MAX_FULL_INSTALLER_BYTES}。`);
  }

  const deltas = cleanPrevDirs.map((prev) =>
    buildDeltaForBase(prev.version, cleanVersion, prev.dir, newFiles, options.outDir),
  );
  const manifest = {
    kind: APP_UPDATE_MANIFEST_KIND,
    schemaVersion: 1,
    version: cleanVersion,
    publishedAt: new Date().toISOString(),
    notes: options.notes,
    releaseTag: cleanReleaseTag,
    fullInstaller: {
      assetFile: fullAssetFile,
      sizeBytes: fullBytes.length,
      sha256: sha256Buffer(fullBytes),
    },
    deltas,
  };
  const payload = JSON.stringify(manifest);
  const privateKey = createPrivateKey(options.privateKeyPem);
  const signature = sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64');
  const envelope = { format: UPDATE_ENVELOPE_FORMAT, payload, signature };
  const manifestPath = join(options.outDir, 'update-manifest.json');
  writeFileSync(manifestPath, `${JSON.stringify(envelope, null, 2)}\n`, 'utf8');

  return {
    manifestPath,
    fullInstallerAsset: fullAssetFile,
    fullBytes: fullBytes.length,
    deltas: deltas.map((d) => ({
      fromVersion: d.fromVersion,
      assetFile: d.assetFile,
      sizeBytes: d.sizeBytes,
      fileOpCount: d.files.length,
    })),
  };
}
