/** @file 核验近 180 天配套目录、无损二维码、两种独立解码器和原图哈希与真实载荷一致。 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { expect, it } from 'vitest';
import { daysBetweenIsoDates } from '../src/features/soul-discard/model/creator-publication';
import { creatorSchemes } from '../src/features/soul-discard/model/creator-schemes';
import manifest from '../references/community-soul-guides/2026-11-08/manifest.json';
import { runtimeAssetReferences } from '../tools/image-references';
import { decodeSchemeQr } from '../tools/soul-schemes/qr-reference';
import { decodeQrWithZxing } from '../tools/soul-schemes/zxing-qr';

/** 仅对仍在近 180 天上架目录内的参考原图执行逐像素哈希与载荷回读。 */
const activeManifest = manifest.filter((ref) =>
  creatorSchemes.some((scheme) => scheme.id === ref.id),
);

it('仅发布近 180 天内完整配套的真实二维码，超期旧码与不完整方案均已彻底移除', () => {
  /** references 使用正式构建扫描器，防止开发可见但安装包漏带二维码。 */
  const references = runtimeAssetReferences(process.cwd(), `${process.cwd()}/public`);
  expect(creatorSchemes).toHaveLength(10);
  expect(new Set(creatorSchemes.map((entry) => entry.author)).size).toBe(3);
  expect(new Set(creatorSchemes.map((entry) => entry.id)).size).toBe(10);
  expect(existsSync('src/features/soul-discard/data/lazy-schemes.json')).toBe(false);
  expect(existsSync('src/features/soul-discard/data/worm-schemes.json')).toBe(false);
  expect(existsSync('src/features/soul-discard/data/shu-schemes.json')).toBe(false);
  expect(existsSync('public/assets/soul-schemes/lazy-low.png')).toBe(false);
  for (const entry of creatorSchemes) {
    expect(entry.published).toMatch(/^2026-\d{2}-\d{2}$/);
    expect(daysBetweenIsoDates(entry.published, '2026-11-27')).toBeLessThanOrEqual(180);
    expect(entry.checked).toMatch(/^2026-\d{2}-\d{2}$/);
    expect(references.has(entry.image.slice(1))).toBe(true);
    expect(entry.sourceImageSha256).toMatch(/^[a-f0-9]{64}$/);
  }
});

it.each(creatorSchemes)('$id 的 PNG 经 jsQR、ZXing 独立回读后均与原载荷逐字一致', async (entry) => {
  /** bytes 为实际随客户端分发的 PNG；data、info 为其原始 RGBA 像素。 */
  const bytes = readFileSync(`public${entry.image}`);
  const { data, info } = await sharp(bytes)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const rgba = new Uint8ClampedArray(data);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(jsQR(rgba, info.width, info.height)?.data).toBe(entry.payload);
  expect(decodeQrWithZxing(rgba, info.width, info.height)).toBe(entry.payload);
  expect(inflateSync(Buffer.from(entry.payload, 'base64')).subarray(0, 2).toString('ascii')).toBe(
    'ES',
  );
});

it.each(activeManifest)('$id 从作者原图或原视频帧再次解码，并与原图哈希匹配', async (reference) => {
  /** source、image、entry 将来源像素与正式条目交叉核对，避免拿别的二维码补齐。 */
  const source = readFileSync(
    `references/community-soul-guides/2026-11-08/${reference.originalFile}`,
  );
  const region = 'region' in reference ? reference.region : undefined;
  const image = region ? await sharp(source).extract(region).png().toBuffer() : source;
  const entry = creatorSchemes.find((scheme) => scheme.id === reference.id);
  expect(entry?.sourceImage).toBe(reference.sourceImage);
  expect(createHash('sha256').update(source).digest('hex')).toBe(entry?.sourceImageSha256);
  expect(await decodeSchemeQr(image)).toBe(entry?.payload);
});

it('无二维码的原图不能被提取成占位方案', async () => {
  /** blank 是确定没有二维码的灰度图。 */
  const blank = await sharp({ create: { width: 80, height: 80, channels: 3, background: 'white' } })
    .png()
    .toBuffer();
  await expect(decodeSchemeQr(blank)).rejects.toThrow('未能可靠解出二维码');
});
