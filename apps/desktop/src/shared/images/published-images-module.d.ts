/** @file 声明构建阶段生成的分类图片加载器，文件名与运行模块保持独立。 */
declare module 'virtual:published-images' {
  /** loaders 在生产构建时生成，开发模式使用空对象和原图地址。 */
  const loaders: import('./image-resolver').ImageLoaders;
  export default loaders;
}
