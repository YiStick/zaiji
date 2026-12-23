/** @file @zaiji/game-assets Node/Vite 构建期插件出口（前端业务代码禁止引用）。 */

/** 构建期资产插件入口稳定标识。 */
export const GAME_ASSETS_VITE_ENTRY_ID = "@zaiji/game-assets/vite" as const;

export {
  listAssetFamilies,
  resolveGameAssetsRoot,
  sha256Buffer,
  type ResolvedAssetsRoot,
} from "./assets-root.ts";
export {
  gameAssetsVitePlugin,
  type GameAssetsVitePluginOptions,
} from "./game-assets-plugin.ts";
export { buildHeroSkillShardIndex } from "./skill-shard-index.ts";
