/** @file 对全部静态 PNG 执行第一阶段原尺寸无损编码，记录逐图结果，不写原图和安装产物。 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  assetHash,
  assertAssetDirectories,
  listAssetFiles,
  writeAssetFile,
} from './asset-files.ts';
import { mapAssetWork } from './asset-work.ts';
import { cachedPng } from './image-cache.ts';
import { isPublishedImage } from './image-policy.ts';
import { stripPngXmp } from './png-metadata.ts';

/** source、cache 是原始素材和仅供生成的编码缓存，二者互不包含。 */
const source = resolve('public');
const cache = resolve('.asset-cache/image-codec');
assertAssetDirectories(source, cache);
/** files、pending 对同内容只执行一次编码；completed 用于有界进度提示。 */
const files = listAssetFiles(source).filter(isPublishedImage);
const pending = new Map<string, ReturnType<typeof cachedPng>>();
let completed = 0;
/** records 保留完整逻辑编号和像素核对结果，不把不同游戏编号合并为一个类型。 */
const records = await mapAssetWork(files, async (file) => {
  /** input 是去 XMP 后的副本；hash 用于识别不同文件名的同一内容。 */
  const input = stripPngXmp(readFileSync(join(source, file)));
  const hash = assetHash(input);
  let encoding = pending.get(hash);
  if (!encoding) {
    encoding = cachedPng(input, cache);
    pending.set(hash, encoding);
  }
  /** result 经过像素与 ICC 检查；只记录统计而不保留大块字节在报告中。 */
  const result = await encoding;
  if (++completed % 100 === 0) console.info(`已校验 ${completed}/${files.length} 张原尺寸图片`);
  return {
    logical: file,
    sourceBytes: input.length,
    bytes: result.data.length,
    format: result.format,
    width: result.width,
    height: result.height,
    pixelHash: result.pixelHash,
    reason: result.reason,
  };
});
/** report 汇总已完成全量编码的实际结果，不能用抽样比例代替它。 */
const report = {
  images: files.length,
  uniqueInputs: pending.size,
  sourceBytes: records.reduce((sum, row) => sum + row.sourceBytes, 0),
  selectedBytes: records.reduce((sum, row) => sum + row.bytes, 0),
  converted: records.filter((row) => row.format === 'webp').length,
  records,
};
writeAssetFile(resolve('.asset-cache/image-lossless-report.json'), JSON.stringify(report, null, 2));
console.info(JSON.stringify({ ...report, records: undefined }));
