/**
 * @file 合并式神碎片编号与结界卡类型资料分片。
 */
import type { FragmentDefinition, RealmCardDefinition } from '../types/asset-types';

/** fragmentFiles 是按文件分片的式神碎片编号映射。 */
const fragmentFiles = import.meta.glob<FragmentDefinition[]>('./data/fragments/*.json', {
  eager: true,
  import: 'default',
});
/** cardFiles 保留游戏完整编号映射；defaultVisible 单独控制常规零持有类型，不删除实际资产。 */
const cardFiles = import.meta.glob<RealmCardDefinition[]>('./data/realm-cards/*.json', {
  eager: true,
  import: 'default',
});

/**
 * fragmentCatalog 与 realmCardCatalog 分别是碎片和卡片的静态映射。
 */
export const fragmentCatalog = Object.values(fragmentFiles).flat();
/** realmCardCatalog 是所有结界卡类型资料。 */
export const realmCardCatalog = Object.values(cardFiles).flat();
