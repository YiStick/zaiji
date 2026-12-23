/** @file 核对套装目录完整分组、新套装面板属性与首领固有属性缺失处理。 */
import { expect, it } from 'vitest';
import soulCatalog from '../src/shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../src/shared/catalog/soul-directions';
import { setBonus } from '../src/features/soul-calculator/model/set-bonus';
import { singleBonus } from '../src/features/soul-calculator/model/single-bonus';
import type { SoulRecord } from '../src/shared/types/account-types';

it('78 种御魂各归属一个类别，首领与助势不会误得普通两件套属性', () => {
  /** names 是实际目录，grouped 是计算和筛选共同使用的分类。 */
  const names = Object.values(soulCatalog);
  const grouped = Object.values(suitDirections).flat();
  expect([...grouped].sort()).toEqual([...names].sort());
  expect(new Set(grouped).size).toBe(78);
  expect(suitDirections['首领御魂']).toHaveLength(13);
  expect(suitDirections['助势御魂']).toHaveLength(8);
  for (const [id, name] of Object.entries(soulCatalog)) {
    if (suitDirections['首领御魂'].includes(name) || suitDirections['助势御魂'].includes(name))
      expect(setBonus(id)).toBeNull();
    else expect(setBonus(id)).not.toBeNull();
  }
});

it('无刀取提供暴伤，新普通御魂按已核对的真实属性计算', () => {
  expect(setBonus('300092')).toEqual({ key: 'critDamage', value: 0.2 });
  expect(setBonus('300056')).toEqual({ key: 'attackRate', value: 0.15 });
  expect(setBonus('300057')).toEqual({ key: 'effectHit', value: 0.15 });
  expect(setBonus('300058')).toEqual({ key: 'hpRate', value: 0.15 });
  expect(setBonus('300059')).toEqual({ key: 'effectResist', value: 0.15 });
  expect(setBonus('300060')).toEqual({ key: 'defenseRate', value: 0.3 });
  expect(setBonus('300093')).toEqual({ key: 'defenseRate', value: 0.3 });
});

it('全部首领缺少固有属性时保留未知，不按普通御魂当成没有加成', () => {
  for (const [suitId, name] of Object.entries(soulCatalog)) {
    if (!suitDirections['首领御魂'].includes(name)) continue;
    expect(singleBonus({ suitId } as SoulRecord)).toBeNull();
    expect(singleBonus({ suitId, singleAttr: 4 } as SoulRecord)).toEqual({
      key: 'crit',
      value: 0.08,
    });
  }
});
