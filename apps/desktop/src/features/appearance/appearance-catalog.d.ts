/** @file 声明由原始外观 JSON 自动生成的本地紧凑资料模块。 */
declare module 'virtual:appearance-catalog' {
  /** 已通过构建校验的图片目录和外观记录，不包含账号持有数据。 */
  const catalog: import('./packed-catalog').PackedAppearanceCatalog;
  export default catalog;
}
