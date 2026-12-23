/** @file 为 @zaiji/stage3d 的 React 19 act() 测试环境声明全局标识，消除无关 stderr 告警。 */
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
