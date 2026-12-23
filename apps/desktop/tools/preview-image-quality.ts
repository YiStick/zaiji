/** @file 生成缩略图在 100%～300% 物理密度下的原图／发布图对照，不修改任何素材。 */
import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { readImagePublication } from './image-report.ts';
import { ensureAssetDirectory, writeAssetFile } from './asset-files.ts';
import { imagePixels } from './image-codec.ts';
import type { PublishedImageRecord } from './image-types.ts';

/** source、published、output 是原图、已生成副本和独立验收输出。 */
const source = resolve('public');
const published = resolve('.asset-cache/published');
const output = resolve('.asset-cache/image-quality');
ensureAssetDirectory(output);
/** report、densities、metrics 是实际缩略图清单、验证密度和测量结果。 */
const report = readImagePublication(resolve('.asset-cache/image-publication.json'));
const densities = [1, 1.5, 2, 3];
const metrics: {
  file: string;
  density: number;
  rmse: number;
  maxDifference: number;
  psnr: number | null;
}[] = [];

/** 按实际物理显示框绘制。@param bytes 图片字节。@param density 像素密度。@param background 对照背景。@returns 屏幕像素参考。 */
async function render(bytes: Buffer, density: number, background: string): Promise<Buffer> {
  return sharp(bytes)
    .toColourspace('srgb')
    .resize({
      width: Math.round(62 * density),
      height: Math.round(84 * density),
      fit: 'contain',
      background,
    })
    .flatten({ background })
    .png()
    .toBuffer();
}

/** 为一类图片生成对照。@param kind 已核对的小卡片类别。@param samples 实际采用缩略图的样本。@returns 无返回值。 */
async function makeSheet(kind: string, samples: PublishedImageRecord[]): Promise<void> {
  /** width、rowHeight、height 固定为验收排版；composites 只包含生成图和文字标签。 */
  const width = 1730;
  const rowHeight = 300;
  const height = 46 + samples.length * rowHeight;
  const composites: OverlayOptions[] = [];
  /** labels 标注逻辑编号与原图／发布版本，不包含账号信息。 */
  let labels = '<svg xmlns="http://www.w3.org/2000/svg" width="1730" height="' + height + '">';
  for (const [column, density] of densities.entries()) {
    labels += `<text x="${140 + column * 396}" y="25" font-size="17">${density * 100}%: original / published</text>`;
  }
  for (const [row, sample] of samples.entries()) {
    /** original、optimized 是相同逻辑图片的两个实际版本；编号只取固定字母和数字。 */
    const original = readFileSync(join(source, sample.logical));
    const optimized = readFileSync(join(published, sample.published));
    const name = basename(sample.logical).replace(/[^a-z0-9.-]/gi, '_');
    labels += `<text x="8" y="${78 + row * rowHeight}" font-size="14">${name}</text>`;
    for (const [column, density] of densities.entries()) {
      /** background、before、after 覆盖深浅底色，展示透明边缘的实际合成结果。 */
      const background = column % 2 ? '#302348' : '#fbfaff';
      const before = await render(original, density, background);
      const after = await render(optimized, density, background);
      const beforePixels = (await imagePixels(before)).data;
      const afterPixels = (await imagePixels(after)).data;
      /** squared、maxDifference 累加真实显示像素差；0 差异的 PSNR 用空值表示无穷大。 */
      let squared = 0;
      let maxDifference = 0;
      for (let index = 0; index < beforePixels.length; index++) {
        const difference = Math.abs(beforePixels[index] - afterPixels[index]);
        squared += difference * difference;
        maxDifference = Math.max(maxDifference, difference);
      }
      const rmse = Math.sqrt(squared / beforePixels.length);
      metrics.push({
        file: sample.logical,
        density,
        rmse,
        maxDifference,
        psnr: rmse === 0 ? null : 20 * Math.log10(255 / rmse),
      });
      composites.push({ input: before, left: 140 + column * 396, top: 90 + row * rowHeight });
      composites.push({ input: after, left: 338 + column * 396, top: 90 + row * rowHeight });
    }
  }
  labels += '</svg>';
  composites.push({ input: Buffer.from(labels), left: 0, top: 0 });
  await sharp({ create: { width, height, channels: 4, background: '#e7e7ed' } })
    .composite(composites)
    .png()
    .toFile(join(output, `${kind}.png`));
}

for (const kind of ['frame', 'yard', 'battle']) {
  /** candidates、samples 选择中等与较大原图，均来自实际采用的缩略图。 */
  const candidates = report.records
    .filter((row) => row.resized && row.logical.startsWith(`assets/cosmetics/${kind}-`))
    .sort((a, b) => a.sourceBytes - b.sourceBytes);
  const samples = [
    ...new Set([candidates[Math.floor(candidates.length / 2)], candidates.at(-1)]),
  ].filter((row): row is PublishedImageRecord => !!row);
  if (samples.length) await makeSheet(kind, samples);
}
writeAssetFile(join(output, 'metrics.json'), JSON.stringify(metrics, null, 2));
console.info(
  JSON.stringify({
    comparisons: metrics.length,
    maxRmse: Math.max(...metrics.map((row) => row.rmse)),
    output,
  }),
);
