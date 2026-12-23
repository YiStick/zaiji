/** @file 以实际游戏导出的清单关联结界卡名称、星级档位与本地图标，缺失素材保持未知。 */
import manifest from './data/realm-card-icons.json';

/** icons 只关联清单核实的 17 类基础原图；未列入类型保持缺图，不借用其他类型图片。 */
const icons = new Map(manifest.cards.map((card) => [card.name, card.file]));
/** tierVariants 关联四类常规结界卡 4–5★ 与 6★ 原版分档图标。 */
const midTierIcons = new Map(
  manifest.tierVariants
    .filter((item) => item.starRange === '4~5★')
    .map((item) => [item.name, item.file]),
);
const highTierIcons = new Map(
  manifest.tierVariants
    .filter((item) => item.starRange === '6★')
    .map((item) => [item.name, item.file]),
);

/** 获取一种结界卡的本地原版图标，传入星级时自动匹配 1–3★ / 4–5★ / 6★ 分档原图。
 * @param name 已核实的结界卡名称或未知类型显示名称。
 * @param star 可选结界卡星级（1–6）。
 * @returns 图标地址；未知类型或缺图时返回空值，不借用其他卡片图片。
 */
export function realmCardIcon(name: string, star?: number | null): string | null {
  let file: string | undefined;
  if (star != null && Number.isFinite(star)) {
    if (star >= 6) file = highTierIcons.get(name);
    else if (star >= 4) file = midTierIcons.get(name);
  }
  file ??= icons.get(name);
  return file ? `/assets/realm-cards/${file}` : null;
}
