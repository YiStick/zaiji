/** @file 验证原生档案校验失败时保留最后一次完整成功的数据。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useMultiAccounts } from '../../src/features/multi-launch/hooks/useMultiAccounts';

/** native 只提供受控的原生列表，不执行游戏操作或写入档案。 */
const native = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));

it('新查询损坏时不覆盖已有角色和窗口状态', async () => {
  /** accounts 为先前已成功核对的档案；view 是实际列表控制器。 */
  const accounts = [{ id: 'a', label: '已有角色', role: null, running: false, window_id: null }];
  native.invoke.mockResolvedValueOnce(accounts).mockResolvedValueOnce([null]);
  const view = renderHook(() => useMultiAccounts());
  await waitFor(() => expect(view.result.current.loaded).toBe(true));
  await act(async () => {
    await expect(view.result.current.refresh()).rejects.toThrow('账号档案');
  });
  expect(view.result.current.accounts).toEqual(accounts);
  expect(view.result.current.loaded).toBe(true);
});
