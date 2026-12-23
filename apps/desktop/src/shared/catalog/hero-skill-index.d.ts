/** @file 声明构建时生成的式神技能分片索引，运行时只包含编号和本地导入路径。 */
declare module 'virtual:hero-skill-index' {
  /** index 由实际资料中的 heroId 生成，不包含账号状态或技能详情正文。 */
  const index: Record<string, string[]>;
  export default index;
}
