/** @file 生成内容寻址图片、按家族加载的地址映射及经过引用核对的 public 发布副本。 */
import { readFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  assertAssetDirectories,
  assetHash,
  ensureAssetDirectory,
  listAssetFiles,
  writeAssetFile,
} from './asset-files.ts';
import { mapAssetWork } from './asset-work.ts';
import { cachedPng } from './image-cache.ts';
import { imageThumbnailBounds, isPublishedImage } from './image-policy.ts';
import {
  glbAssetDependencies,
  keepPublishedFile,
  runtimeAssetReferences,
} from './image-references.ts';
import { stripPngXmp } from './png-metadata.ts';
import type { EncodedImage, PublishedImageRecord } from './image-types.ts';

/** 输出必须是专用生成目录，第四阶段明确开启后才使用缩略图策略。 */
export interface ImagePublicationOptions {
  /** 工程根，供运行引用扫描使用。 */ root: string;
  /** 只读的原始 public。 */ source: string;
  /** 专用发布目录。 */ output: string;
  /** 已验证编码结果缓存。 */ codecCache: string;
  /** 是否评估三倍缩略图。 */ thumbnails?: boolean;
}

/** 发布结果仅作为开发报告保存，报告本身不进入安装包。 */
export interface ImagePublication {
  /** 家族内逻辑文件名到真实文件名的映射。 */ aliases: Record<string, Record<string, string>>;
  /** 每个逻辑图片的尺寸、格式和校验信息。 */ records: PublishedImageRecord[];
  /** 保持原地址的运行依赖及来源许可文本。 */ preserved: {
    file: string;
    sha256: string;
    bytes: number;
  }[];
  /** 没有运行引用的原稿或维护输出。 */ excluded: string[];
  /** 各阶段文件数量与真实字节数。 */ stats: {
    images: number;
    uniqueImages: number;
    beforeBytes: number;
    encodedBytes: number;
    imageBytes: number;
    publishedBytes: number;
    converted: number;
    resized: number;
    excludedFiles: number;
  };
}

/** 准备最终副本。@param options 独立目录及发布策略。@returns 全量映射和统计。 */
export async function prepareImagePublication(
  options: ImagePublicationOptions,
): Promise<ImagePublication> {
  /** source、output、codecCache 规范化后分别校验，互不包含。 */
  const source = resolve(options.source);
  const output = resolve(options.output);
  const codecCache = resolve(options.codecCache);
  assertAssetDirectories(source, output);
  assertAssetDirectories(source, codecCache);
  assertAssetDirectories(output, codecCache);
  ensureAssetDirectory(output);
  ensureAssetDirectory(codecCache);
  /** previous 在写入前检查输出目录的所有原有条目，包括可能越界的联接。 */
  const previous = listAssetFiles(output);
  /** files、references、dependencies 是源文件、运行引用和模型原地址依赖。 */
  const files = listAssetFiles(source);
  const references = runtimeAssetReferences(options.root, source);
  const dependencies = glbAssetDependencies(
    source,
    [...references].filter((file) => file.endsWith('.glb')),
  );
  for (const file of dependencies) references.add(file);
  /** images 保存有序输入，mappedImages 用于常数时间查找，pending 合并重复编码。 */
  const images = files.filter((file) => isPublishedImage(file) && !dependencies.has(file));
  const mappedImages = new Set(images);
  const pending = new Map<string, Promise<EncodedImage>>();
  /** expected、publishedHashes 用于输出核对；截断哈希碰撞会明确失败。 */
  const expected = new Set<string>();
  const publishedHashes = new Map<string, string>();
  /** startedAt、completed 用于大批量构建阶段输出编码进度，避免 CI 长时间无日志误判卡死。 */
  const startedAt = performance.now();
  let completed = 0;
  /** records 顺序与逻辑输入一致，不因并发完成时间改变。 */
  const records = await mapAssetWork(images, async (file) => {
    /** input、key、bounds 是元数据清理副本、编码身份和可选物理尺寸边界。 */
    const input = stripPngXmp(readFileSync(join(source, file)));
    const bounds = options.thumbnails ? imageThumbnailBounds(file) : undefined;
    const key = assetHash(Buffer.concat([input, Buffer.from(JSON.stringify(bounds ?? null))]));
    let task = pending.get(key);
    if (!task) {
      task = (async () => {
        /** full、thumbnail 都经过像素核对，缩略图节省不足 5% 时采用原尺寸结果。 */
        const full = await cachedPng(input, codecCache);
        if (!bounds || (full.width <= bounds.width && full.height <= bounds.height)) return full;
        const thumbnail = await cachedPng(input, codecCache, bounds);
        return thumbnail.data.length < full.data.length * 0.95 ? thumbnail : full;
      })();
      pending.set(key, task);
    }
    /** image、hash、published 是实际发布内容及地址，原图保持在源目录。 */
    const image = await task;
    completed += 1;
    if (images.length >= 500 && (completed % 500 === 0 || completed === images.length)) {
      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      console.info(`[图片发布] 编码进度 ${completed}/${images.length}（${elapsedSec}s）`);
    }
    const hash = assetHash(image.data);
    const published = `assets/images/${hash.slice(0, 24)}.${image.format}`;
    /** previousHash 表示同批已有逻辑编号发布了这个内容地址。 */
    const previousHash = publishedHashes.get(published);
    if (previousHash === undefined) {
      writeAssetFile(join(output, published), image.data);
      publishedHashes.set(published, hash);
      expected.add(published);
    } else if (previousHash !== hash) {
      throw new Error('发布图片内容地址冲突');
    }
    return {
      logical: file,
      published,
      sourceBytes: input.length,
      bytes: image.data.length,
      sourceWidth: image.sourceWidth,
      sourceHeight: image.sourceHeight,
      width: image.width,
      height: image.height,
      pixelHash: image.pixelHash,
      sha256: hash,
      resized: image.resized,
      reason: image.reason,
    };
  });
  /** aliases、preserved、excluded 是类别映射、必要原地址文件和未分发维护输出。 */
  const aliases: ImagePublication['aliases'] = {};
  const preserved: ImagePublication['preserved'] = [];
  const excluded: string[] = [];
  for (const record of records) {
    /** family、name、published 拆开逻辑类别、文件名和内容寻址文件名。 */
    const [, family, name] = record.logical.split('/');
    const published = record.published.slice('assets/images/'.length);
    (aliases[family] ??= {})[name] = published;
  }
  for (const file of files) {
    if (mappedImages.has(file)) continue;
    if (!keepPublishedFile(file, references)) {
      excluded.push(file);
      continue;
    }
    /** input、bytes 对保留原地址的 PNG 仅去 XMP，动画和模型保持原字节。 */
    const input = readFileSync(join(source, file));
    const bytes = file.endsWith('.png') ? stripPngXmp(input) : input;
    expected.add(file);
    writeAssetFile(join(output, file), bytes);
    preserved.push({ file, sha256: assetHash(bytes), bytes: bytes.length });
  }
  // 仅当有旧文件待删时复核当前输出树，避免在并发编码期间出现的联接越界。
  if (previous.some((file) => !expected.has(file))) {
    for (const file of listAssetFiles(output))
      if (!expected.has(file)) unlinkSync(join(output, file));
  }
  /** unique、imageBytes 统计真正写入的图片，重复逻辑编号各自保留映射。 */
  const unique = new Map(records.map((record) => [record.published, record.bytes]));
  const imageBytes = [...unique.values()].reduce((sum, bytes) => sum + bytes, 0);
  return {
    aliases,
    records,
    preserved,
    excluded,
    stats: {
      images: records.length,
      uniqueImages: unique.size,
      beforeBytes: records.reduce((sum, record) => sum + record.sourceBytes, 0),
      encodedBytes: records.reduce((sum, record) => sum + record.bytes, 0),
      imageBytes,
      publishedBytes: imageBytes + preserved.reduce((sum, record) => sum + record.bytes, 0),
      converted: records.filter((record) => record.published.endsWith('.webp')).length,
      resized: records.filter((record) => record.resized).length,
      excludedFiles: excluded.length,
    },
  };
}
