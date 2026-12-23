/**
 * @file 客户端、测试和工具配置的 TypeScript 质量与 React Hook 检查配置。
 */
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import {
  BARE_NODE_BUILTIN_IMPORTS,
  DESKTOP_LEGACY_INDEX_KEY_FILES,
} from './tools/eslint-legacy-baselines.ts';

/** 前端、全部测试及工具配置共用同一组规则，避免遗漏 TSX 测试。 */
const checkedFiles = [
  'src/**/*.{ts,tsx}',
  'tests/**/*.{ts,tsx}',
  'tools/**/*.{ts,tsx}',
  '*config.ts',
];

/**
 * 配置项适用于源码、测试与工具；生成资料与构建产物不参与代码检查。
 */
export default [
  { ignores: ['dist/**', 'node_modules/**', 'src/shared/catalog/data/**', 'target*/**'] },
  js.configs.recommended,
  {
    files: checkedFiles,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: globals.browser,
    },
    plugins: { react, 'react-hooks': reactHooks },
    settings: { react: { version: 'detect' } },
    rules: {
      'react/jsx-uses-vars': 'error',
      'react/jsx-key': 'error',
      'react/jsx-no-duplicate-props': 'error',
      'react/jsx-no-undef': 'error',
      'react/no-direct-mutation-state': 'error',
      'react/button-has-type': 'error',
      'react/no-array-index-key': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'max-statements-per-line': ['error', { max: 1 }],
      'max-lines': ['error', { max: 200, skipComments: true, skipBlankLines: false }],
    },
  },
  {
    files: checkedFiles,
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': 'allow-with-description', 'ts-ignore': true, 'ts-nocheck': true },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
          fixStyle: 'separate-type-imports',
          disallowTypeAnnotations: false,
        },
      ],
      '@typescript-eslint/no-unused-vars': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.d.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@zaiji/asset-extractor',
              message: '开发态离线提取子包严禁进入客户端运行态。',
            },
            {
              name: '@zaiji/game-assets/vite',
              message: 'Node 构建期资产插件严禁被前端运行态代码导入。',
            },
          ],
          patterns: [
            {
              group: ['@zaiji/asset-extractor/*', '@zaiji/*/src', '@zaiji/*/src/*'],
              message: '仅允许通过运行态子包公开 exports 出口导入。',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: 'ExportDefaultDeclaration', message: '业务源码使用命名导出。' },
        { selector: 'ExportAllDeclaration', message: '显式列出公开导出，避免扩大模块边界。' },
        {
          selector:
            'JSXExpressionContainer > LogicalExpression[operator="&&"][left.property.name="length"]',
          message: 'JSX 禁止直接写 list.length && <Node/>，请使用 list.length > 0 避免泄露数字 0。',
        },
        {
          selector:
            'JSXElement[openingElement.name.name="Card"] JSXElement[openingElement.name.name="Card"]',
          message: '禁止在 Card 内部直接嵌套 Card（卡片套娃），请改用语义分区或扁平布局。',
        },
        {
          selector:
            'BinaryExpression[operator=/^[!=]==?$/] > BinaryExpression[operator=/^[<>]=?$/]',
          message: '禁止未加括号混写等值与大小比较（如 a !== b > 0），请显式加括号消除优先级歧义。',
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.d.ts', 'src/features/desktop-pet/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@zaiji/asset-extractor',
              message: '开发态离线提取子包严禁进入客户端运行态。',
            },
            {
              name: '@zaiji/game-assets/vite',
              message: 'Node 构建期资产插件严禁被前端运行态代码导入。',
            },
            {
              name: 'three',
              message:
                '普通业务页与逢魔小窗严禁导入 three，3D 能力收敛至 desktop-pet 或懒加载舞台。',
            },
            {
              name: '@zaiji/stage3d',
              message:
                '普通业务页与逢魔小窗严禁静态导入 @zaiji/stage3d，请按需懒加载或收敛至 desktop-pet。',
            },
          ],
          patterns: [
            {
              group: ['@zaiji/asset-extractor/*', '@zaiji/*/src', '@zaiji/*/src/*'],
              message: '仅允许通过运行态子包公开 exports 出口导入。',
            },
            {
              group: ['three/*', '@zaiji/stage3d/*'],
              message: '普通业务页与逢魔小窗严禁导入 three 或 @zaiji/stage3d 子入口。',
            },
          ],
        },
      ],
    },
  },
  {
    files: [...DESKTOP_LEGACY_INDEX_KEY_FILES],
    rules: {
      'react/no-array-index-key': 'off',
    },
  },
  {
    files: ['tools/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...BARE_NODE_BUILTIN_IMPORTS,
            {
              name: 'node:child_process',
              importNames: ['exec', 'execSync'],
              message:
                'Node 工具脚本严禁使用 exec/execSync 壳字符串拼接，请改用 execFileSync/spawnSync。',
            },
          ],
        },
      ],
    },
  },
];
