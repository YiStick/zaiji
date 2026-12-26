/** @file 发版增量更新打包库：按历史安装目录生成 `ZJDELTA1` 增量 ZIP、完整包副本与 Ed25519 签名清单。 */
import { createHash, createPrivateKey, sign } from 'node:crypto';
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { buildZipBuffer, type ZipEntryInput } from '../zip-writer.ts';
import { decodeZaijiDelta, encodeZaijiDelta } from './delta-codec.ts';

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

/** 仅收集允许纳入增量同步的普通实体应用文件（拒绝任何符号链接与目录联接逃逸）。 */
function collectInstallFiles(rootDir: string): Map<string, Buffer> {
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
  if (ops.length === 0) {
    throw new Error(`基准版本 ${fromVersion} 与新版本 ${toVersion} 文件完全一致，无需生成增量包。`);
  }

  const assetFile = `zaiji-delta-${fromVersion}-to-${toVersion}.zip`;
  const zipBuffer = buildZipBuffer(entries);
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
  mkdirSync(options.outDir, { recursive: true });
  const newFiles = collectInstallFiles(resolve(options.newDir));
  if (!newFiles.has('Zaiji.exe')) {
    throw new Error(`新版目录 ${options.newDir} 缺少 Zaiji.exe`);
  }
  const fullAssetFile = `zaiji-${options.version}-x64-setup.exe`;
  const fullDest = join(options.outDir, fullAssetFile);
  copyFileSync(resolve(options.fullInstallerPath), fullDest);
  const fullBytes = readFileSync(fullDest);

  const deltas = options.previousDirs.map((prev) =>
    buildDeltaForBase(prev.version, options.version, resolve(prev.dir), newFiles, options.outDir),
  );
  const manifest = {
    schemaVersion: 1,
    version: options.version,
    publishedAt: new Date().toISOString(),
    notes: options.notes,
    releaseTag: options.releaseTag,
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
  const envelope = { format: 'zaiji-update-envelope-v1', payload, signature };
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
