/** @file 验证多开页未打开时，同一角色改名会刷新实际窗口标题。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useBackgroundWindowTitles } from '../../src/features/multi-launch/hooks/useBackgroundWindowTitles';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import {
  loadWindowConfig,
  storageKey,
} from '../../src/features/multi-launch/services/window-config';

/** 记录原生标题命令，不访问真实游戏窗口。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

/** 已核对的角色夹具及对应的运行档案，原区服决定标题后缀。 */
const role = { name: '原昵称', server_id: 10017, short_id: 4321, old_server_id: 10022 };
const account: MultiAccount = {
  id: '11111111-1111-4111-8111-111111111111',
  label: '原昵称-追月逐兔',
  role,
  running: true,
  window_id: '33333333-3333-4333-8333-333333333333',
};
/** 独立运行的另一档案及其窗口，有用户填写的标题。 */
const customAccount: MultiAccount = {
  ...account,
  id: '22222222-2222-4222-8222-222222222222',
  window_id: '44444444-4444-4444-8444-444444444444',
};

beforeEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset().mockResolvedValue(true);
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      root: 'D:\\游戏',
      profiles: [
        { id: account.window_id, accountId: account.id, title: '阴阳师 01' },
        { id: customAccount.window_id, accountId: customAccount.id, title: '日常窗口' },
      ],
    }),
  );
});

it('旧标题正在提交时多开页接管，排队的后台标题不再发送', async () => {
  /** finish、pending 控制已经发出的首条命令何时返回。 */
  let finish: (result: boolean) => void = () => undefined;
  const pending = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  bridge.invoke.mockReturnValueOnce(pending);
  /** view 以页面是否接管为输入，模拟异步导入后仍可能有命令在运行。 */
  const view = renderHook(({ accounts, enabled }) => useBackgroundWindowTitles(accounts, enabled), {
    initialProps: { accounts: [account], enabled: true },
  });
  await waitFor(() => expect(bridge.invoke).toHaveBeenCalledTimes(1));
  /** revised 是已经入队但尚未提交的新昵称。 */
  const revised = { ...account, role: { ...role, name: '等待同步的昵称' } };
  view.rerender({ accounts: [revised], enabled: true });
  view.rerender({ accounts: [revised], enabled: false });
  await act(async () => {
    finish(true);
    await pending;
  });
  expect(bridge.invoke).toHaveBeenCalledExactlyOnceWith('set_instance_title', {
    id: account.window_id,
    title: '原昵称-追月逐兔',
  });
});

it('档案昵称变更时更新原生自动标题，并保留两个窗口的标题设置', async () => {
  /** view 模拟全局账号档案收到普通读取更新，无需挂载多开界面。 */
  const view = renderHook(({ accounts }) => useBackgroundWindowTitles(accounts, true), {
    initialProps: { accounts: [account, customAccount] },
  });
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledExactlyOnceWith('set_instance_title', {
      id: account.window_id,
      title: '原昵称-追月逐兔',
    }),
  );
  bridge.invoke.mockClear();

  /** renamed 仅包含同一角色的新昵称，稳定编号和原区服不变。 */
  const renamed = { ...account, role: { ...role, name: '新昵称' } };
  view.rerender({ accounts: [renamed, customAccount] });
  await waitFor(() =>
    expect(bridge.invoke).toHaveBeenCalledExactlyOnceWith('set_instance_title', {
      id: account.window_id,
      title: '新昵称-追月逐兔',
    }),
  );
  expect(loadWindowConfig().profiles.map((profile) => profile.title)).toEqual([
    '阴阳师 01',
    '日常窗口',
  ]);
});
