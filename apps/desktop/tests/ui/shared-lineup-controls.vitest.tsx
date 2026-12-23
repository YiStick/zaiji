/** @file 验证公共复制组件的真实异步结果及详情关闭的可访问交互。 */
import { StrictMode, useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CopyButton, Dialog } from '@zaiji/ui';
import { waitForDialogClosed } from './ui-test-helpers';

/** 剪贴板替身只在当前用例内有效。 */
afterEach(() => vi.unstubAllGlobals());

it('复制失败不报告成功，允许重试，缺少原文时禁用', async () => {
  /** writeText 首次模拟权限拒绝，第二次模拟真实成功。 */
  const writeText = vi
    .fn()
    .mockRejectedValueOnce(new Error('denied'))
    .mockResolvedValueOnce(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  /** view 在同一实例上切换文本，反馈应恢复到初始状态。 */
  const view = render(<CopyButton value="原文" label="复制阵容码" />);
  fireEvent.click(screen.getByRole('button'));
  await waitFor(() => expect(screen.getByText('复制失败，请手动复制')).toBeTruthy());
  expect(screen.queryByText('已复制')).toBeNull();
  fireEvent.click(screen.getByRole('button'));
  await waitFor(() => expect(screen.getByText('已复制')).toBeTruthy());
  expect(writeText).toHaveBeenCalledTimes(2);
  view.rerender(<CopyButton value={null} label="复制阵容码" />);
  expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText('已复制')).toBeNull();
});

it('旧文本的延迟成功不会污染新文本，卸载后的结果被忽略', async () => {
  /** finish 保存旧任务完成回调，不依赖计时器。 */
  let finish: (() => void) | undefined;
  const writeText = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const view = render(<CopyButton value="旧码" label="复制阵容码" />);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByText('正在复制…')).toBeTruthy();
  view.rerender(<CopyButton value="新码" label="复制阵容码" />);
  await act(async () => finish?.());
  expect(screen.queryByText('已复制')).toBeNull();
  fireEvent.click(screen.getByRole('button'));
  view.unmount();
  await act(async () => finish?.());
  expect(writeText).toHaveBeenNthCalledWith(2, '新码');
});

/** 演示调用方按关闭事件卸载弹框。@returns 触发按钮及条件弹框。 */
function DialogHarness() {
  /** open 控制挂载，原生关闭与遮罩使用同一回调。 */
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        配置详情
      </button>
      <Dialog open={open} title="测试详情" onClose={() => setOpen(false)}>
        <p>配置内容</p>
      </Dialog>
    </>
  );
}

it('严格模式下正常打开，Escape 关闭和遮罩关闭后恢复触发焦点', async () => {
  render(
    <StrictMode>
      <DialogHarness />
    </StrictMode>,
  );
  /** trigger 是必须恢复的键盘起点。 */
  const trigger = screen.getByRole('button', { name: '配置详情' });
  trigger.focus();
  fireEvent.click(trigger);
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.click(screen.getByText('配置内容'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitForDialogClosed();
  expect(document.activeElement).toBe(trigger);
  fireEvent.click(trigger);
  fireEvent.click(document.querySelector('.z-backdrop') as HTMLElement);
  await waitForDialogClosed();
});
