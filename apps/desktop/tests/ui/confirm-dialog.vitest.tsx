/** @file 验证删除确认框的取消、成功和失败反馈。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@zaiji/ui';

describe('危险操作确认', () => {
  it('取消操作不会执行删除', () => {
    /** cancel 和 confirm 分别记录取消及删除调用。 */
    const cancel = vi.fn(),
      confirm = vi.fn(async () => true);
    render(
      <ConfirmDialog
        open
        title="删除档案？"
        description="删除本地数据"
        confirmLabel="确认删除"
        onClose={cancel}
        onConfirm={confirm}
      />,
    );
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(cancel).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('删除失败时保留弹框并显示错误，成功后关闭', async () => {
    /** confirm 首次失败，第二次成功。 */
    const cancel = vi.fn(),
      confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(
      <ConfirmDialog
        open
        title="删除档案？"
        description="删除本地数据"
        confirmLabel="确认删除"
        errorMessage="删除失败，请重试。"
        onClose={cancel}
        onConfirm={confirm}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    expect((await screen.findByRole('alert')).textContent).toContain('删除失败');
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  });
});
