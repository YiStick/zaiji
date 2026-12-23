/** @file 共用虚拟资料模块的开发更新逻辑，生成与校验仍由各资料插件负责。 */
import { normalizePath, type DevEnvironment, type EnvironmentModuleNode } from 'vite';

/**
 * 原始资料变更后失效虚拟模块并重载页面，处理新增、修改与删除。
 * @param environment 当前开发环境，保持客户端与其他环境各自的模块图。
 * @param file 发生变化的绝对文件路径。
 * @param directory 本插件负责的资料目录。
 * @param moduleId 已解析的虚拟模块编号。
 * @returns 属于当前目录时停止旧模块更新，其他目录保持原流程。
 */
export function updateVirtualCatalog(
  environment: DevEnvironment,
  file: string,
  directory: string,
  moduleId: string,
): EnvironmentModuleNode[] | undefined {
  if (!normalizePath(file).startsWith(`${normalizePath(directory)}/`)) return;
  /** module 是当前环境已加载的资料模块，未访问该资料时无需预先创建。 */
  const module = environment.moduleGraph.getModuleById(moduleId);
  if (module) environment.moduleGraph.invalidateModule(module);
  environment.hot.send({ type: 'full-reload' });
  return [];
}
