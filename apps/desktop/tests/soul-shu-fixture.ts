/** @file 构造姝酱满级判定的匿名单属性与组合库存，不包含玩家记录。 */
import type { AccountSnapshot } from '../src/shared/types/account-types';
import { discardSnapshot } from './soul-discard-fixture';
import catalog from '../src/shared/catalog/data/soul-catalog.json';

/** 生成同款六件库存，每项实际数值严格递增，避免并列极值遮住待验证的用途条件。
 * @param keys 四个属性名。@param counts 总计九次的生成／强化次数。@param setName 套装。@returns 六件满级库存。
 */
export function shuSnapshot(
  keys: readonly string[],
  counts: readonly number[],
  setName = '破势',
): AccountSnapshot {
  const snapshot = discardSnapshot();
  const suitId = Number(Object.entries(catalog).find(([, name]) => name === setName)![0]);
  const rolls = [
    ...keys.map((key) => [key, 1]),
    ...keys.flatMap((key, index) => Array.from({ length: counts[index] - 1 }, () => [key, 1])),
  ];
  snapshot.souls = snapshot.souls!.map((soul, index) => ({
    ...soul,
    suitId,
    randomAttrs: Object.fromEntries(
      keys.map((key) => [
        key,
        key === 'speedAdditionVal'
          ? 10 + index / 10
          : key === 'attackAdditionVal' ||
              key === 'defenseAdditionVal' ||
              key === 'maxHpAdditionVal'
            ? 100 + index
            : 0.08 + index / 1000,
      ]),
    ),
    randomAttrRolls: rolls,
  }));
  return snapshot;
}
