/** @file 验证客户端检测、读取、结果在同一弹框中衔接，并隔离失败后的旧客户端。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AccountConnectionDialog } from '../../src/features/account-read/components/AccountConnectionDialog';

/** 两个匿名客户端的受控状态和读取替身，不访问游戏进程。 */
const reading = {
  readMode: 'desktop' as const,
  busy: true,
  task: 'read' as const,
  progress: { completed: 1, total: 2, failed: 0, currentPid: 20 },
  clients: [{ pid: 10 }, { pid: 20 }],
  status: { 10: { state: 'partial' as const } },
  snapshots: {},
  activePid: null,
  selected: [10, 20],
  scan: vi.fn(async () => {}),
  read: vi.fn(async () => {}),
  toggleClient: vi.fn(),
  selectAll: vi.fn(),
  selectAccount: vi.fn(),
  error: '',
};

it('读取期间显示真实处理数，完成后解锁原来的弹框和失败项', () => {
  /** close 记录调用方收到的关闭动作。 */
  const close = vi.fn();
  const { rerender } = render(<AccountConnectionDialog account={reading} onClose={close} />);
  /** dialog 在任务结束时继续复用；运行中锁定关闭并拦截 Escape。 */
  const dialog = screen.getByRole('dialog', { name: '检测游戏客户端' });
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(within(dialog).queryByRole('button', { name: '关闭' })).toBeNull();
  expect(
    within(dialog).getByRole('progressbar', { name: '批量读取进度' }).getAttribute('aria-valuenow'),
  ).toBe('1');
  expect(within(dialog).getByText('正在读取客户端 2…')).toBeTruthy();
  rerender(
    <AccountConnectionDialog
      account={{
        ...reading,
        busy: false,
        task: null,
        status: { ...reading.status, 20: { state: 'failed', error: '客户端已关闭' } },
        progress: { completed: 2, total: 2, failed: 1, currentPid: null },
      }}
      onClose={close}
    />,
  );
  expect(screen.getAllByRole('dialog')).toEqual([dialog]);
  expect(within(dialog).getByText('读取完成 · 1 个已更新 · 1 个失败')).toBeTruthy();
  expect(within(dialog).getByText(/1 个账号有分类读取失败/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: '重试读取' }));
  expect(reading.read).toHaveBeenLastCalledWith([20]);
  fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
  expect(close).toHaveBeenCalledOnce();
});

it('检测量未知时用不定进度，检测失败后只能对新结果发起读取', () => {
  /** close 用于保持组件结构，检测错误时不自动关闭。 */
  const close = vi.fn();
  const { rerender } = render(
    <AccountConnectionDialog
      account={{ ...reading, task: 'scan', progress: null }}
      onClose={close}
    />,
  );
  /** dialog 一直留在同一层，扫描中不展示上次结果。 */
  const dialog = within(screen.getByRole('dialog', { name: '检测游戏客户端' }));
  expect(dialog.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false);
  expect(dialog.queryByRole('checkbox')).toBeNull();
  /** failed 保留模拟的旧客户端列表，验证失败态隐藏过期可读项。 */
  const failed = { ...reading, busy: false, task: null, progress: null, error: '检测失败' };
  rerender(<AccountConnectionDialog account={failed} onClose={close} />);
  expect(dialog.getByRole('alert').textContent).toBe('检测失败');
  expect(dialog.queryByRole('button', { name: '读取选中账号' })).toBeNull();
  fireEvent.click(dialog.getByRole('button', { name: '重新检测' }));
  expect(reading.scan).toHaveBeenCalledOnce();
  rerender(
    <AccountConnectionDialog
      account={{ ...reading, busy: false, task: null, error: '读取中断' }}
      onClose={close}
    />,
  );
  expect(dialog.getByText('读取提前结束 · 1 个已更新 · 0 个失败')).toBeTruthy();
  expect(dialog.getByRole('alert').textContent).toBe('读取中断');
});

it('检测结果显示托管标题和未命名序号，读取角色仍按对应进程展示', () => {
  /** detected 模拟未绑定游戏和带自定义标题的托管窗口。 */
  const detected = {
    ...reading,
    busy: false,
    task: null,
    progress: null,
    clients: [{ pid: 10 }, { pid: 20, window_title: '测试窗口-相伴长情' }],
    snapshots: { 20: { name: '测试角色' } },
  };
  render(<AccountConnectionDialog account={detected} onClose={vi.fn()} />);
  expect(screen.getByRole('checkbox', { name: '选择 阴阳师客户端 1' })).toBeTruthy();
  /** row 保留标题与读取结果，按钮对应其进程编号。 */
  const row = within(screen.getAllByRole('listitem')[1]);
  expect(row.getByRole('checkbox', { name: '选择 测试窗口-相伴长情' })).toBeTruthy();
  expect(row.getByText('读取角色 测试角色')).toBeTruthy();
  fireEvent.click(row.getByRole('button', { name: '读取账号' }));
  expect(reading.read).toHaveBeenLastCalledWith([20]);
});
