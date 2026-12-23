/** @file 声明构建阶段生成的御魂有效用途及其数据类型。 */
declare module 'virtual:shu-use-rules' {
  /** 只读的有效用途事实，条目编号和原始组合由构建工具校对。 */
  export const shuUseRules: readonly import('./shu-types').ShuUseRule[];
}
