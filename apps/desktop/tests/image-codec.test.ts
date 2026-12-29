/** @file 核对真实 PNG/WebP 视觉无损编码（alpha>0 逐字节一致）、ICC、16 位边界及内容缓存更新。 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { cachedPng } from '../tools/image-cache';
import { encodePng, imagePixels, normalizeVisibleRgba, rawVisibleRgba } from '../tools/image-codec';
import { imageChunk, imageFixture, imageProject } from './image-asset-fixtures';

it('原尺寸视觉无损编码保留全部可见与半透明像素、ICC 和尺寸，且全透明像素 RGB 可安全归一化', async () => {
  for (const profile of [false, true]) {
    /** source、result、before、after 是真实编码结果及逐字节可见 RGBA 对照。 */
    const source = await imageFixture(32, 40, profile);
    const result = await encodePng(source);
    const before = await imagePixels(source);
    const after = await imagePixels(result.data);
    expect(result.format).toBe('webp');
    expect(result.data.length).toBeLessThan(source.length);
    expect(result.width).toBe(32);
    expect(result.height).toBe(40);
    expect(result.resized).toBe(false);
    expect(normalizeVisibleRgba(after.data).equals(normalizeVisibleRgba(before.data))).toBe(true);
    /** rawBefore、rawAfter 独立解码原始通道，确保 ICC 不掩盖可见像素差异。 */
    const rawBefore = normalizeVisibleRgba(
      await sharp(source, { ignoreIcc: true }).ensureAlpha().raw().toBuffer(),
    );
    const rawAfter = normalizeVisibleRgba(
      await sharp(result.data, { ignoreIcc: true }).ensureAlpha().raw().toBuffer(),
    );
    expect(rawAfter.equals(rawBefore)).toBe(true);
    expect((await sharp(result.data).metadata()).icc).toEqual((await sharp(source).metadata()).icc);
  }
});

it('动画标记、非标准颜色解释和未缩略十六位原图均保留原始文件，显式缩略十六位大图转为 8-bit 视觉无损 WebP', async () => {
  /** source、animation、gamma、rgb16 分别覆盖特殊元数据与 16 位精度正反边界。 */
  const source = await imageFixture(96, 96);
  const animation = Buffer.alloc(8);
  animation.writeUInt32BE(2);
  const gamma = Buffer.alloc(4);
  gamma.writeUInt32BE(100000);
  const rgb16 = await sharp(source).toColourspace('rgb16').png().toBuffer();
  const rgb16P3 = await sharp(source).toColourspace('rgb16').withIccProfile('p3').png().toBuffer();

  for (const bytes of [
    imageChunk(source, 'acTL', animation),
    imageChunk(source, 'gAMA', gamma),
    imageChunk(rgb16, 'acTL', animation),
    imageChunk(rgb16, 'gAMA', gamma),
  ]) {
    const result = await encodePng(bytes, { width: 8, height: 8 });
    expect(result.data.equals(bytes)).toBe(true);
    expect(result.format).toBe('png');
    expect(result.resized).toBe(false);
  }
  // 16 位原图在未触发缩略或未超标时严格保留原件。
  for (const bounds of [undefined, { width: 128, height: 128 }]) {
    const kept = await encodePng(rgb16, bounds);
    expect(kept.data.equals(rgb16)).toBe(true);
    expect(kept.format).toBe('png');
    expect(kept.resized).toBe(false);
    expect(kept.reason).toBe('precision-preserved');
  }
  // 16 位超标大图（含宽色域 P3 ICC）在显式缩略策略下重采样为 8-bit sRGB 视觉无损 WebP 并保留 ICC。
  for (const input16 of [rgb16, rgb16P3]) {
    const scaled16 = await encodePng(input16, { width: 48, height: 48 });
    expect(scaled16.resized).toBe(true);
    expect(scaled16.width).toBe(48);
    expect(scaled16.height).toBe(48);
    expect(scaled16.format).toBe('webp');
    expect(scaled16.data.length).toBeLessThan(input16.length);
    expect((await sharp(scaled16.data).metadata()).icc).toEqual(
      (await sharp(input16).metadata()).icc,
    );
  }
  // 反向核对：可见/半透明像素（alpha>=1）改动绝不被 normalizeVisibleRgba 抹平。
  const visible = Buffer.from([10, 20, 30, 0, 10, 20, 30, 1, 40, 50, 60, 255]);
  const zeroAlphaNoise = Buffer.from([99, 88, 77, 0, 10, 20, 30, 1, 40, 50, 60, 255]);
  const semiAlphaDiff = Buffer.from([10, 20, 30, 0, 11, 20, 30, 1, 40, 50, 60, 255]);
  expect(normalizeVisibleRgba(visible).equals(normalizeVisibleRgba(zeroAlphaNoise))).toBe(true);
  expect(normalizeVisibleRgba(visible).equals(normalizeVisibleRgba(semiAlphaDiff))).toBe(false);
  expect((await rawVisibleRgba(source)).length).toBe(96 * 96 * 4);
});

it('缩略图保持比例、不放大小图，并满足三倍卡片物理边界', async () => {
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
  const project = imageProject();
  const source = await imageFixture();
  try {
    const first = await cachedPng(source, project.codecCache);
    const second = await cachedPng(source, project.codecCache);
    expect(second.data.equals(first.data)).toBe(true);
    const stored = readdirSync(project.codecCache).find((file) => file.endsWith('.webp'))!;
    writeFileSync(join(project.codecCache, stored), 'broken');
    expect((await cachedPng(source, project.codecCache)).data.equals(first.data)).toBe(true);
    expect(readFileSync(join(project.codecCache, stored)).equals(first.data)).toBe(true);
    const changed = await cachedPng(await imageFixture(30, 30), project.codecCache);
    expect(changed.width).toBe(30);
    // 不同 bounds 键隔离：同一源图加缩略边界独立缓存，不误命中原尺寸缓存。
    const bounded = await cachedPng(source, project.codecCache, { width: 16, height: 16 });
    expect(bounded.width).toBe(16);
    expect(bounded.resized).toBe(true);
    expect(readdirSync(project.codecCache).filter((file) => file.endsWith('.json'))).toHaveLength(
      3,
    );
    expect(source.equals(await imageFixture())).toBe(true);
  } finally {
    project.cleanup();
  }
});
