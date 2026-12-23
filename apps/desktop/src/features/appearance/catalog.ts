/** @file 加载平安志参考资料中外观类型和展示信息。 */
import packed from 'virtual:appearance-catalog';
import { unpackAppearanceCatalog } from './packed-catalog';
export interface AppearanceEntry {
  /** 游戏外观或道具类型编号。 */
  id: string;
  /** 外观分类。 */
  kind: 'skin' | 'frame' | 'yard' | 'battle';
  /** 外观名称。 */
  name: string;
  /** 皮肤所属角色名称。 */
  ownerName?: string | null;
  /** 资料中的类别。 */
  category?: string | null;
  /** 官方资料标签。 */
  tags?: string[] | null;
  /** 图片原始地址，缺失时无素材。 */
  imageSource?: string | null;
  /** 是否为可收集项目。 */
  collectible?: boolean;
}
/** 当前提取的完整资料；只在使用资产资料的页面加载时还原一次。 */
export const appearanceCatalog = unpackAppearanceCatalog(packed);
