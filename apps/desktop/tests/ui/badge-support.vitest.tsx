/** @file 验证应援徽章使用账号记录的挂件及缺失状态。 */
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { BadgeCard } from '../../src/features/account-read/components/BadgeCard';

it('使用游戏记录的应援编号选择挂件，缺失编号时提示重新读取', () => {
  /** 同一徽章随账号应援编号变化，不使用固定式神。 */
  const { rerender } = render(
    <BadgeCard badge={{ id: 950026, name: '应援·中级', held: true, supportId: '279' }} />,
  );
  expect(screen.getByAltText('应援式神：花鸟卷').getAttribute('src')).toBe(
    '/assets/badge-support/279.png',
  );
  rerender(<BadgeCard badge={{ id: 950026, name: '应援·中级', held: true, supportId: '316' }} />);
  expect(screen.getByAltText('应援式神：白藏主').getAttribute('src')).toBe(
    '/assets/badge-support/316.png',
  );
  rerender(<BadgeCard badge={{ id: 950026, name: '应援·中级', held: true }} />);
  expect(screen.getByText('应援式神未读取，请重新读取账号')).toBeTruthy();
  expect(screen.queryByAltText(/应援式神：/)).toBeNull();
});
