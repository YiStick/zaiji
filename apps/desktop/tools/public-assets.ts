/** @file 同步静态资源的无损构建副本，以内容比对复用缓存且始终保留原始素材。 */
import { readFileSync, unlinkSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { stripPngXmp } from './png-metadata.ts';
import {
  assertAssetDirectories,
  ensureAssetDirectory,
  listAssetFiles,
  writeAssetFile,
} from './asset-files.ts';

/** 一次同步的统计，不包含任何账号数据或图片元数据内容。 */
export interface PublicAssetStats {
  /** 本次源目录的文件数量。 */
  files: number;
  /** 实际移除过 XMP 的图片数量。 */
  optimizedFiles: number;
  /** 从构建副本中省去的字节数。 */
  removedBytes: number;
  /** 本次新增或更新的缓存文件数。 */
  writtenFiles: number;
}

/**
 * 从原始目录重建完整、路径不变的资源视图；仅清理生成目录中的过期文件。
 * @param sourceDirectory 只读的原始素材目录。
 * @param cacheDirectory 专用于生成副本的目录，必须与原始目录互不包含。
 * @returns 图片减量和缓存复用统计。
 */
export function preparePublicAssets(
  sourceDirectory: string,
  cacheDirectory: string,
): PublicAssetStats {
  /** source、cache 为规范化路径，避免意外覆盖或递归读取源素材。 */
  const source = resolve(sourceDirectory);
  const cache = resolve(cacheDirectory);
  assertAssetDirectories(source, cache);
  ensureAssetDirectory(cache);
  /** files、cachedFiles、expected 分别为当前源文件、旧副本和有效文件集合。 */
  const files = listAssetFiles(source);
  const cachedFiles = listAssetFiles(cache);
  const expected = new Set(files);
  /** stats 汇总本次生成和复用情况。 */
  const stats: PublicAssetStats = {
    files: files.length,
    optimizedFiles: 0,
    removedBytes: 0,
    writtenFiles: 0,
  };
  for (const file of files) {
    /** original 为只读源字节，optimized 仅对 PNG 尝试移除 Adobe XMP。 */
    const original = readFileSync(join(source, file));
    const optimized = extname(file).toLowerCase() === '.png' ? stripPngXmp(original) : original;
    stats.removedBytes += original.length - optimized.length;
    if (optimized.length !== original.length) stats.optimizedFiles++;
    if (writeAssetFile(join(cache, file), optimized)) stats.writtenFiles++;
  }
  for (const file of cachedFiles) {
    if (!expected.has(file)) unlinkSync(join(cache, file));
  }
  return stats;
}
