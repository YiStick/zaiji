/** @file @zaiji/game-assets Vite 构建期资产元数据与虚拟模块插件。 */
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { resolveGameAssetsRoot } from "./assets-root.ts";

const VIRTUAL_ID = "virtual:zaiji-game-assets-meta";
const RESOLVED_VIRTUAL_ID = `\0${VIRTUAL_ID}`;

/** 游戏资产 Vite 插件配置项。 */
export interface GameAssetsVitePluginOptions {
  /** 单仓库根目录绝对路径；省略时按默认相对路径解析。 */
  readonly workspaceRoot?: string;
}

/**
 * 创建 @zaiji/game-assets 构建期虚拟资产清单插件（前端运行态禁止直接导入本文件）。
 * @param options 可选工作区根目录配置。
 * @returns Vite 插件对象。
 */
export function gameAssetsVitePlugin(
  options: GameAssetsVitePluginOptions = {},
): Plugin {
  let workspaceRoot = options.workspaceRoot ?? "";
  return {
    name: "zaiji-game-assets",
    configResolved(config) {
      if (!workspaceRoot) {
        workspaceRoot = resolve(config.root, "../..");
      }
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_VIRTUAL_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      const info = resolveGameAssetsRoot(workspaceRoot || process.cwd());
      return `export const gameAssetsRuntimeMeta = ${JSON.stringify({
        mode: info.mode,
        families: info.families,
      })};`;
    },
  };
}
