/** @file @zaiji/ui 全量 8 分区活体设计系统预览站 Vite 配置。 */
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { playgroundCatalogPlugin } from "./catalog-plugin.ts";

const repoRoot = resolve(import.meta.dirname, "../../..");

export default defineConfig({
  root: resolve(import.meta.dirname),
  publicDir: resolve(repoRoot, "apps/desktop/public"),
  plugins: [playgroundCatalogPlugin()],
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: [
      {
        find: "@zaiji/ui",
        replacement: resolve(repoRoot, "packages/ui/src/index.ts"),
      },
      {
        find: "@zaiji/game-assets/styles",
        replacement: resolve(repoRoot, "packages/game-assets/src/styles"),
      },
      {
        find: "@zaiji/game-assets",
        replacement: resolve(repoRoot, "packages/game-assets/src/index.ts"),
      },
      {
        find: "@zaiji/stage3d/core",
        replacement: resolve(repoRoot, "packages/stage3d/src/core/index.ts"),
      },
      {
        find: "@zaiji/stage3d",
        replacement: resolve(repoRoot, "packages/stage3d/src/index.ts"),
      },
      /** 显式映射 three/addons，避免前缀别名 "three" 绕过 three/package.json 的 exports 映射。 */
      {
        find: /^three\/addons$/,
        replacement: resolve(
          repoRoot,
          "packages/stage3d/node_modules/three/examples/jsm/Addons.js",
        ),
      },
      {
        find: "three/addons",
        replacement: resolve(
          repoRoot,
          "packages/stage3d/node_modules/three/examples/jsm",
        ),
      },
      {
        find: "three",
        replacement: resolve(repoRoot, "packages/stage3d/node_modules/three"),
      },
    ],
  },
  server: {
    fs: { allow: [repoRoot] },
  },
  optimizeDeps: {
    exclude: ["@zaiji/ui", "@zaiji/game-assets", "@zaiji/stage3d"],
  },
  build: {
    outDir: resolve(import.meta.dirname, "../dist/playground"),
    emptyOutDir: true,
    copyPublicDir: false,
  },
});
