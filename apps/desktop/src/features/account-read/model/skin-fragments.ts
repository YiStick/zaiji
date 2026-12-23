/** @file 用皮肤资料识别资源中的皮肤碎片。 */
import type { AssetItem } from '../../../shared/types/asset-types';
import { appearanceCatalog } from '../../appearance/catalog';

/** skins 只索引已核对的皮肤名称；entry 是皮肤资料，不代表账号实际持有。 */
const skins = new Map(
  appearanceCatalog.filter((entry) => entry.kind === 'skin').map((entry) => [entry.name, entry]),
);

/**
 * 名称与皮肤资料完全一致时才归类，避免将其他碎片误认作皮肤碎片。
 * @param item 已读取的资源记录，名称缺失时不推断碎片类型。
 * @returns 资源名称是否对应已核对的皮肤碎片。
 */
export function isSkinFragment(item: AssetItem): boolean {
  /** match 是移除中文或英文括号中的碎片后缀后得到的候选皮肤名称。 */
  const match = item.name?.match(/^(.+)[(（]碎片[)）]$/);
  return Boolean(match && skins.has(match[1]));
}

/**
 * 将已持有碎片关联到皮肤卡片资料，不把静态资料当作账号持有记录。
 * @param items 游戏返回的资源列表，空值表示未读取。
 * @returns 数量大于零的已识别皮肤碎片，输入缺失时保留未读取状态。
 */
export function buildSkinFragments(items: AssetItem[] | null | undefined) {
  return items
    ?.filter((item) => isSkinFragment(item) && item.amount > 0)
    .map((item) => {
      /** name 是已精确匹配的皮肤名称；skin 是该名称对应的已核对展示资料。 */
      const name = item.name!.replace(/[(（]碎片[)）]$/, '');
      const skin = skins.get(name)!;
      return {
        ...item,
        name,
        rarity: skin.ownerName ?? '所属式神未知',
        avatar: skin.imageSource ? `/assets/cosmetics/skin-${skin.id}.png` : null,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}
