/** @file 验证限时属性可复用，且限时符咒归入召唤分类。 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResourceInventory } from '../../src/features/account-read/components/ResourceInventory';
import { nameResources } from '../../src/features/account-read/model/name-resources';
import {
  isTimeLimited,
  timedDeadline,
} from '../../src/features/account-read/model/timed-resources';

describe('限时资源', () => {
  it('限时符咒按期次展示在召唤分类，其他限时道具不重复', () => {
    render(
      <ResourceInventory
        items={[
          {
            id: 490111,
            name: '神秘的符咒·限时',
            amount: 3,
            variant: 'UR大天狗版本',
            description: '使用有效期截至2026年11月10日23:59',
          },
          {
            id: 490107,
            name: '神秘的符咒·限时',
            amount: 0,
            description: '使用有效期截至2026年10月18日23:59',
          },
          { id: 999, name: '限时道具', amount: 2 },
          { id: 900001, name: '金币·限时', amount: 55 },
        ]}
      />,
    );
    /** summon 为召唤分类，other 为其他限时资源。 */
    const summon = screen.getByText('召唤与未收录').closest('section') as HTMLElement;
    const other = screen.getByRole('region', { name: '限时资源' });
    expect(within(summon).getByText('神秘的符咒·限时')).toBeTruthy();
    expect(within(summon).getByText('3')).toBeTruthy();
    expect(within(summon).getByText('有效期至 2026年11月10日23:59')).toBeTruthy();
    expect(within(summon).queryByText(/2026年10月18日/)).toBeNull();
    expect(within(other).queryByText('神秘的符咒·限时')).toBeNull();
    expect(within(other).queryByText('金币·限时')).toBeNull();
    expect(within(other).getByText('限时道具')).toBeTruthy();
  });

  it('标记限时属性并兼容旧快照，未知截止时间不推测', () => {
    /** item 是带游戏名称的原始快照条目。 */
    const item = nameResources([{ id: 490111, name: '神秘的符咒·限时', amount: 3 }])?.[0];
    expect(item?.isLimited).toBe(true);
    expect(isTimeLimited({ id: 1, name: '自定义名称', amount: 1, isLimited: true })).toBe(true);
    expect(timedDeadline(null)).toBeNull();
    expect(timedDeadline('有效期另行通知')).toBeNull();
  });
});
