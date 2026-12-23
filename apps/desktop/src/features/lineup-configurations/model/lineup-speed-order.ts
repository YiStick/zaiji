/**
 * @file 根据式神与阴阳师速度要求自动计算出手配速顺序链，并检测相邻速度区间重叠。
 */
import { roleCatalog } from '../../../shared/catalog/role-catalog';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type { LineupVariant, ShikigamiSlotConfig, SpeedOrderItem, StatBound } from './lineup-types';

/** 查找槽位指定属性的区间条件。@param slot 式神槽位。@param stat 目标属性。@returns 区间或 undefined。 */
export function findStatBound(
  slot: ShikigamiSlotConfig,
  stat: StatBound['stat'],
): StatBound | undefined {
  return slot.soul.bounds.find((item) => item.stat === stat);
}

/** 获取式神或槽位展示名称。@param slot 式神槽位。@param index 槽位序号。@returns 展示名称。 */
export function slotDisplayName(slot: ShikigamiSlotConfig, index: number): string {
  if (slot.heroId === null) return `槽位 ${index + 1}`;
  return shikigamiCatalog[String(slot.heroId)]?.name ?? `式神 #${slot.heroId}`;
}

/** 计算当前档位的自动出手配速链，并标注区间倒挂或相邻重叠冲突。@param variant 阵容档位。@returns 降序排列的配速链。 */
export function computeSpeedOrder(variant: LineupVariant): readonly SpeedOrderItem[] {
  const roleName = roleCatalog.get(variant.onmyoji.roleId)?.name ?? '阴阳师';
  const onmyojiSpeed = Number.isFinite(variant.onmyoji.speed) ? variant.onmyoji.speed : 128;
  const rawItems: Array<{
    slotId: string;
    isOnmyoji: boolean;
    label: string;
    entityId: number | null;
    minSpeed: number | null;
    maxSpeed: number | null;
    sortSpeed: number;
    inverted: boolean;
  }> = [
    {
      slotId: 'onmyoji',
      isOnmyoji: true,
      label: roleName,
      entityId: variant.onmyoji.roleId,
      minSpeed: onmyojiSpeed,
      maxSpeed: onmyojiSpeed,
      sortSpeed: onmyojiSpeed,
      inverted: false,
    },
  ];
  variant.slots.forEach((slot, idx) => {
    if (slot.heroId === null) return;
    const bound = findStatBound(slot, 'speed');
    const minSpeed = bound?.min ?? null;
    const maxSpeed = bound?.max ?? null;
    const inverted = minSpeed !== null && maxSpeed !== null && minSpeed > maxSpeed;
    let sortSpeed = 115;
    if (minSpeed !== null && maxSpeed !== null) sortSpeed = (minSpeed + maxSpeed) / 2;
    else if (minSpeed !== null) sortSpeed = minSpeed;
    else if (maxSpeed !== null) sortSpeed = maxSpeed;
    rawItems.push({
      slotId: slot.id,
      isOnmyoji: false,
      label: slotDisplayName(slot, idx),
      entityId: slot.heroId,
      minSpeed,
      maxSpeed,
      sortSpeed,
      inverted,
    });
  });
  rawItems.sort((a, b) => b.sortSpeed - a.sortSpeed);
  return rawItems.map((item, idx) => {
    const prev = idx > 0 ? rawItems[idx - 1] : null;
    const next = idx + 1 < rawItems.length ? rawItems[idx + 1] : null;
    const overlapPrev =
      prev !== null &&
      prev.minSpeed !== null &&
      item.maxSpeed !== null &&
      !prev.inverted &&
      !item.inverted &&
      prev.minSpeed < item.maxSpeed;
    const overlapNext =
      next !== null &&
      item.minSpeed !== null &&
      next.maxSpeed !== null &&
      !item.inverted &&
      !next.inverted &&
      item.minSpeed < next.maxSpeed;
    return {
      slotId: item.slotId,
      isOnmyoji: item.isOnmyoji,
      label: item.label,
      entityId: item.entityId,
      minSpeed: item.minSpeed,
      maxSpeed: item.maxSpeed,
      sortSpeed: item.sortSpeed,
      hasConflict: item.inverted || overlapPrev || overlapNext,
    };
  });
}
