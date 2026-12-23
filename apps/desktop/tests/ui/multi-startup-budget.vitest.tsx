/** @file 验证启动预算暂停轮询时，正在执行的档案操作仍可正常收尾。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useMultiAccounts } from '../../src/features/multi-launch/hooks/useMultiAccounts';

/** bridge控制异步写入完成，launching模拟独立原生预算事件。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn(), launching: false }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('../../src/shared/hooks/useLaunchWorkload', () => ({
  useLaunchWorkload: () => bridge.launching,
}));
afterEach(() => {
  bridge.invoke.mockReset();
  bridge.launching = false;
});

it('暂停发生在保存途中时，完成后撤下忙碌且恢复时立即查询', async () => {
  let finish: (() => void) | undefined;
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'save_multi_account')
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    return command === 'list_multi_accounts' ? [] : true;
  });
  const { result, rerender } = renderHook(() => useMultiAccounts());
  await waitFor(() => expect(result.current.loaded).toBe(true));
  let saving: Promise<boolean> | undefined;
  act(() => {
    saving = result.current.save('测试档案');
  });
  expect(result.current.busy).toBe(true);
  bridge.launching = true;
  rerender();
  await act(async () => {
    finish?.();
    await saving;
  });
  expect(result.current.busy).toBe(false);
  expect(result.current.message).toContain('已保存');
  const before = bridge.invoke.mock.calls.length;
  bridge.launching = false;
  rerender();
  await waitFor(() => expect(bridge.invoke.mock.calls.length).toBeGreaterThan(before));
});
