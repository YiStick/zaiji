/** @file 构建图片发布副本及按类别加载的地址映射，开发服务继续直接读取原图。 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { prepareImagePublication, type ImagePublication } from './image-publication.ts';
import { writeAssetFile } from './asset-files.ts';

/** virtualId、prefix 分别提供类别加载器和各类别的小型映射模块。 */
const virtualId = 'virtual:published-images';
const prefix = `${virtualId}/`;

/**
 * 创建生成发布副本与离线图片映射的插件。
 * @param options 明确启用已验证缩略图时传入 thumbnails。
 * @returns 开发使用原图、构建使用发布映射的插件。
 */
export function optimizedPublicAssets(options: { thumbnails?: boolean } = {}): Plugin {
  /** publication 在构建准备完成后存在，开发不预先转码整套图片。 */
  let publication: ImagePublication | undefined;
  return {
    name: 'optimized-public-assets',
    /**
     * 根据项目根目录解析路径，显式禁用 public 时不生成资源副本。
     * @param config 用户的 Vite 配置。
     * @param environment 当前命令，开发模式使用原始逻辑地址。
     * @returns 构建期间使用的 publicDir，原始素材始终只读。
     */
    async config(config, environment) {
      if (
        environment.command !== 'build' ||
        config.publicDir === false ||
        config.build?.copyPublicDir === false
      )
        return;
      /** root、source、cache 分别为工程、原始素材和生成副本目录。 */
      const root = resolve(config.root ?? process.cwd());
      const source = resolve(root, config.publicDir ?? 'public');
      const cache = resolve(root, '.asset-cache/published');
      if (!existsSync(source)) return;
      publication = await prepareImagePublication({
        root,
        source,
        output: cache,
        codecCache: resolve(root, '.asset-cache/image-codec'),
        thumbnails: options.thumbnails,
      });
      writeAssetFile(
        resolve(root, '.asset-cache/image-publication.json'),
        JSON.stringify(publication, null, 2),
      );
      console.info(
        `[图片发布] ${publication.stats.images} 个逻辑图片，${publication.stats.uniqueImages} 份内容；实际发布 ${(publication.stats.publishedBytes / 1048576).toFixed(2)} MiB`,
      );
      return { publicDir: cache };
    },
    /** @param id 模块编号。@returns 当前插件内部编号或空值。 */
    resolveId(id) {
      return id === virtualId || id.startsWith(prefix) ? `\0${id}` : null;
    },
    /** @param id 已解析模块。@returns 惰性加载器或相应类别的地址映射。 */
    load(id) {
      if (id === `\0${virtualId}`) {
        /** families 生成独立导入，不把全量图片索引塞入启动脚本。 */
        const families = Object.keys(publication?.aliases ?? {});
        return `export default {${families.map((family) => `${JSON.stringify(family)}:()=>import(${JSON.stringify(prefix + family)})`).join(',')}};`;
      }
      if (id.startsWith(`\0${prefix}`)) {
        /** family 必须来自已生成清单，未知类别保持空映射。 */
        const family = id.slice(prefix.length + 1);
        return `export default ${JSON.stringify(publication?.aliases[family] ?? {})};`;
      }
      return null;
    },
  };
}
