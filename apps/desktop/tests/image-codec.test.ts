/** @file 核对真实 PNG/WebP 的全部透明像素、ICC、分辨率及内容缓存更新。 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { cachedPng } from '../tools/image-cache';
import { encodePng, imagePixels } from '../tools/image-codec';
import { imageChunk, imageFixture, imageProject } from './image-asset-fixtures';

it('原尺寸无损编码保留半透明、透明像素颜色、ICC 和尺寸，且不会变大', async () => {
  for (const profile of [false, true]) {
    /** source、result、before、after 是真实编码结果及逐字节 RGBA 对照。 */
    const source = await imageFixture(32, 40, profile);
    const result = await encodePng(source);
    const before = await imagePixels(source);
    const after = await imagePixels(result.data);
    expect(result.format).toBe('webp');
    expect(result.data.length).toBeLessThan(source.length);
    expect(result.width).toBe(32);
    expect(result.height).toBe(40);
    expect(result.resized).toBe(false);
    expect(after.data.equals(before.data)).toBe(true);
    /** rawBefore、rawAfter 独立解码原始通道，ICC 不能掩盖透明像素或宽色域中的变化。 */
    const rawBefore = await sharp(source, { ignoreIcc: true }).ensureAlpha().raw().toBuffer();
    const rawAfter = await sharp(result.data, { ignoreIcc: true }).ensureAlpha().raw().toBuffer();
    expect(rawAfter.equals(rawBefore)).toBe(true);
    expect((await sharp(result.data).metadata()).icc).toEqual((await sharp(source).metadata()).icc);
  }
});

it('动画标记、非标准颜色解释和十六位精度均保留原始文件', async () => {
  /** source、animation、gamma 是有效 PNG 上的特殊元数据对照，不访问游戏素材。 */
  const source = await imageFixture();
  const animation = Buffer.alloc(8);
  animation.writeUInt32BE(2);
  const gamma = Buffer.alloc(4);
  gamma.writeUInt32BE(100000);
  for (const bytes of [
    imageChunk(source, 'acTL', animation),
    imageChunk(source, 'gAMA', gamma),
    await sharp(source).toColourspace('rgb16').png().toBuffer(),
  ]) {
    /** result 必须直接保留特殊输入，缩略图参数也不能使它降级。 */
    const result = await encodePng(bytes, { width: 8, height: 8 });
    expect(result.data.equals(bytes)).toBe(true);
    expect(result.format).toBe('png');
    expect(result.resized).toBe(false);
  }
});

it('缩略图保持比例、不放大小图，并满足三倍卡片物理边界', async () => {
  /** source、result、small 分别代表大图、缩略结果和无需放大的小图。 */
  const source = await imageFixture(356, 196);
  const result = await encodePng(source, { width: 186, height: 252 });
  const small = await encodePng(await imageFixture(20, 30), { width: 186, height: 252 });
  expect(result.width).toBe(186);
  expect(result.height).toBe(102);
  expect(result.resized).toBe(true);
  expect(result.sourceWidth).toBe(356);
  expect(small.width).toBe(20);
  expect(small.height).toBe(30);
  expect(small.resized).toBe(false);
});

it('内容不变复用缓存，字节损坏或源内容改变会重新生成，原图不会被写入', async () => {
  /** project、source 是测试目录与只读输入。 */
  const project = imageProject();
  const source = await imageFixture();
  try {
    /** first、second、stored 核对重复结果与真实缓存文件。 */
    const first = await cachedPng(source, project.codecCache);
    const second = await cachedPng(source, project.codecCache);
    expect(second.data.equals(first.data)).toBe(true);
    const stored = readdirSync(project.codecCache).find((file) => file.endsWith('.webp'))!;
    writeFileSync(join(project.codecCache, stored), 'broken');
    expect((await cachedPng(source, project.codecCache)).data.equals(first.data)).toBe(true);
    expect(readFileSync(join(project.codecCache, stored)).equals(first.data)).toBe(true);
    const changed = await cachedPng(await imageFixture(30, 30), project.codecCache);
    expect(changed.width).toBe(30);
    expect(readdirSync(project.codecCache).filter((file) => file.endsWith('.json'))).toHaveLength(
      2,
    );
    expect(source.equals(await imageFixture())).toBe(true);
  } finally {
    project.cleanup();
  }
});
