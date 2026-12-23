/** @file 共用静态资源目录边界、内容哈希及原子缓存写入，不跟随目录联接。 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

/** 判断路径是否落在指定根内。@param parent 父路径。@param child 目标路径。@returns 是否相同或为后代。 */
export function containsAssetPath(parent: string, child: string): boolean {
  /** path 是相对路径，父级和绝对路径均不属于根内。 */
  const path = relative(resolve(parent), resolve(child));
  return (
    path === '' ||
    (!isAbsolute(path) && path !== '..' && !path.startsWith('..\\') && !path.startsWith('../'))
  );
}

/** 拒绝互相包含的源和输出目录。@param source 原始目录。@param output 生成目录。@returns 无返回值。 */
export function assertAssetDirectories(source: string, output: string): void {
  if (containsAssetPath(source, output) || containsAssetPath(output, source))
    throw new Error('原始资源与构建副本目录不能重叠');
}

/** 列出普通文件并拒绝重解析链接。@param directory 资源目录。@returns 使用正斜杠的相对路径。 */
export function listAssetFiles(directory: string): string[] {
  if (lstatSync(directory).isSymbolicLink())
    throw new Error(`资源目录不能是符号链接：${directory}`);
  /** entries 为目录内全部条目；源文件按相对路径排序，保证生成结果稳定。 */
  const entries = readdirSync(directory, { recursive: true, withFileTypes: true });
  if (entries.some((entry) => entry.isSymbolicLink()))
    throw new Error(`资源目录包含符号链接：${directory}`);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
}

/** 计算内容校验值。@param bytes 文件字节。@returns 完整 SHA-256，不依赖修改时间。 */
export function assetHash(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 在写入前拒绝生成目录的链接祖先。@param directory 目标目录。@returns 无返回值。 */
export function ensureAssetDirectory(directory: string): void {
  /** current、parent 从目标逐层检查现有祖先，创建目录之前先拒绝越界联接。 */
  let current = resolve(directory);
  while (true) {
    if (existsSync(current) && lstatSync(current).isSymbolicLink())
      throw new Error(`生成目录不能经过符号链接：${current}`);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  mkdirSync(directory, { recursive: true });
}

/** 按内容复用缓存，变化时同目录原子替换。@param file 输出文件。@param bytes 最终字节。@returns 是否写入。 */
export function writeAssetFile(file: string, bytes: Buffer | string): boolean {
  /** data、temporary 是最终字节及同目录临时文件，原件不作为输出目标。 */
  const data = typeof bytes === 'string' ? Buffer.from(bytes) : bytes;
  if (existsSync(file) && readFileSync(file).equals(data)) return false;
  ensureAssetDirectory(dirname(file));
  const temporary = `${file}.pending-${randomUUID()}`;
  try {
    writeFileSync(temporary, data);
    renameSync(temporary, file);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
  return true;
}
