/** @file 核对缩略图仅作用于头像框，场景横图、皮肤碎片大图及其他图标保持原始分辨率。 */
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { imageThumbnailBounds } from '../tools/image-policy';
import { prepareImagePublication } from '../tools/image-publication';
import { imageProject } from './image-asset-fixtures';

it('头像框采用三倍小图，庭院、战斗主题和皮肤发布完整分辨率并保留内容复用', async () => {
  /** project、pixels、state 是独立工程和确定性非平铺像素，避免缩小后反而更大而无法覆盖采用分支。 */
  const project = imageProject();
  const pixels = Buffer.alloc(200 * 200 * 4);
  let state = 12345;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    for (let channel = 0; channel < 3; channel++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      pixels[offset + channel] = state >>> 24;
    }
    pixels[offset + 3] = offset % 20 === 0 ? 117 : 255;
  }
  try {
    /** png 为相同原尺寸输入，不同业务家族采用不同明确的尺寸策略。 */
    const png = await sharp(pixels, { raw: { width: 200, height: 200, channels: 4 } })
      .png()
      .toBuffer();
    project.put('public/assets/cosmetics/frame-1.png', png);
    project.put('public/assets/cosmetics/skin-1.png', png);
    project.put('public/assets/cosmetics/yard-1.png', png);
    project.put('public/assets/cosmetics/battle-1.png', png);
    const report = await prepareImagePublication({ ...project, thumbnails: true });
    const frame = report.records.find((row) => row.logical.endsWith('frame-1.png'))!;
    const skin = report.records.find((row) => row.logical.endsWith('skin-1.png'))!;
    expect(frame.resized).toBe(true);
    expect(frame.width).toBe(62 * 3);
    expect(frame.height).toBe(62 * 3);
    expect(frame.bytes).toBeLessThan(skin.bytes);
    expect(skin.resized).toBe(false);
    expect(skin.width).toBe(200);
    for (const kind of ['yard', 'battle']) {
      /** scene 使用与头像框相同的输入，防止因尺寸策略误用缩略结果。 */
      const scene = report.records.find((row) => row.logical.endsWith(`${kind}-1.png`))!;
      expect(scene.resized).toBe(false);
      expect(scene.width).toBe(200);
      expect(scene.height).toBe(200);
      expect(scene.published).toBe(skin.published);
      expect(imageThumbnailBounds(`assets/cosmetics/${kind}-1.png`)).toBeUndefined();
    }
    expect(imageThumbnailBounds('assets/cosmetics/skin-1.png')).toBeUndefined();
    expect(imageThumbnailBounds('assets/shikigami/1.png')).toBeUndefined();
  } finally {
    project.cleanup();
  }
}, 20000);
