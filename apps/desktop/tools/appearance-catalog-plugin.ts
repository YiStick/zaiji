/** @file 为开发、测试与构建提供外观资料及轻量头像框编号虚拟模块，修改原始资料后自动重建。 */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizePath, type Plugin } from 'vite';
import { extractFrameIds, packAppearanceCatalog } from './appearance-catalog.ts';
import { updateVirtualCatalog } from './virtual-catalog-update.ts';

/** 完整外观资料与极简头像框编号各自的虚拟模块标识。 */
const catalogVirtualId = 'virtual:appearance-catalog';
const catalogResolvedId = `\0${catalogVirtualId}`;
const frameIdsVirtualId = 'virtual:frame-ids';
const frameIdsResolvedId = `\0${frameIdsVirtualId}`;

/**
 * 登记目录内全部 JSON 分片为构建监听依赖。
 * @param addWatchFile Vite 插件提供的依赖登记回调。
 * @param directory 原始外观资料目录。
 * @returns 无返回值。
 */
function watchJsonFiles(addWatchFile: (file: string) => void, directory: string): void {
  for (const file of readdirSync(directory).filter((entry) => entry.endsWith('.json'))) {
    addWatchFile(resolve(directory, file));
  }
}

/**
 * 从完整原始 JSON 生成无损的本地构建资料，同时提供首屏使用的轻量头像框编号列表。
 * @returns 支持资料更新和生产构建的 Vite 插件。
 */
export function appearanceCatalogPlugin(): Plugin {
  /** directory 根据真实项目根目录确定，不依赖启动命令的工作目录。 */
  let directory = '';
  return {
    name: 'appearance-catalog',
    /** @param config 解析完成的项目配置。@returns 无返回值。 */
    configResolved(config) {
      directory = normalizePath(resolve(config.root, 'src/shared/catalog/data/cosmetics'));
    },
    /** @param id 待解析的模块编号。@returns 内部编号或空值。 */
    resolveId(id) {
      if (id === catalogVirtualId) return catalogResolvedId;
      if (id === frameIdsVirtualId) return frameIdsResolvedId;
      return null;
    },
    /** @param id 已解析的模块编号。@returns 资料源码或空值。 */
    load(id) {
      if (id === catalogResolvedId) {
        watchJsonFiles((file) => this.addWatchFile(file), directory);
        return `export default ${JSON.stringify(packAppearanceCatalog(directory))};`;
      }
      if (id === frameIdsResolvedId) {
        watchJsonFiles((file) => this.addWatchFile(file), directory);
        return `export default ${JSON.stringify(extractFrameIds(directory))};`;
      }
      return null;
    },
    /** @param context 原始资料的新增、修改或删除事件。@returns 重载后不发送旧更新。 */
    hotUpdate(context) {
      if (!normalizePath(context.file).startsWith(`${normalizePath(directory)}/`)) return;
      const frameModule = this.environment.moduleGraph.getModuleById(frameIdsResolvedId);
      if (frameModule) this.environment.moduleGraph.invalidateModule(frameModule);
      return updateVirtualCatalog(this.environment, context.file, directory, catalogResolvedId);
    },
  };
}
