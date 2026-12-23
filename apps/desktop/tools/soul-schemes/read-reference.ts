/** @file 读取指定公开原图的二维码并保存事实载荷及原图哈希，不自动上架或导入游戏。 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import sharp from 'sharp';
import { decodeSchemeQr } from './qr-reference.ts';

/** source、output 为原图与结果；bounds 可指定游戏码区域，避开同图官网二维码。 */
const [source, output, ...bounds] = process.argv.slice(2);
if (!source || !output) throw new Error('用法：read-reference.ts <原图> <载荷.json> [左 上 宽 高]');
/** bytes 保留原图哈希；values、region 指定识别区域，不改写公开原图。 */
const bytes = readFileSync(source);
const values = bounds.map(Number);
if (
  values.length &&
  (values.length !== 4 || values.some((value) => !Number.isInteger(value) || value < 0))
) {
  throw new Error('识别区域必须是四个非负整数。');
}
const region = values.length
  ? { left: values[0], top: values[1], width: values[2], height: values[3] }
  : undefined;
/** input、payload、sha256 分别为识别像素、真实载荷和完整原图哈希。 */
const input = region ? await sharp(bytes).extract(region).png().toBuffer() : bytes;
const payload = await decodeSchemeQr(input);
const sha256 = createHash('sha256').update(bytes).digest('hex');
/** packed 只核验游戏方案编码头，不把官网链接当作游戏码，不执行载荷。 */
const packed = /^eN[A-Za-z0-9+/=]+$/.test(payload)
  ? inflateSync(Buffer.from(payload, 'base64'))
  : null;
if (packed?.subarray(0, 2).toString('ascii') !== 'ES')
  throw new Error('二维码不是已识别的御魂方案载荷。');
writeFileSync(
  output,
  JSON.stringify({ payload, sourceImageSha256: sha256, region }, null, 2) + '\n',
);
console.info(
  JSON.stringify({
    source,
    length: payload.length,
    prefix: packed?.subarray(0, 40).toString('hex'),
    strings: packed
      ?.toString('utf8')
      .match(/[\u4e00-\u9fff]{2,}/g)
      ?.slice(0, 12),
  }),
);
