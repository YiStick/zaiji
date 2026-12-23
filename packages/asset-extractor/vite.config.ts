/** @file @zaiji/asset-extractor 本地 Web 认领工作台 Vite 配置（仅监听 127.0.0.1）。 */
import { defineConfig } from "vite";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 1440,
    strictPort: true,
  },
});
