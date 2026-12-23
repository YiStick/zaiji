/** @file 验证多开结果计时、原生进度弹框及取消后的收尾边界。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  LaunchProgress,
  type LaunchProgressValue,
} from '../../src/features/multi-launch/components/LaunchProgress';
import { OperationNotice, type OperationNoticeItem } from '@zaiji/ui';

afterEach(() => vi.useRealTimers());

it('更新完成的重开提示在用户关闭之前保留', async () => {
  vi.useFakeTimers();
  /** dismiss 模拟用户已读确认。 */
  const dismiss = vi.fn();
  render(
    <OperationNotice
      items={[{ id: 'update-notice', message: '请重新启动多开。', persistent: true }]}
      onDismiss={dismiss}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '关闭通知' }));
  expect(dismiss).toHaveBeenCalledOnce();
  expect(dismiss).toHaveBeenCalledWith('update-notice');
});

it('结果展示满五秒后清除，轮询重渲染不重新计时', async () => {
  vi.useFakeTimers();
  /** dismiss 模拟真实 Hook 的稳定清除回调，items 保持同引用避免重渲染重置计时。 */
  const dismiss = vi.fn();
  const items: OperationNoticeItem[] = [
    { id: 'ready-notice', message: '已就绪 4 个窗口', durationMs: 5000 },
  ];
  const { rerender } = render(<OperationNotice items={items} onDismiss={dismiss} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  rerender(<OperationNotice items={items} onDismiss={dismiss} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1999);
  });
  expect(dismiss).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(dismiss).toHaveBeenCalledWith('ready-notice');
});

it('新结果替换旧计时，手动关闭和卸载会释放待触发的任务', async () => {
  vi.useFakeTimers();
  /** dismiss 同时接收自动与手动关闭，不允许旧消息关闭新结果。 */
  const dismiss = vi.fn();
  const { rerender, unmount } = render(
    <OperationNotice
      items={[{ id: 'old-notice', message: '旧结果', durationMs: 5000 }]}
      onDismiss={dismiss}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(4000);
  });
  rerender(
    <OperationNotice
      items={[{ id: 'new-notice', message: '新结果', durationMs: 5000 }]}
      onDismiss={dismiss}
    />,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '关闭通知' }));
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(dismiss).toHaveBeenCalledWith('new-notice');
  unmount();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it('窗口就绪后仍为最终排列保留进度，完成或卸载时释放原生弹框', () => {
  /** 四个窗口已通过尺寸校验，但统一排列尚未完成。 */
  const value: LaunchProgressValue = {
    total: 4,
    created: 4,
    ready: 4,
    current: 4,
    title: '',
    stage: '最终排列',
    layoutDone: false,
  };
  const { rerender, unmount } = render(<LaunchProgress value={value} />);
  const dialog = screen.getByRole('dialog', { name: '正在启动并排列窗口' });
  const progress = screen.getByRole('progressbar');
  expect(dialog).toBeTruthy();
  expect(progress.getAttribute('aria-valuenow')).toBe('8');
  expect(progress.getAttribute('aria-valuemax')).toBe('9');
  expect(screen.getByText('88%')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '取消后续启动' })).toBeNull();
  expect(screen.queryByRole('button', { name: '关闭弹窗' })).toBeNull();
  /** Escape 不得关闭不可中断的模态进度。 */
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByRole('dialog', { name: '正在启动并排列窗口' })).toBeTruthy();
  rerender(<LaunchProgress value={{ ...value, layoutDone: true }} />);
  expect(screen.getByText('100%')).toBeTruthy();
  unmount();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('取消只发送一次并保留进度，等待已创建窗口收尾', () => {
  /** 取消回调对应原有队列的取消标记，不结束正在运行的游戏。 */
  const cancel = vi.fn();
  render(
    <LaunchProgress
      value={{
        total: 4,
        created: 0,
        ready: 0,
        current: 1,
        title: '阴阳师 01',
        stage: '创建游戏进程',
        layoutDone: false,
      }}
      onCancel={cancel}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '取消后续启动' }));
  const button = screen.getByRole('button', { name: '正在收尾…' }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByText('正在取消并完成收尾…')).toBeTruthy();
});

it('创建中途失败时立即在进度框展示原计划数与中止原因，不隐藏失败也不误留取消按钮', () => {
  render(
    <LaunchProgress
      value={{
        total: 1,
        requested: 6,
        created: 1,
        ready: 0,
        current: 1,
        title: '',
        stage: '部分创建失败，正在收尾已创建窗口',
        layoutDone: false,
        creationFailure: '易思泽-追月逐兔：实例公共资源需要同步，请先关闭游戏窗口后重试。',
      }}
      onCancel={vi.fn()}
    />,
  );
  expect(screen.getByText('已创建 1 / 6')).toBeTruthy();
  expect(screen.getByText('已就绪 0 / 1 个窗口')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('后续启动已中止：易思泽-追月逐兔');
  expect(screen.queryByRole('button', { name: '取消后续启动' })).toBeNull();
});
