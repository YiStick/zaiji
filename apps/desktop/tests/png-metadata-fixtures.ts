/** @file 构造可解码的一像素 PNG 和带 CRC 的块，验证构建优化边界。 */
import { Buffer } from 'node:buffer';
import { crc32, deflateSync } from 'node:zlib';

/**
 * 为测试创建合法 CRC 的 PNG 块。
 * @param type PNG 的四字符块类型。
 * @param content 块数据。
 * @returns 完整长度、类型、数据和 CRC。
 */
export function pngChunk(type: string, content: Buffer): Buffer {
  /** chunk 是带长度字段和校验值的完整块。 */
  const chunk = Buffer.alloc(content.length + 12);
  chunk.writeUInt32BE(content.length, 0);
  chunk.write(type, 4, 'ascii');
  content.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, chunk.length - 4)), chunk.length - 4);
  return chunk;
}

/**
 * 创建具有有效像素数据的一像素半透明红色图片。
 * @param extra 位于图像数据前的测试块。
 * @returns 规范 PNG 字节，可插入颜色、文本及动画相关块。
 */
export function pngFixture(extra: Buffer[] = []): Buffer {
  /** header 指定 1×1、8 位 RGBA；pixels 包含无过滤行及半透明红色像素。 */
  const header = Buffer.from('00000001000000010806000000', 'hex');
  const pixels = deflateSync(Buffer.from([0, 255, 0, 0, 128]));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header),
    ...extra,
    pngChunk('IDAT', pixels),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * 构造合法的 Adobe XMP 国际文本块。
 * @returns 含编辑历史示例的 XMP 块。
 */
export function xmpFixture(): Buffer {
  return pngChunk('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<metadata>编辑历史</metadata>'));
}
