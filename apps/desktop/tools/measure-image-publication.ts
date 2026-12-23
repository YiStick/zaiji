/** @file 按顺序测量原尺寸发布和缩略图发布，供同构建参数的安装包对比使用。 */
import { resolve } from 'node:path';
import { prepareImagePublication } from './image-publication.ts';
import { writeAssetFile } from './asset-files.ts';

/** stage 只接受两种明确策略，不读取任意输出路径。 */
const stage = process.argv[2] ?? 'full';
if (!['full', 'thumbnails'].includes(stage)) throw new Error('发布测量只支持 full 或 thumbnails');
/** publication 从保留的原图和编码缓存生成，使用与正式插件一致的发布目录。 */
const publication = await prepareImagePublication({
  root: process.cwd(),
  source: resolve('public'),
  output: resolve('.asset-cache/published'),
  codecCache: resolve('.asset-cache/image-codec'),
  thumbnails: stage === 'thumbnails',
});
writeAssetFile(
  resolve(`.asset-cache/image-publication-${stage}.json`),
  JSON.stringify(publication, null, 2),
);
writeAssetFile(
  resolve('.asset-cache/image-publication.json'),
  JSON.stringify(publication, null, 2),
);
console.info(JSON.stringify({ stage, ...publication.stats }));
