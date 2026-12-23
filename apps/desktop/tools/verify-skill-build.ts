/** @file 核对生产构建的技能分片完整性、按需依赖及原始资料一致性，不连接网络。 */
import { deepStrictEqual, ok } from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readBuildManifest, staticImports } from './build-manifest.ts';

/** dist、manifest 分别为本地产物目录及经验证的模块清单。 */
const dist = resolve('dist');
const manifest = readBuildManifest(dist);
/** heroKey 是技能界面入口，skillKeys 是全部真实技能详情模块。 */
const heroKey = 'src/features/account-read/components/HeroSkillCell.tsx';
const skillKeys = Object.keys(manifest).filter((key) =>
  /skill-details\/skills-\d+\.json$/.test(key),
);
/** sourceKeys 是全部原始分片，不能因构建遗漏而误报离线资料完整。 */
const sourceKeys = readdirSync('src/shared/catalog/data/skill-details')
  .filter((file) => /^skills-\d+\.json$/.test(file))
  .map((file) => `src/shared/catalog/data/skill-details/${file}`);
deepStrictEqual([...skillKeys].sort(), sourceKeys.sort(), '生产构建遗漏或多出技能分片');
/** required 是打开技能界面必须加载的静态模块，不应包含全部技能正文。 */
const required = staticImports(heroKey, manifest);
ok(manifest[heroKey], '缺少技能界面构建入口');
ok(skillKeys.length > 0, '缺少技能详情构建分片');
ok(
  skillKeys.every((key) => !required.has(key)),
  '技能正文被提前放入静态依赖',
);
for (const [key, entry] of Object.entries(manifest)) {
  ok(existsSync(join(dist, entry.file)), `离线产物缺失：${entry.file}`);
  for (const dependency of [...(entry.imports ?? []), ...(entry.dynamicImports ?? [])]) {
    ok(manifest[dependency], `依赖未记录在构建清单：${key} -> ${dependency}`);
  }
}
for (const key of skillKeys) {
  /** source 是原始资料；module 是从离线产物直接导入的模块，不使用 HTTP 或外部服务。 */
  const source: unknown = JSON.parse(readFileSync(key, 'utf8'));
  const module: unknown = await import(pathToFileURL(join(dist, manifest[key].file)).href);
  ok(module && typeof module === 'object' && 'default' in module, `分片导出无效：${key}`);
  deepStrictEqual(module.default, source, `技能资料构建前后不一致：${key}`);
}
/** heroBytes、largestShard 分别为技能入口大小和最大详情分片大小。 */
const heroBytes = readFileSync(join(dist, manifest[heroKey].file));
const largestShard = Math.max(
  ...skillKeys.map((key) => statSync(join(dist, manifest[key].file)).size),
);
console.info(
  JSON.stringify({
    skillShards: skillKeys.length,
    heroEntryBytes: heroBytes.length,
    heroEntryGzipBytes: gzipSync(heroBytes).length,
    largestShardBytes: largestShard,
    staticSkillShards: skillKeys.filter((key) => required.has(key)).length,
    offlineDataParity: true,
  }),
);
