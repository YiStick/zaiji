/** @file 核对发布图片的实际字节、全部 RGBA、颜色配置、保留依赖与离线类别分片。 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { assetHash } from './asset-files.ts';
import { mapAssetWork } from './asset-work.ts';
import { imagePixels } from './image-codec.ts';
import { imageThumbnailBounds } from './image-policy.ts';
import { readImagePublication } from './image-report.ts';
import type { PublishedImageRecord } from './image-types.ts';
import { stripPngXmp } from './png-metadata.ts';
import { readBuildManifest, staticImports } from './build-manifest.ts';

/** root、dist、source、report 为当前实际产物及本次生成的、已验证结构的报告。 */
const root = process.cwd();
const dist = resolve(process.argv[2] ?? 'dist');
const source = resolve(root, 'public');
const report = readImagePublication(resolve(root, '.asset-cache/image-publication.json'));
/** publications 按实际输出文件分组，各逻辑源图仍逐一比对。 */
const publications = new Map<string, PublishedImageRecord[]>();
for (const record of report.records) {
  /** siblings 共享实际产物，但各自有独立的源图、哈希和映射。 */
  const siblings = publications.get(record.published);
  if (siblings) siblings.push(record);
  else publications.set(record.published, [record]);
}
/** rawChecks 保存每份实际产物下独立的原始通道比较次数。 */
const rawChecks = await mapAssetWork([...publications], async ([file, records]) => {
  /** published、actual、icc 供同组复用，像素缓冲区只在当前任务中存活。 */
  const published = readFileSync(join(dist, file));
  const [actual, { icc }] = await Promise.all([
    imagePixels(published),
    sharp(published).metadata(),
  ]);
  const byteHash = assetHash(published);
  const pixelHash = assetHash(actual.data);
  /** rawActual 仅在需要核对原始通道时解码。 */
  let rawActual: Buffer | undefined;
  let rawCount = 0;
  for (const record of records) {
    assert.equal(byteHash, record.sha256, `图片字节损坏：${record.logical}`);
    assert.equal(published.length, record.bytes);
    /** original 是当前逻辑源图，PNG 源副本去除不参与发布的 XMP。 */
    const original = stripPngXmp(readFileSync(join(source, record.logical)));
    if (!record.resized && file.endsWith('.png'))
      assert(published.equals(original), `保留格式的图片字节发生变化：${record.logical}`);
    assert(!existsSync(join(dist, record.logical)), `逻辑源图被重复打包：${record.logical}`);
    /** expected、bounds 在缩略图模式用指定尺寸生成参考。 */
    let expected = original;
    const bounds = imageThumbnailBounds(record.logical);
    if (record.resized) {
      assert(bounds, `未核实的图片被缩放：${record.logical}`);
      expected = await sharp(original)
        .keepIccProfile()
        .resize({ ...bounds, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
        .png()
        .toBuffer();
    }
    /** reference、sourceMetadata 用于逐字节比对 RGBA（含透明像素）及内嵌色彩配置。 */
    const [reference, sourceMetadata] = await Promise.all([
      imagePixels(expected),
      sharp(original).metadata(),
    ]);
    assert.equal(actual.info.width, record.width);
    assert.equal(actual.info.height, record.height);
    assert.equal(pixelHash, record.pixelHash);
    assert(actual.data.equals(reference.data), `图片像素不一致：${record.logical}`);
    assert.deepEqual(icc, sourceMetadata.icc, `ICC 不一致：${record.logical}`);
    if (icc || record.resized) {
      /** rawReference 忽略 ICC 后比对，避免色域裁切掩盖通道差异。 */
      rawActual ??= await sharp(published, { ignoreIcc: true })
        .toColourspace('srgb')
        .ensureAlpha()
        .raw()
        .toBuffer();
      const rawReference = await sharp(expected, { ignoreIcc: true })
        .toColourspace('srgb')
        .ensureAlpha()
        .raw()
        .toBuffer();
      assert(rawActual.equals(rawReference), `原始 RGBA 不一致：${record.logical}`);
      rawCount += 1;
    }
    /** family、name 逐项核对地址映射。 */
    const [, family, name] = record.logical.split('/');
    assert.equal(`assets/images/${report.aliases[family]?.[name]}`, file);
  }
  return rawCount;
});
for (const entry of report.preserved) {
  /** bytes 校验模型和动画等原地址资源在最终产物中仍然完整。 */
  const bytes = readFileSync(join(dist, entry.file));
  assert.equal(assetHash(bytes), entry.sha256, `运行依赖字节不一致：${entry.file}`);
}
for (const file of report.excluded)
  assert(!existsSync(join(dist, file)), `未使用原稿进入安装产物：${file}`);
assert.equal(readdirSync(join(dist, 'assets/images')).length, report.stats.uniqueImages);
/** manifest、startup、imageModules 核对类别索引按需加载，不额外占据启动依赖。 */
const manifest = readBuildManifest(dist);
const startup = staticImports('index.html', manifest);
const imageModules = Object.keys(manifest).filter((key) =>
  key.includes('virtual:published-images/'),
);
assert.equal(imageModules.length, Object.keys(report.aliases).length, '图片类别离线分片不完整');
for (const key of imageModules) assert(!startup.has(key), '全量图片映射提前进入启动依赖');
console.info(
  JSON.stringify({
    ...report.stats,
    pixelAndIccVerified: report.records.length,
    separateRawChecks: rawChecks.reduce((total, count) => total + count, 0),
    preservedDependencies: report.preserved.length,
    lazyImageModules: imageModules.length,
  }),
);
