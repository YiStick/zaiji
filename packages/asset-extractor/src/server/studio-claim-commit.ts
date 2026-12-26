/** @file 离线资产原子归档落盘、零信任路径包含核验与候选内容哈希复核。 */
import { createHash, randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { computeImagePixelSha256 } from "../pipeline-2d/atlas-slicer.ts";
import {
  formatProvenanceMarkdownRow,
  parseClaimCommitPayload,
  type ClaimCommitPayload,
} from "../shared-schema/extractor-types.ts";

/**
 * 断言目标路径严格位于输出根目录内部（拒绝 .. 越界、根目录自身与跨盘符绝对路径）。
 * @param rootDir 已解析的输出根目录绝对路径。
 * @param targetPath 待校验的子目录或目标文件绝对路径。
 */
export function assertPathContainedInRoot(
  rootDir: string,
  targetPath: string,
): void {
  const rel = relative(rootDir, targetPath);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error("目标归档路径越出受控输出根目录");
  }
}

/** 确保目录存在且本身不是符号链接、NTFS 联接或普通文件。 */
function ensureRealDirectory(dirPath: string): void {
  const existing = lstatSync(dirPath, { throwIfNoEntry: false });
  if (!existing) {
    mkdirSync(dirPath, { recursive: true });
  }
  const verifiedStat = existing ?? lstatSync(dirPath);
  if (verifiedStat.isSymbolicLink() || !verifiedStat.isDirectory()) {
    throw new Error("目标归档目录不可为符号链接或非目录节点");
  }
}

/**
 * 以唯一临时文件写入并原子替换目标文件，重命名异常时自动清理残留临时文件。
 * @param targetFile 目标文件绝对路径。
 * @param content 待落盘字节或 UTF-8 文本。
 * @param renameFn 可选重命名实现（默认 `renameSync`，供异常清理单测注入）。
 */
export function writeFileAtomically(
  targetFile: string,
  content: Uint8Array | string,
  renameFn: (oldPath: string, newPath: string) => void = renameSync,
): void {
  const existing = lstatSync(targetFile, { throwIfNoEntry: false });
  if (existing && (existing.isSymbolicLink() || existing.isDirectory())) {
    throw new Error("拒绝覆盖符号链接或目录节点");
  }
  const tempFile = `${targetFile}.tmp-${process.pid}-${randomUUID()}`;
  try {
    if (typeof content === "string") {
      writeFileSync(tempFile, content, "utf8");
    } else {
      writeFileSync(tempFile, content);
    }
    renameFn(tempFile, targetFile);
  } catch (err) {
    try {
      unlinkSync(tempFile);
    } catch {
      // 忽略清理阶段二次异常，保留原始写入/重命名错误。
    }
    throw err;
  }
}

/**
 * 原子写入目标资产文件并原子更新中文来源登记文档（入口内置零信任契约与路径边界核验）。
 * @param outputRoot 受控资产输出根目录。
 * @param claim 人工核验认领载荷。
 * @param contentBytes 资产原始二进制内容。
 * @returns 已落盘的目标文件路径与来源登记表路径。
 */
export function commitClaimedAssetAtomically(
  outputRoot: string,
  claim: ClaimCommitPayload,
  contentBytes: Uint8Array,
): { readonly targetFile: string; readonly provenanceDoc: string } {
  const verified = parseClaimCommitPayload(claim);
  if (!verified) {
    throw new Error("认领归档参数未通过安全边界校验");
  }
  const rootDir = resolve(outputRoot);
  ensureRealDirectory(rootDir);

  const familyDir = resolve(rootDir, verified.family);
  assertPathContainedInRoot(rootDir, familyDir);
  ensureRealDirectory(familyDir);

  const ext = verified.kind === "3d" ? ".glb" : ".png";
  const targetFile = resolve(familyDir, `${verified.verifiedGameId}${ext}`);
  const provenanceDoc = resolve(familyDir, "资产来源说明.md");
  assertPathContainedInRoot(rootDir, targetFile);
  assertPathContainedInRoot(rootDir, provenanceDoc);

  writeFileAtomically(targetFile, contentBytes);

  const LF = "\n";
  const row = formatProvenanceMarkdownRow(verified);
  const docStat = lstatSync(provenanceDoc, { throwIfNoEntry: false });
  let nextDocText: string;
  if (!docStat) {
    nextDocText = [
      `# ${verified.family} 资产来源与核验登记`,
      "",
      "| 编号路径 | 名称 | 来源包 | 状态 | 提取日期 | SHA-256 |",
      "| :--- | :--- | :--- | :--- | :--- | :--- |",
      row,
      "",
    ].join(LF);
  } else {
    if (docStat.isSymbolicLink() || docStat.isDirectory()) {
      throw new Error("资产来源说明文件不可为符号链接或目录");
    }
    const prev = readFileSync(provenanceDoc, "utf8");
    const sep = prev.endsWith(LF) ? "" : LF;
    nextDocText = `${prev}${sep}${row}${LF}`;
  }
  writeFileAtomically(provenanceDoc, nextDocText);
  return { targetFile, provenanceDoc };
}

/**
 * 核验服务端读取出的候选字节与认领声明哈希一致（兼容原始文件 SHA-256 与 2D 图集 RGBA 像素 SHA-256）。
 * @param claim 经校验的认领载荷。
 * @param bytes 服务端暂存区读取出的真实字节。
 * @returns 哈希匹配时返回 true。
 */
export async function verifyClaimContentHash(
  claim: ClaimCommitPayload,
  bytes: Uint8Array,
): Promise<boolean> {
  const rawSha = createHash("sha256").update(bytes).digest("hex");
  if (rawSha === claim.sha256) return true;
  if (claim.kind !== "2d") return false;
  try {
    const pixelSha = await computeImagePixelSha256(Buffer.from(bytes));
    return pixelSha === claim.sha256;
  } catch {
    return false;
  }
}
