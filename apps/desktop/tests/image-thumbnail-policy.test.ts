/** @file 核对高 DPI 缩略图仅作用于头像框、徽章、契灵、角色与桌宠，皮肤/庭院/战斗及其他图标保持原始分辨率。 */
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { imageThumbnailBounds } from '../tools/image-policy';
import { prepareImagePublication } from '../tools/image-publication';
import { imageProject } from './image-asset-fixtures';

/** 生成确定性非平铺 RGBA 测试图，确保缩略图显著小于原图。 */
async function deterministicNoisePng(width: number, height = width): Promise<Buffer> {
  const pixels = Buffer.alloc(width * height * 4);
  let state = 12345;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    for (let channel = 0; channel < 3; channel++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      pixels[offset + channel] = state >>> 24;
    }
    pixels[offset + 3] = offset % 20 === 0 ? 117 : 255;
  }
  return sharp(pixels, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

it('头像框/徽章三倍缩略、契灵/角色/桌宠高 DPI 缩略，皮肤/庭院/战斗主题及省幅不足 5% 保持原尺寸', async () => {
  const project = imageProject();
  try {
    const png260 = await deterministicNoisePng(260);
    const png600 = await deterministicNoisePng(600);
    const png900 = await deterministicNoisePng(900);
    // 193×193 仅超出徽章宽度上限 1px，缩略图因重采样节省不足 5%，应自动回退原尺寸。
    const badgeBorderline = await deterministicNoisePng(193);
    project.put('public/assets/cosmetics/frame-1.png', png260);
    project.put('public/assets/badges/1001.png', png260);
    project.put('public/assets/badges/1002.png', badgeBorderline);
    project.put('public/assets/cosmetics/skin-1.png', png260);
    project.put('public/assets/cosmetics/yard-1.png', png260);
    project.put('public/assets/cosmetics/battle-1.png', png260);
    project.put('public/assets/hunlings/101-game.png', png600);
    project.put('public/assets/roles/10.png', png600);
    project.put('public/assets/pets/shiranui.png', png900);

    const report = await prepareImagePublication({ ...project, thumbnails: true });
    const byLogical = (logical: string) => report.records.find((row) => row.logical === logical)!;

    const frame = byLogical('assets/cosmetics/frame-1.png');
    const badge = byLogical('assets/badges/1001.png');
    const badgeKept = byLogical('assets/badges/1002.png');
    const skin = byLogical('assets/cosmetics/skin-1.png');
    expect(frame.resized).toBe(true);
    expect(frame.width).toBe(186);
    expect(frame.bytes).toBeLessThan(skin.bytes);

    expect(badge.resized).toBe(true);
    expect(badge.width).toBe(192);
    expect(badge.bytes).toBeLessThan(skin.bytes);
    expect(badgeKept.resized).toBe(false);
    expect(badgeKept.width).toBe(193);

    for (const [bigPath, limit] of [
      ['assets/hunlings/101-game.png', 512],
      ['assets/roles/10.png', 512],
      ['assets/pets/shiranui.png', 768],
    ] as const) {
      const row = byLogical(bigPath);
      expect(row.resized).toBe(true);
      expect(row.width).toBe(limit);
      expect(row.height).toBe(limit);
    }

    expect(skin.resized).toBe(false);
    expect(skin.width).toBe(260);
    for (const kind of ['yard', 'battle']) {
      const scene = byLogical(`assets/cosmetics/${kind}-1.png`);
      expect(scene.resized).toBe(false);
      expect(scene.width).toBe(260);
      expect(scene.published).toBe(skin.published);
      expect(imageThumbnailBounds(`assets/cosmetics/${kind}-1.png`)).toBeUndefined();
    }
    expect(imageThumbnailBounds('assets/cosmetics/frame-1.png')).toEqual({
      width: 186,
      height: 252,
    });
    expect(imageThumbnailBounds('assets/badges/1001.png')).toEqual({ width: 192, height: 240 });
    expect(imageThumbnailBounds('assets/hunlings/101-game.png')).toEqual({
      width: 512,
      height: 512,
    });
    expect(imageThumbnailBounds('assets/roles/10.png')).toEqual({ width: 512, height: 512 });
    expect(imageThumbnailBounds('assets/pets/shiranui.png')).toEqual({ width: 768, height: 768 });
    expect(imageThumbnailBounds('assets/cosmetics/skin-1.png')).toBeUndefined();
    expect(imageThumbnailBounds('assets/shikigami/1.png')).toBeUndefined();
    expect(imageThumbnailBounds('assets/skills/1.png')).toBeUndefined();
    expect(imageThumbnailBounds('assets/souls/1.png')).toBeUndefined();
  } finally {
    project.cleanup();
  }
}, 40000);
