/** @file 创建带透明像素的真实 PNG 和独立工程夹具，所有生成物仅位于本测试临时根。 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';

/** 生成确定性像素图。@param width 宽度。@param height 高度。@param profile 是否嵌入 ICC。@returns 真正可解码的 PNG。 */
export async function imageFixture(width = 24, height = 24, profile = false): Promise<Buffer> {
  /** pixels 包含零透明度下非零颜色及半透明边缘，用于核对视觉无损（alpha>0 逐字节一致、alpha=0 归一化）。 */
  const pixels = Buffer.alloc(width * height * 4);
  for (let offset = 0; offset < pixels.length; offset += 4) {
    pixels[offset] = (offset * 7 + 31) % 256;
    pixels[offset + 1] = (offset * 13 + 97) % 256;
    pixels[offset + 2] = (offset * 17 + 43) % 256;
    pixels[offset + 3] = offset % 20 === 0 ? 0 : offset % 12 === 0 ? 117 : 255;
  }
  /** image 使用低压缩 PNG 使体积选择可重复，颜色和透明通道均来自固定夹具。 */
  const image = sharp(pixels, { raw: { width, height, channels: 4 } });
  if (profile) image.withIccProfile('srgb');
  return image.png({ compressionLevel: 0 }).toBuffer();
}

/** 在首个数据块后插入合法校验块。@param png PNG。@param type 块名。@param content 内容。@returns 新字节。 */
export function imageChunk(png: Buffer, type: string, content: Buffer): Buffer {
  /** chunk 包含长度、类型、内容和 CRC，保留原件的所有字节。 */
  const chunk = Buffer.alloc(content.length + 12);
  chunk.writeUInt32BE(content.length);
  chunk.write(type, 4, 4, 'ascii');
  content.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, chunk.length - 4)), chunk.length - 4);
  return Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
}

/** 创建临时工程。@returns 目录、写入方法及只清理此根的释放函数。 */
export function imageProject() {
  /** root、source、output、codecCache 都位于同一唯一测试根，互不嵌套。 */
  const root = mkdtempSync(join(tmpdir(), 'zaiji-image-project-'));
  const source = join(root, 'public');
  const output = join(root, 'published');
  const codecCache = join(root, 'codec');
  mkdirSync(source);
  /** 写入工程内固定相对路径。@param relative 相对根路径。@param bytes 文件字节。@returns 绝对路径。 */
  function put(relative: string, bytes: Buffer | string): string {
    /** file 不允许从测试根向上穿越。 */
    const file = join(root, relative);
    assert(file.startsWith(root + '\\') || file.startsWith(root + '/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    return file;
  }
  /** 只清理本夹具明确命名的绝对路径。@returns 无返回值。 */
  function cleanup(): void {
    assert.equal(dirname(root), tmpdir());
    assert(root.split(/[\\/]/).at(-1)?.startsWith('zaiji-image-project-'));
    rmSync(root, { recursive: true, force: true });
  }
  return { root, source, output, codecCache, put, cleanup };
}

/** 生成包含 JSON 首块的模型夹具。@param json 测试依赖配置。@returns 合法 GLB 封装。 */
export function modelFixture(json: unknown): Buffer {
  /** text、header、body 按四字节对齐，测试只验证依赖封装而不渲染模型。 */
  const text = JSON.stringify(json);
  const body = Buffer.from(text.padEnd(Math.ceil(Buffer.byteLength(text) / 4) * 4, ' '));
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(body.length + 20, 8);
  header.writeUInt32LE(body.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, body]);
}
