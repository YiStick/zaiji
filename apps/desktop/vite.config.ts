/**
 * @file Vite 开发服务及 React JSX 自动转换配置。
 */
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { optimizedPublicAssets } from './tools/optimized-public-plugin.ts';
import { heroSkillIndex } from './tools/hero-skill-index-plugin.ts';
import { appearanceCatalogPlugin } from './tools/appearance-catalog-plugin.ts';
import { shuRulesPlugin } from './tools/shu-rules-plugin.ts';

export default defineConfig({
  /** 构建时发布经过逐像素核对的图片副本，逻辑地址由按需加载映射解析。 */
  plugins: [
    optimizedPublicAssets({ thumbnails: true }),
    heroSkillIndex(),
    appearanceCatalogPlugin(),
    shuRulesPlugin(),
  ],
  /**
   * 使用自动 JSX 运行时，组件文件无需仅为 JSX 导入 React。
   */
  oxc: { jsx: { runtime: 'automatic' } },
  /** 分别构建主页面、桌宠与独立逢魔查题浮窗；manifest 用于核对离线分片及其静态、动态依赖。 */
  build: {
    /** CI 源码构建检查可显式跳过全仓 4,333 张图片冷转码（由专项单测与发版脚本兜底），本地与发版默认保持完整发布。 */
    copyPublicDir: process.env.ZAIJI_CI_SKIP_IMAGE_ENCODE !== '1',
    manifest: true,
    rollupOptions: {
      input: {
        main: 'index.html',
        pet: 'pet.html',
        petFengmo: resolve(import.meta.dirname, 'pet-fengmo.html'),
      },
      /** 显式启用严格摇树优化，消除无副作用属性读取与未知全局访问残留。 */
      treeshake: {
        propertyReadSideEffects: false,
        unknownGlobalSideEffects: false,
      },
    },
  },
  /** 排除内部源码直出子包的预构建缓存，保障修改子包源码时客户端 50ms 级即时热更新。 */
  optimizeDeps: {
    exclude: ['@zaiji/logger', '@zaiji/ui', '@zaiji/game-assets', '@zaiji/stage3d'],
  },
  /**
   * 排除后端缓存、测试报告和临时产物；继续监听源码与原始 public 素材。
   */
  server: {
    watch: {
      ignored: [
        '**/src-tauri/**',
        '**/target/**',
        '**/target-*/**',
        '**/coverage/**',
        '**/artifacts/**',
        '**/.asset-cache/**',
        '**/.extractor-cache/**',
        '**/.*-dist*/**',
        '**/*.log',
      ],
    },
  },
});
