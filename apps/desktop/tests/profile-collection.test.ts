/** @file 验证非联动全图鉴的范围、历史收录、重复编号与旧快照边界。 */
import { expect, it } from 'vitest';
import { profileCollection } from '../src/features/account-read/model/profile-collection';
import {
  bundledProfileCollectionIds,
  catalogCollectionIds,
  parseProfileCollectionIds,
} from '../src/features/account-read/model/profile-collection-roster';

/** catalog 包含全部稀有度、联动和素材，分母必须按业务范围筛选。 */
const catalog = {
  1: { rarity: 'UR' },
  2: { rarity: 'SP' },
  3: { rarity: 'SSR' },
  4: { rarity: 'SR' },
  5: { rarity: 'R' },
  6: { rarity: 'N' },
  7: { rarity: '呱' },
  8: { rarity: 'SSR' },
  9: { rarity: '素材' },
};
/** collaborationIds 只将八号条目标为联动，不能排除普通稀有度式神。 */
const collaborationIds = { 8: '模拟联动' };
/** required 是模拟名单里的非联动图鉴范围。 */
const required = catalogCollectionIds(catalog, collaborationIds);

it('全部稀有度按种类计算全图鉴，联动和素材不进入分母', () => {
  /** snapshot 没有当前持有实例，但历史已收录所有普通式神。 */
  const snapshot = { heroes: [], collected_hero_ids: [1, 2, 3, 4, 5, 6, 7] };
  expect(profileCollection(snapshot, required)).toEqual({
    total: 7,
    collected: 7,
    complete: true,
    label: '全图鉴',
  });
});

it('未满时显示实际种类数与应有种类数，重复和未知编号不增加进度', () => {
  expect(profileCollection({ collected_hero_ids: [1, '1', 3, 8, 9, 999] }, required)).toMatchObject(
    {
      total: 7,
      collected: 2,
      complete: false,
      label: '2/7',
    },
  );
});

it('旧快照和读取失败不按当前库存伪造历史全图鉴', () => {
  /** heroes 即使持有所有种类，也不应填补历史字段缺失。 */
  const heroes = Array.from({ length: 7 }, (_, index) => ({ heroId: index + 1 }));
  expect(profileCollection({ heroes }, required).label).toBe('图鉴未读取');
  expect(profileCollection({ collected_hero_ids: null }, required).collected).toBeNull();
  expect(
    profileCollection({ collected_hero_ids: [1], errors: { collected_hero_ids: '失败' } }, required)
      .collected,
  ).toBeNull();
  expect(profileCollection({ collected_hero_ids: [] }, required).label).toBe('0/7');
});

it('离线图鉴收录笼梦祸津神，保留所有已核实的种类', () => {
  expect(profileCollection({ collected_hero_ids: [612] })).toMatchObject({ collected: 1 });
  expect(bundledProfileCollectionIds.size).toBeGreaterThanOrEqual(251);
});

it('同步名单拒绝缺项、重复和非法类型编号', () => {
  /** bundled 为已核实的完整离线编号，用于模拟官方返回。 */
  const bundled = [...bundledProfileCollectionIds];
  expect(parseProfileCollectionIds(bundled.filter((id) => id !== '612'))).toBeNull();
  expect(parseProfileCollectionIds([...bundled, 612])).toBeNull();
  expect(parseProfileCollectionIds([...bundled, false])).toBeNull();
});
