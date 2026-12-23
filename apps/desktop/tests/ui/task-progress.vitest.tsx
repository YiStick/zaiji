/** @file 验证统一模态的真实进度、不定进度、取消及完成后的确认边界。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TaskProgressDialog } from '@zaiji/ui';

it('运行中的任务支持防重复取消，未提供取消回调时不可 Escape 关闭', () => {
  const stop = vi.fn();
  const { rerender } = render(
    <TaskProgressDialog
      open
      title="测试任务"
      stageText="正在执行"
      progressLabel="任务进度"
      value={1}
      max={4}
      note="请等待"
    />,
  );
  expect(screen.getByRole('dialog', { name: '测试任务' })).toBeTruthy();
  expect(screen.getByText('25%')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByRole('dialog', { name: '测试任务' })).toBeTruthy();

  rerender(
    <TaskProgressDialog
      open
      title="测试任务"
      stageText="正在执行"
      progressLabel="任务进度"
      value={1}
      max={4}
      note="请等待"
      onCancel={stop}
    />,
  );
  const button = screen.getByRole('button', { name: '取消任务' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(stop).toHaveBeenCalledOnce();
  expect((button as HTMLButtonElement).disabled).toBe(true);
});

it('未知搜索总量使用不定进度，完成后才允许确认或 Escape', () => {
  const dismiss = vi.fn();
  const { rerender, unmount } = render(
    <TaskProgressDialog
      open
      title="正在搜索"
      stageText="搜索中"
      progressLabel="搜索进度"
      note="总量未知"
    />,
  );
  expect(screen.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false);
  expect(screen.queryByText('100%')).toBeNull();
  rerender(
    <TaskProgressDialog
      open
      title="读取完成"
      stageText="已处理全部客户端"
      progressLabel="读取进度"
      note="请核对结果"
      value={2}
      max={2}
      running={false}
      onDismiss={dismiss}
      error="1 个客户端读取失败"
    />,
  );
  expect(screen.getByRole('alert').textContent).toContain('读取失败');
  fireEvent.click(screen.getByRole('button', { name: '完成' }));
  expect(dismiss).toHaveBeenCalledOnce();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(dismiss).toHaveBeenCalledTimes(2);
  unmount();
  expect(screen.queryByRole('dialog')).toBeNull();
});
