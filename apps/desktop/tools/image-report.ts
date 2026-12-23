/** @file 校验资源发布报告的路径、尺寸、别名和哈希，不把 JSON 直接断言为可信对象。 */
import { readFileSync } from 'node:fs';
import type { ImagePublication } from './image-publication.ts';

/** 收窄普通对象。@param value 未知值。@returns 字段对象或空值。 */
function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
/** 验证相对路径。@param value 未知路径。@returns 是否为 public 内普通文件。 */
function path(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    !value.startsWith('/') &&
    !value.includes('\\') &&
    !value.includes(':') &&
    !value.split('/').includes('..')
  );
}
/** 验证哈希。@param value 未知校验值。@returns 是否为完整 SHA-256。 */
function hash(value: unknown): boolean {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

/** 校验报告。@param value 未知 JSON。@returns 是否满足完整内部格式。 */
function valid(value: unknown): value is ImagePublication {
  /** report、aliases、stats 为需要逐项核实的对象。 */
  const report = object(value);
  const aliases = object(report?.aliases);
  const stats = object(report?.stats);
  if (
    !report ||
    !aliases ||
    !stats ||
    !Array.isArray(report.records) ||
    !Array.isArray(report.preserved) ||
    !Array.isArray(report.excluded) ||
    !report.excluded.every(path)
  )
    return false;
  for (const [family, mapping] of Object.entries(aliases)) {
    /** entries 只接受固定一层家族和普通逻辑文件名。 */
    const entries = object(mapping);
    if (
      !/^[a-z][a-z-]*$/.test(family) ||
      !entries ||
      Object.entries(entries).some(
        ([key, file]) =>
          !/^[^/\\?#]+\.png$/.test(key) ||
          typeof file !== 'string' ||
          !/^[a-f0-9]{24}\.(png|webp)$/.test(file),
      )
    )
      return false;
  }
  for (const value of report.records as unknown[]) {
    /** row 必须包含所有物理尺寸、来源尺寸以及字节和像素校验值。 */
    const row = object(value);
    if (
      !row ||
      !path(row.logical) ||
      !path(row.published) ||
      !hash(row.sha256) ||
      !hash(row.pixelHash) ||
      typeof row.reason !== 'string' ||
      typeof row.resized !== 'boolean'
    )
      return false;
    if (
      ['sourceBytes', 'bytes', 'width', 'height', 'sourceWidth', 'sourceHeight'].some(
        (key) => typeof row[key] !== 'number' || !Number.isSafeInteger(row[key]) || row[key] <= 0,
      )
    )
      return false;
  }
  for (const value of report.preserved as unknown[]) {
    /** row 是模型、动画、图标或来源文件的字节对照。 */
    const row = object(value);
    if (
      !row ||
      !path(row.file) ||
      !hash(row.sha256) ||
      typeof row.bytes !== 'number' ||
      !Number.isSafeInteger(row.bytes) ||
      row.bytes < 0
    )
      return false;
  }
  return [
    'images',
    'uniqueImages',
    'beforeBytes',
    'encodedBytes',
    'imageBytes',
    'publishedBytes',
    'converted',
    'resized',
    'excludedFiles',
  ].every(
    (key) => typeof stats[key] === 'number' && Number.isSafeInteger(stats[key]) && stats[key] >= 0,
  );
}

/** 读取已生成报告。@param file 报告路径。@returns 完整校验后的发布结果。 */
export function readImagePublication(file: string): ImagePublication {
  /** value 来自磁盘，缓存损坏或格式变化时必须明确失败。 */
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!valid(value)) throw new Error('图片发布报告格式无效');
  return value;
}
