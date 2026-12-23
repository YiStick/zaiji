/** @file 用独立解码器回读高密度二维码，不修补或推测丢失的二维码数据。 */
import {
  BinaryBitmap,
  ChecksumException,
  DecodeHintType,
  FormatException,
  HybridBinarizer,
  NotFoundException,
  QRCodeReader,
  RGBLuminanceSource,
} from '@zxing/library';

/** 对原始像素使用 ZXing 识别。@param rgba 原图 RGBA 像素。@param width 图片宽度。@param height 图片高度。@returns 解出的字符串；检测或校验失败时为空。 */
export function decodeQrWithZxing(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  /** luminances 按 ZXing 兼容的亮度权重读取原像素，不改变二维码模块。 */
  const luminances = new Uint8ClampedArray(width * height);
  for (let index = 0; index < luminances.length; index++) {
    /** offset 是当前像素在 RGBA 字节数组中的起点。 */
    const offset = index * 4;
    luminances[index] = (rgba[offset] + 2 * rgba[offset + 1] + rgba[offset + 2]) / 4;
  }
  /** bitmap、hint、hints 先查找定位点，再尝试纯二维码图；两条路径仍做完整纠错校验。 */
  const bitmap = new BinaryBitmap(
    new HybridBinarizer(new RGBLuminanceSource(luminances, width, height)),
  );
  for (const hint of [DecodeHintType.TRY_HARDER, DecodeHintType.PURE_BARCODE]) {
    const hints = new Map<DecodeHintType, boolean>([[hint, true]]);
    try {
      return new QRCodeReader().decode(bitmap, hints).getText();
    } catch (error) {
      if (!(
        error instanceof NotFoundException ||
        error instanceof ChecksumException ||
        error instanceof FormatException
      ))
        throw error;
    }
  }
  return null;
}
