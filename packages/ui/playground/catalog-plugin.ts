/** @file 预览站全量 3,715 枚真实游戏高清资产索引与内置 3D 实模静态路由 Vite 插件。 */
import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { buildPlaygroundGameCatalog } from "./catalog-plugin-groups.ts";

const VIRTUAL_ID = "virtual:playground-game-catalog";
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

/** 创建挂载全仓真实游戏原图检索索引与晴明 GLB 实模直读的插件。 */
export function playgroundCatalogPlugin(): Plugin {
  const repoRoot = resolve(import.meta.dirname, "../../..");
  const seimeiGlb = resolve(
    repoRoot,
    "packages/stage3d/assets/seimei/seimei-child.glb",
  );
  return {
    name: "zaiji-playground-catalog",
    configureServer(server) {
      server.middlewares.use(
        "/stage3d-assets/seimei/seimei-child.glb",
        (_req, res) => {
          if (!existsSync(seimeiGlb)) {
            res.statusCode = 404;
            res.end("Not found");
            return;
          }
          res.setHeader("Content-Type", "model/gltf-binary");
          createReadStream(seimeiGlb).pipe(res);
        },
      );
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const { groups, total } = buildPlaygroundGameCatalog(repoRoot);
      return `export const PLAYGROUND_GAME_ASSET_GROUPS = ${JSON.stringify(groups)};
export const PLAYGROUND_TOTAL_GAME_ASSETS = ${total};`;
    },
  };
}
