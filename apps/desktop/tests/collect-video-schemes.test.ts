/** @file 端到端验证视频/截图多区域扫描、jsQR+ZXing 双解码、`ES'` 验真与无损 PNG 重建。 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import fangSchemes from '../src/features/soul-discard/data/fang-schemes.json';
import nightSchemes from '../src/features/soul-discard/data/night-schemes.json';
import { collectSchemesFromPath, parseCollectArgs } from '../tools/collect-video-schemes';
import { parseSchemePayload, scanImageBufferForSchemes } from '../tools/soul-scheme-payload';
import { decodeSchemeQr, renderSchemeQr } from '../tools/soul-schemes/qr-reference';

/** 将一个或多个二维码 PNG 合成到带干扰背景的 1280×720 模拟视频帧中。 */
async function composeSyntheticFrame(
  overlays: readonly {
    readonly qrPng: Buffer;
    readonly left: number;
    readonly top: number;
    readonly size: number;
  }[],
): Promise<Buffer> {
  const composites = await Promise.all(
    overlays.map(async (item) => ({
      input: await sharp(item.qrPng)
        .resize({ width: item.size, height: item.size, kernel: 'nearest' })
        .png()
        .toBuffer(),
      left: item.left,
      top: item.top,
    })),
  );
  // 模拟真实视频画面（深蓝底色 + 干扰色块 + 角落或左右贴片二维码）。
  const decorBar = await sharp({
    create: { width: 1280, height: 90, channels: 4, background: { r: 28, g: 38, b: 64, alpha: 1 } },
  })
    .png()
    .toBuffer();
  return sharp({
    create: {
      width: 1280,
      height: 720,
      channels: 4,
      background: { r: 232, g: 226, b: 214, alpha: 1 },
    },
  })
    .composite([{ input: decorBar, left: 0, top: 0 }, ...composites])
    .png()
    .toBuffer();
}

describe('御魂方案视频/截图多区域双解码提取工具', () => {
  it('能校验真实 ES 载荷魔数、区分弃置/强化并提取全部中文规则名', () => {
    const fangDiscard = parseSchemePayload(fangSchemes[0].payload);
    expect(fangDiscard).not.toBeNull();
    expect(fangDiscard?.kind).toBe('discard');
    expect(fangDiscard?.ruleCount).toBe(10);
    expect(fangDiscard?.ruleNames).toContain('【135】无速暴');

    const nightEnhance = parseSchemePayload(nightSchemes[1].payload);
    expect(nightEnhance).not.toBeNull();
    expect(nightEnhance?.kind).toBe('enhance');
    expect(nightEnhance?.ruleCount).toBe(33);
    expect(nightEnhance?.ruleNames[0]).toBe('因幡6爆伤带爆伤4');

    // 官网链接或非 ES' 载荷必须被安全拦截。
    expect(parseSchemePayload('https://yys.163.com/')).toBeNull();
    expect(parseSchemePayload('eNinvalid-base64!!!')).toBeNull();
  });

  it('能通过多区域裁切与双解码定位角落小尺寸方案二维码', async () => {
    const discardPayload = fangSchemes[0].payload;
    const qrPng = await renderSchemeQr(discardPayload);
    const frame = await composeSyntheticFrame([{ qrPng, left: 940, top: 410, size: 280 }]);

    const matches = await scanImageBufferForSchemes(frame);
    expect(matches).toHaveLength(1);
    expect(matches[0].payload).toBe(discardPayload);
    expect(matches[0].kind).toBe('discard');
    expect(matches[0].sourceImageSha256).toHaveLength(64);
  }, 20_000);

  it('能在同一张截图中同时提取左右双码并重建可逐字回读的无损 PNG', async () => {
    const discardPayload = fangSchemes[0].payload;
    const enhancePayload = fangSchemes[1].payload;
    const [discardQr, enhanceQr] = await Promise.all([
      renderSchemeQr(discardPayload),
      renderSchemeQr(enhancePayload),
    ]);
    const dualFrame = await composeSyntheticFrame([
      { qrPng: discardQr, left: 80, top: 180, size: 420 },
      { qrPng: enhanceQr, left: 760, top: 180, size: 420 },
    ]);

    const workDir = mkdtempSync(join(tmpdir(), 'zaiji-collect-dual-'));
    const outDir = join(workDir, 'out');
    try {
      const imagePath = join(workDir, 'dual-schemes.png');
      writeFileSync(imagePath, dualFrame);
      const summary = await collectSchemesFromPath(workDir, { outDir });

      expect(summary.scannedFiles).toBe(1);
      expect(summary.extractedCount).toBe(2);
      const kinds = new Set(summary.items.map((item) => item.kind));
      expect(kinds).toEqual(new Set(['discard', 'enhance']));
      for (const item of summary.items) {
        expect(item.rebuiltPngPath).toBeTruthy();
        const roundtrip = await decodeSchemeQr(readFileSync(item.rebuiltPngPath as string));
        expect(roundtrip).toBe(item.payload);
      }
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }, 20_000);

  it('解析 CLI 参数并在视频缺失可用 ffmpeg 时给出清晰中文提示', async () => {
    const parsed = parseCollectArgs([
      './inbox',
      '--out',
      './out',
      '--ffmpeg',
      'missing-ffmpeg-bin',
    ]);
    expect(parsed.ffmpegPath).toBe('missing-ffmpeg-bin');

    const workDir = mkdtempSync(join(tmpdir(), 'zaiji-collect-video-'));
    try {
      const fakeVideo = join(workDir, 'sample.mp4');
      writeFileSync(fakeVideo, Buffer.from('not-a-real-mp4'));
      await expect(
        collectSchemesFromPath(fakeVideo, { ffmpegPath: 'definitely-nonexistent-ffmpeg-binary' }),
      ).rejects.toThrow('ffmpeg');
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });
});
