/** @file 验证单角色原地读取弹框的自动单读进度、多窗手动点选及无窗口/失败重试路径。 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SingleRoleReadDialog } from '../../src/features/account-read/components/SingleRoleReadDialog';
import { useAccountRead } from '../../src/features/account-read/hooks/useAccountRead';
import type { BatchProgress, BatchSummary } from '../../src/features/account-read/model/read-batch';
import type { AccountReader } from '../../src/features/account-read/services/account-reader';
import type { AccountSnapshot, GameClient } from '../../src/shared/types/account-types';

/** 测试夹具所用的两份最小角色快照。 */
const roleA: AccountSnapshot = {
  name: '测试角色甲',
  server_id: 10017,
  short_id: 1001,
  captured_at: '2026-10-01T00:00:00Z',
};
const roleB: AccountSnapshot = {
  name: '测试角色乙',
  server_id: 10017,
  short_id: 1002,
  captured_at: '2026-10-02T00:00:00Z',
};

/** 测试包装组件入参：用真实 useAccountRead 驱动弹框，检验快照自动更新。 */
interface DialogHarnessProps {
  /** 受控模拟读取来源。 */
  readonly reader: AccountReader;
  /** 初始选中的内部编号及快照（正数为运行 PID，负数为历史归档）。 */
  readonly initialPid: number;
  readonly initialSnapshot: AccountSnapshot;
  /** 关闭弹框时的回调替身。 */
  readonly onClose: () => void;
}

/** 结合真实账号状态渲染弹框，并在外部展示当前顶部快照名以便断言更新。 */
function DialogHarness({ reader, initialPid, initialSnapshot, onClose }: DialogHarnessProps) {
  const account = useAccountRead(reader);
  const snapshots =
    !account.snapshots[initialPid] && !account.data
      ? { ...account.snapshots, [initialPid]: initialSnapshot }
      : account.snapshots;
  const activePid = account.activePid ?? initialPid;
  const data = account.data ?? snapshots[activePid] ?? null;

  return (
    <div>
      <output data-testid="active-role-name">{data?.name ?? '无角色'}</output>
      <SingleRoleReadDialog
        account={{ ...account, snapshots, activePid, data }}
        onClose={onClose}
      />
    </div>
  );
}

describe('SingleRoleReadDialog', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  it('唯一 PID 自动原地单读，展示实时进度条并在完成后更新快照', async () => {
    let emitProgress: (update: BatchProgress<AccountSnapshot>) => void = () => {};
    let finishRead: (summary: BatchSummary) => void = () => {};
    const readPids: number[][] = [];
    const reader: AccountReader = {
      mode: 'preview',
      detect: vi.fn(async (): Promise<GameClient[]> => [
        { pid: 10, window_title: '测试角色甲-相伴长情' },
        { pid: 20, window_title: '测试角色乙-相伴长情' },
      ]),
      read: vi.fn(async (pids, onUpdate) => {
        readPids.push(pids);
        emitProgress = onUpdate;
        return new Promise<BatchSummary>((resolve) => {
          finishRead = resolve;
        });
      }),
    };
    const onClose = vi.fn();

    render(
      <DialogHarness reader={reader} initialPid={20} initialSnapshot={roleB} onClose={onClose} />,
    );
    const dialog = within(screen.getByRole('dialog', { name: '重新读取当前角色' }));
    await waitFor(() => expect(readPids).toEqual([[20]]));
    expect(dialog.getByText('测试角色乙')).toBeTruthy();
    expect(
      dialog.getByRole('progressbar', { name: '单角色读取进度' }).getAttribute('aria-valuenow'),
    ).toBe('45');
    expect(dialog.queryByRole('button', { name: '关闭' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    act(() => emitProgress({ total: 1, completed: 0, failed: 0, currentPid: 20 }));
    expect(
      dialog.getByRole('progressbar', { name: '单角色读取进度' }).getAttribute('aria-valuenow'),
    ).toBe('75');
    expect(dialog.getByText('75%')).toBeTruthy();

    act(() => {
      emitProgress({
        total: 1,
        completed: 1,
        failed: 0,
        currentPid: null,
        pid: 20,
        result: { ...roleB, name: '测试角色乙·已刷新' },
      });
      finishRead({ total: 1, completed: 1, failed: 0, firstSuccess: 20 });
    });
    await dialog.findByText('角色数据读取完成');
    expect(
      dialog.getByRole('progressbar', { name: '单角色读取进度' }).getAttribute('aria-valuenow'),
    ).toBe('100');
    expect(screen.getByTestId('active-role-name').textContent).toBe('测试角色乙·已刷新');
    fireEvent.click(dialog.getByRole('button', { name: '完成' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('多窗口且无法唯一自动匹配时不误读，手动点击单窗立即只读该 PID', async () => {
    const readSpy = vi.fn<AccountReader['read']>(async (pids, onUpdate) => {
      const pid = pids[0];
      onUpdate({
        total: 1,
        completed: 1,
        failed: 0,
        currentPid: null,
        pid,
        result: { ...roleA, name: '手动选中角色甲' },
      });
      return { total: 1, completed: 1, failed: 0, firstSuccess: pid };
    });
    const reader: AccountReader = {
      mode: 'preview',
      detect: vi.fn(async () => [{ pid: 10 }, { pid: 20 }]),
      read: readSpy,
    };

    render(
      <DialogHarness reader={reader} initialPid={-1} initialSnapshot={roleA} onClose={vi.fn()} />,
    );
    const dialog = within(screen.getByRole('dialog', { name: '重新读取当前角色' }));
    await dialog.findByText(/无法自动唯一确认目标角色/);
    expect(readSpy).not.toHaveBeenCalled();

    fireEvent.click(dialog.getByRole('button', { name: /阴阳师客户端 2/ }));
    await dialog.findByText('角色数据读取完成');
    expect(readSpy).toHaveBeenCalledOnce();
    expect(readSpy.mock.calls[0]?.[0]).toEqual([20]);
    expect(screen.getByTestId('active-role-name').textContent).toBe('手动选中角色甲');
  });

  it('无运行窗口时提示先启动游戏，重新检测后支持读取失败展示错误并一键重试', async () => {
    const detectSpy = vi
      .fn<() => Promise<GameClient[]>>()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ pid: 30 }]);
    const readSpy = vi
      .fn<AccountReader['read']>()
      .mockImplementationOnce(async (pids, onUpdate) => {
        onUpdate({
          total: 1,
          completed: 1,
          failed: 1,
          currentPid: null,
          pid: pids[0],
          error: '客户端已关闭',
        });
        return { total: 1, completed: 1, failed: 1, firstSuccess: null };
      })
      .mockImplementationOnce(async (pids, onUpdate) => {
        onUpdate({
          total: 1,
          completed: 1,
          failed: 0,
          currentPid: null,
          pid: pids[0],
          result: { ...roleA, name: '重试读取成功' },
        });
        return { total: 1, completed: 1, failed: 0, firstSuccess: pids[0] };
      });
    const reader: AccountReader = { mode: 'preview', detect: detectSpy, read: readSpy };

    render(
      <DialogHarness reader={reader} initialPid={-1} initialSnapshot={roleA} onClose={vi.fn()} />,
    );
    const dialog = within(screen.getByRole('dialog', { name: '重新读取当前角色' }));
    await dialog.findByText('未检测到运行中的游戏窗口，请先启动游戏后重试。');
    expect(readSpy).not.toHaveBeenCalled();

    fireEvent.click(dialog.getByRole('button', { name: '重新检测' }));
    expect((await dialog.findByRole('alert')).textContent).toContain('客户端已关闭');
    expect(readSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(dialog.getByRole('button', { name: '重试' }));
    await dialog.findByText('角色数据读取完成');
    expect(readSpy).toHaveBeenCalledTimes(2);
    expect(readSpy.mock.calls[1]?.[0]).toEqual([30]);
    expect(screen.getByTestId('active-role-name').textContent).toBe('重试读取成功');
  });
});
