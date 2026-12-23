/**
 * @file 五大内部子包（packages/*）统一 TypeScript/React 质量与跨包单向依赖 ESLint 配置。
 */
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import { packageBoundaryConfigs } from './eslint-package-boundaries.ts';
import { PACKAGE_LEGACY_INDEX_KEY_FILES } from './eslint-legacy-baselines.ts';

/** 五大内部子包的源码、测试与 UI 预览站文件匹配范围（以仓库根为 basePath）。 */
const packageFiles = [
  'packages/*/src/**/*.{ts,tsx}',
  'packages/*/tests/**/*.{ts,tsx}',
  'packages/ui/playground/**/*.{ts,tsx}',
];

export default [
  {
    ignores: [
      'packages/*/dist/**',
      'packages/*/node_modules/**',
      'packages/*/coverage/**',
      'packages/asset-extractor/unpacker-rs/**',
    ],
  },
  js.configs.recommended,
  {
    files: packageFiles,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { react, 'react-hooks': reactHooks },
    settings: { react: { version: '19.0' } },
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
    files: packageFiles,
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
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['packages/*/src/**/*.{ts,tsx}'],
    ignores: ['packages/*/src/**/*.d.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'ExportDefaultDeclaration', message: '子包源码一律使用具名导出。' },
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
    files: [...PACKAGE_LEGACY_INDEX_KEY_FILES],
    rules: {
      'react/no-array-index-key': 'off',
    },
  },
  ...packageBoundaryConfigs,
];
