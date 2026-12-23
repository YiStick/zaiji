/** @file 解码公开原图并保真重建二维码；只处理数据，不执行其中的链接或游戏指令。 */
import sharp from 'sharp';
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { decodeQrWithZxing } from './zxing-qr.ts';

/** 从图片提取真实载荷，失败不生成占位码。@param input 原图路径或图片字节。@returns 原始字符串载荷。 */
export async function decodeSchemeQr(input: string | Buffer): Promise<string> {
  /** scale 用整数近邻缩放处理小尺寸源图，不添加或猜测缺失模块。 */
  for (const scale of [1, 2, 3]) {
    /** source、metadata 保留原图像素与尺寸，仅尝试整数近邻缩放。 */
    const source = sharp(input).toColourspace('srgb').ensureAlpha();
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height) throw new Error('源图尺寸无法读取。');
    if (scale > 1) source.resize({ width: metadata.width * scale, kernel: 'nearest' });
    const { data, info } = await source.raw().toBuffer({ resolveWithObject: true });
    /** rgba、result、fallback 依次尝试两种独立的校验解码器。 */
    const rgba = new Uint8ClampedArray(data);
    const result = jsQR(rgba, info.width, info.height, { inversionAttempts: 'attemptBoth' });
    if (result?.data) return result.data;
    const fallback = decodeQrWithZxing(rgba, info.width, info.height);
    if (fallback) return fallback;
  }
  throw new Error('源图未能可靠解出二维码，不收录。');
}

/** 将原始字符串重建为带静区的无损 PNG，随后必须再次解码核对。@param payload 原始载荷。@returns PNG 字节。 */
export async function renderSchemeQr(payload: string): Promise<Buffer> {
  /** code 使用原始载荷生成完整模块，纠错等级为 M。 */
  const code = qrcode(0, 'M');
  code.addData(payload, 'Byte');
  code.make();
  /** quiet 为四模块静区，pixels 为每模块实际像素数。 */
  const quiet = 4;
  const pixels = 6;
  /** width、data 为包含静区的灰度像素宽度与缓冲区。 */
  const width = (code.getModuleCount() + quiet * 2) * pixels;
  const data = Buffer.alloc(width * width, 255);
  /** row、col、y 逐模块写入完整黑色像素，不对二维码图案做抗锯齿缩放。 */
  for (let row = 0; row < code.getModuleCount(); row++) {
    for (let col = 0; col < code.getModuleCount(); col++) {
      if (!code.isDark(row, col)) continue;
      for (let y = 0; y < pixels; y++) {
        /** offset 是当前黑色模块的一行像素起点。 */
        const offset = ((row + quiet) * pixels + y) * width + (col + quiet) * pixels;
        data.fill(0, offset, offset + pixels);
      }
    }
  }
  /** png 在输出前回读；不输出与原始载荷不一致的图片。 */
  const png = await sharp(data, { raw: { width, height: width, channels: 1 } })
    .png()
    .toBuffer();
  if ((await decodeSchemeQr(png)) !== payload) throw new Error('重建二维码与原始载荷不一致。');
  return png;
}
