/** @file 预览站构建期真实游戏图标目录虚拟模块类型声明。 */

declare module "virtual:playground-game-catalog" {
  export interface PlaygroundAssetItem {
    readonly id: string;
    readonly name: string;
    readonly meta: string;
    readonly src: string;
    readonly sub?: string;
  }

  export interface PlaygroundAssetGroup {
    readonly id: string;
    readonly label: string;
    readonly subFilters?: readonly string[];
    readonly items: readonly PlaygroundAssetItem[];
  }

  export const PLAYGROUND_GAME_ASSET_GROUPS: readonly PlaygroundAssetGroup[];
  export const PLAYGROUND_TOTAL_GAME_ASSETS: number;
}
