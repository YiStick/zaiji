/** @file 验证分类、角色、历史和重读共用重置规则，每页数量保持用户选择。 */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useAccountRead } from '../../src/features/account-read/hooks/useAccountRead';

/** batch 隔离真实读取，只检查共享筛选状态的业务边界。 */
const batch = vi.hoisted(() => ({
  selectLatest: vi.fn(),
  viewHistory: vi.fn(),
  read: vi.fn(async () => {}),
}));
vi.mock('../../src/features/account-read/hooks/useBatchAccounts', () => ({
  useBatchAccounts: () => batch,
}));

it.each(['tab', 'account', 'history', 'read'])(
  '%s 变化清除旧筛选并保留每页数量',
  async (action) => {
    /** view 持有应用层真实筛选状态。 */
    const view = renderHook(() => useAccountRead());
    act(() => {
      view.result.current.setQuery('旧条件');
      view.result.current.setPage(4);
      view.result.current.setPosition('2号位');
      view.result.current.setSoulLevel('15');
      view.result.current.setSoulSuit('1');
      view.result.current.setSoulAttribute('boss');
      view.result.current.setResourceFilter('held');
      view.result.current.setFragmentCategory('SSR');
      view.result.current.setHunlingFilters({ quality: 'shiny', role: '1', kind: '2' });
      view.result.current.setCardPageSize(9);
    });
    await act(async () => {
      if (action === 'tab') view.result.current.selectTab('souls');
      if (action === 'account') view.result.current.selectAccount(1);
      if (action === 'history') view.result.current.selectHistory(1, {});
      if (action === 'read') await view.result.current.read([1]);
    });
    expect(view.result.current).toMatchObject({
      query: '',
      page: 0,
      position: 'all',
      soulLevel: 'all',
      soulSuit: 'all',
      soulAttribute: 'all',
      resourceFilter: 'all',
      fragmentCategory: '全部',
      hunlingFilters: { quality: 'all', role: 'all', kind: 'all' },
      cardPageSize: 9,
    });
    if (action === 'tab') expect(view.result.current.tab).toBe('souls');
  },
);
