/** @file 统一维护源码的排版，采用两空格、单引号和可读的行宽，不处理生成资料。 */
import type { Config } from 'prettier';

/** 格式参数只约束机械排版，业务边界继续由 ESLint、测试和人工审查验证。 */
const config: Config = {
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  singleQuote: true,
  jsxSingleQuote: false,
  semi: true,
  trailingComma: 'all',
  endOfLine: 'lf',
};

export default config;
