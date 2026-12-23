/** @file 五大内部子包（packages/*）跨包单向依赖与运行态隔离 ESLint 规则集。 */

/** 仅允许经公开 exports 消费其他子包，禁止穿透深层 src 路径。 */
const deepSrcPatterns = [
  { group: ['@zaiji/*/src', '@zaiji/*/src/*'], message: '仅允许通过子包公开 exports 出口导入。' },
];

/** 构造统一格式的 no-restricted-imports 规则配置。 */
function restrictImports(
  paths: readonly { readonly name: string; readonly message: string }[],
  patterns: readonly { readonly group: readonly string[]; readonly message: string }[] = [],
) {
  return ['error', { paths: [...paths], patterns: [...deepSrcPatterns, ...patterns] }] as const;
}

/** 五大子包分层单向依赖规则（对应总架构规范单向拓扑）。 */
export const packageBoundaryConfigs = [
  {
    files: ['packages/logger/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrictImports(
        [
          { name: 'react', message: '@zaiji/logger 必须保持零运行依赖，严禁导入 react。' },
          { name: 'react-dom', message: '@zaiji/logger 必须保持零运行依赖，严禁导入 react-dom。' },
          { name: 'three', message: '@zaiji/logger 严禁导入 three。' },
        ],
        [
          {
            group: ['three/*', '@tauri-apps/*', '@zaiji/*'],
            message: '@zaiji/logger 为最底层基座，严禁依赖上游包或 Tauri。',
          },
        ],
      ),
    },
  },
  {
    files: ['packages/ui/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrictImports(
        [
          { name: 'three', message: '@zaiji/ui 零 Three.js 依赖。' },
          { name: '@zaiji/game-assets', message: '@zaiji/ui 严禁反向依赖 @zaiji/game-assets。' },
          { name: '@zaiji/stage3d', message: '@zaiji/ui 严禁反向依赖 @zaiji/stage3d。' },
          {
            name: '@zaiji/asset-extractor',
            message: '运行态子包严禁导入开发态 @zaiji/asset-extractor。',
          },
        ],
        [
          {
            group: [
              'three/*',
              '@tauri-apps/*',
              '@zaiji/game-assets/*',
              '@zaiji/stage3d/*',
              '@zaiji/asset-extractor/*',
            ],
            message: '@zaiji/ui 仅允许依赖 @zaiji/logger 与宿主 react。',
          },
        ],
      ),
    },
  },
  {
    files: ['packages/game-assets/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrictImports(
        [
          { name: 'three', message: '@zaiji/game-assets 严禁导入 three。' },
          { name: '@zaiji/stage3d', message: '@zaiji/game-assets 严禁依赖 @zaiji/stage3d。' },
          {
            name: '@zaiji/asset-extractor',
            message: '运行态子包严禁导入开发态 @zaiji/asset-extractor。',
          },
        ],
        [
          {
            group: ['three/*', '@tauri-apps/*', '@zaiji/stage3d/*', '@zaiji/asset-extractor/*'],
            message: '@zaiji/game-assets 仅允许依赖 @zaiji/ui 与 @zaiji/logger。',
          },
        ],
      ),
    },
  },
  {
    files: ['packages/stage3d/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrictImports(
        [
          { name: '@zaiji/game-assets', message: '@zaiji/stage3d 严禁依赖 @zaiji/game-assets。' },
          {
            name: '@zaiji/asset-extractor',
            message: '运行态子包严禁导入开发态 @zaiji/asset-extractor。',
          },
        ],
        [
          {
            group: ['@tauri-apps/*', '@zaiji/game-assets/*', '@zaiji/asset-extractor/*'],
            message: '@zaiji/stage3d 仅允许依赖 @zaiji/ui、@zaiji/logger 与 three。',
          },
        ],
      ),
    },
  },
  {
    files: ['packages/stage3d/src/core/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrictImports(
        [
          { name: 'react', message: '@zaiji/stage3d/core 必须保持零 React 依赖。' },
          { name: 'react-dom', message: '@zaiji/stage3d/core 必须保持零 React 依赖。' },
          { name: '@zaiji/ui', message: '@zaiji/stage3d/core 严禁依赖 @zaiji/ui。' },
          {
            name: '@zaiji/game-assets',
            message: '@zaiji/stage3d/core 严禁依赖 @zaiji/game-assets。',
          },
          {
            name: '@zaiji/asset-extractor',
            message: '运行态子包严禁导入开发态 @zaiji/asset-extractor。',
          },
        ],
        [
          {
            group: [
              '@tauri-apps/*',
              '@zaiji/ui/*',
              '@zaiji/game-assets/*',
              '@zaiji/asset-extractor/*',
            ],
            message: '@zaiji/stage3d/core 仅允许纯 Three.js 与 @zaiji/logger。',
          },
        ],
      ),
    },
  },
  {
    files: ['packages/asset-extractor/src/studio/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': restrictImports(
        [],
        [{ group: ['node:*'], message: 'Web 认领台浏览器端严禁直接引用 Node 内置模块。' }],
      ),
    },
  },
];
