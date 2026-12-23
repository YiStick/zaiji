/** @file 为技能按需加载提供构建时虚拟索引，资料修改后使开发服务重新生成索引。 */
import { basename, resolve } from 'node:path';
import { normalizePath } from 'vite';
import type { Plugin } from 'vite';
import { buildHeroSkillIndex } from './hero-skill-index.ts';
import { updateVirtualCatalog } from './virtual-catalog-update.ts';

/** virtualId 是源码导入入口，resolvedId 是仅供 Vite 内部识别的模块编号。 */
const virtualId = 'virtual:hero-skill-index';
const resolvedId = `\0${virtualId}`;

/**
 * 生成轻量索引模块，浏览器无需提前读取所有技能详情。
 * @returns 支持生产构建、离线分片和开发更新的 Vite 插件。
 */
export function heroSkillIndex(): Plugin {
  /** directory 在配置完成后使用真实项目根目录，兼容从其他目录启动构建。 */
  let directory = '';
  return {
    name: 'hero-skill-index',
    /** @param config 已解析的项目配置。@returns 无返回值，只保存资料目录。 */
    configResolved(config) {
      directory = normalizePath(resolve(config.root, 'src/shared/catalog/data/skill-details'));
    },
    /** @param id 源码请求的模块编号。@returns 虚拟模块内部编号或空值。 */
    resolveId(id) {
      return id === virtualId ? resolvedId : null;
    },
    /** @param id 解析后的模块编号。@returns 由实际资料生成的索引源码或空值。 */
    load(id) {
      if (id !== resolvedId) return null;
      /** index 来自当前资料；file 逐个登记实际文件，避免把目录误作模块依赖。 */
      const index = buildHeroSkillIndex(directory);
      for (const file of new Set(Object.values(index).flat()))
        this.addWatchFile(resolve(directory, basename(file)));
      return `export default ${JSON.stringify(index)};`;
    },
    /** @param context 本次资料更新与开发服务。@returns 重载时不继续发送旧模块更新。 */
    hotUpdate(context) {
      return updateVirtualCatalog(this.environment, context.file, directory, resolvedId);
    },
  };
}
