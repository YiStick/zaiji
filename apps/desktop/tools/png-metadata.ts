/** @file 无损移除 PNG 的 Adobe XMP 文本块，保留所有其他字节及异常输入。 */
import { Buffer } from 'node:buffer';
import { crc32 } from 'node:zlib';

/** PNG 签名用于避免把其他格式或不完整文件当作图片处理。 */
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
/** 仅此关键字代表需要从分发副本移除的 Adobe 编辑元数据。 */
const xmpKeyword = Buffer.from('XML:com.adobe.xmp\0', 'ascii');

/**
 * 校验完整 PNG 后移除 Adobe XMP；像素、动画、颜色和其他文本逐字节保留。
 * @param source 原始图片内容，始终只读；异常签名、边界或 CRC 均原样返回。
 * @returns 不含 Adobe XMP 的副本，或无需处理的原始内容。
 */
export function stripPngXmp(source: Buffer): Buffer {
  if (!source.subarray(0, 8).equals(pngSignature)) return source;
  /** kept 保存原始块切片；offset 是当前块位置；removed 是已去除的字节数。 */
  const kept: Buffer[] = [source.subarray(0, 8)];
  let offset = 8;
  let removed = 0;
  while (offset + 12 <= source.length) {
    /** length、end 和 type 分别为块内容长度、块结束位置和块类型。 */
    const length = source.readUInt32BE(offset);
    const end = offset + length + 12;
    const type = source.toString('ascii', offset + 4, offset + 8);
    if (end > source.length || (offset === 8 && (type !== 'IHDR' || length !== 13))) return source;
    if (crc32(source.subarray(offset + 4, end - 4)) !== source.readUInt32BE(end - 4)) return source;
    /** isXmp 只匹配完整关键字，不移除版权文本、色彩配置或未知块。 */
    const isXmp =
      type === 'iTXt' &&
      length >= xmpKeyword.length + 4 &&
      source.subarray(offset + 8, offset + 8 + xmpKeyword.length).equals(xmpKeyword);
    if (isXmp) removed += end - offset;
    else kept.push(source.subarray(offset, end));
    offset = end;
    if (type === 'IEND') {
      if (length !== 0) return source;
      // 保留结束块后的原始字节，避免丢失未知的附加内容。
      kept.push(source.subarray(offset));
      return removed ? Buffer.concat(kept, source.length - removed) : source;
    }
  }
  return source;
}
