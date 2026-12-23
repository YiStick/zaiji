/** @file 模拟多角色共用官方图鉴、缓存和离线回退，无需实际账号或网络。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AccountProfiles } from '../../src/features/account-read/components/AccountProfiles';
import { bundledProfileCollectionIds } from '../../src/features/account-read/model/profile-collection-roster';
import collaborations from '../../src/shared/catalog/data/collaborations.json';

/** bridge 只模拟用于公开名单同步的原生命令。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), isTauri: () => true }));
vi.mock('@tauri-apps/api/core', () => bridge);

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it('同一次请求更新所有卡片，后续离线保留已验证的分母', async () => {
  /** futureId 是模拟上线的普通式神，linkedId 是本地资料明确记载的联动式神。 */
  const futureId = 9999;
  const linkedId = Number(Object.keys(collaborations)[0]);
  /** bundledTotal 代表内置资料，liveTotal 表示同步后新增一种。 */
  const bundledTotal = bundledProfileCollectionIds.size;
  const liveTotal = bundledTotal + 1;
  bridge.invoke.mockResolvedValueOnce([
    ...[...bundledProfileCollectionIds].map(Number),
    linkedId,
    futureId,
  ]);
  /** view 挂载生产角色档案页，快照使用三份虚构收录状态。 */
  const view = render(
    <AccountProfiles
      snapshots={{
        11: { name: '已收录式神的角色', collected_hero_ids: [612, futureId] },
        12: { name: '尚未收录式神的角色', collected_hero_ids: [612] },
        13: { name: '旧档案角色' },
      }}
      activePid={11}
      busy={false}
      openAccount={vi.fn()}
      archive={{
        records: [],
        loaded: true,
        error: '',
        pending: 0,
        limit: null,
        settingsReady: true,
        changeLimit: vi.fn(),
        save: vi.fn(),
        remove: vi.fn(),
      }}
      deleteAccount={vi.fn()}
      viewHistory={vi.fn()}
    />,
  );
  expect(screen.getAllByText(`1/${bundledTotal}`)).toHaveLength(2);
  fireEvent(window, new Event('focus'));
  expect(await screen.findByText(`2/${liveTotal}`)).toBeTruthy();
  expect(screen.getByText(`1/${liveTotal}`)).toBeTruthy();
  expect(screen.getByText('图鉴未读取')).toBeTruthy();
  expect(bridge.invoke.mock.calls).toEqual([['fetch_profile_collection_roster']]);

  /** expiredTime 模拟超过 24 小时，下一次聚焦会尝试重新请求。 */
  const expiredTime = Date.now() + 25 * 60 * 60 * 1000;
  vi.spyOn(Date, 'now').mockReturnValue(expiredTime);
  bridge.invoke.mockRejectedValueOnce(new Error('模拟断网'));
  await act(async () => fireEvent(window, new Event('focus')));
  expect(bridge.invoke).toHaveBeenCalledTimes(2);
  expect(screen.getByText(`2/${liveTotal}`)).toBeTruthy();

  view.unmount();
  vi.resetModules();
  /** 重新装载同步模块，模拟新会话从持久缓存恢复分母。 */
  const { currentProfileCollectionIds } =
    await import('../../src/features/account-read/services/profile-collection-roster');
  expect(currentProfileCollectionIds().size).toBe(liveTotal);
  expect(currentProfileCollectionIds().has(String(futureId))).toBe(true);
});
