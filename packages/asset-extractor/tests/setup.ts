/** @file 为 @zaiji/asset-extractor 的 React 19 act() DOM 测试环境声明全局标识。 */
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
