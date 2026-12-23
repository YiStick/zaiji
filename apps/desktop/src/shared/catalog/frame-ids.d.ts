/** @file 声明由外观资料生成的极简头像框编号虚拟模块，避免首屏静态拉入完整外观图鉴。 */
declare module 'virtual:frame-ids' {
  /** 已核实存在本地图标资源的头像框编号列表。 */
  const frameIds: readonly string[];
  export default frameIds;
}
