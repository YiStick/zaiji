/** @file 验证快照上限设置和清理确认的完整交互。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useArchives } from '../../src/features/account-read/hooks/useArchives';
import {
  loadArchiveLimit,
  loadArchives,
  saveArchive,
} from '../../src/features/account-read/services/archive-store';
import { ArchiveSettings } from '../../src/features/settings/ArchiveSettings';
import { waitForDialogClosed } from './ui-test-helpers';

/**
 * 组合真实档案 Hook 与设置页面，模拟客户端使用方式。
 * @returns 快照设置区域。
 */
function SettingsHarness() {
  /** archive 提供本次测试的真实本地存储状态。 */
  const archive = useArchives();
  return <ArchiveSettings archive={archive} busy={false} />;
}

describe('快照保存设置', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  it('缩小上限时先确认，取消后不删除，确认后保留最新记录', async () => {
    await saveArchive({ id: 'first', accountKey: 'a', savedAt: '2026-01-01', snapshot: {} });
    await saveArchive({ id: 'second', accountKey: 'a', savedAt: '2026-01-02', snapshot: {} });
    render(<SettingsHarness />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存快照设置' }).matches(':disabled')).toBe(false),
    );
    fireEvent.click(screen.getByRole('radio', { name: /最多保留/ }));
    fireEvent.change(screen.getByLabelText('每个角色最多保留的快照份数'), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存快照设置' }));
    /** dialog 表示即将执行清理的确认窗口。 */
    let dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('1 份最早');
    fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitForDialogClosed('alertdialog');
    expect(await loadArchives()).toHaveLength(2);
    expect(await loadArchiveLimit()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存快照设置' }));
    dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '确认删除' }));
    await screen.findByText('快照设置已保存。');
    expect((await loadArchives()).map((item) => item.id)).toEqual(['second']);
    expect(await loadArchiveLimit()).toBe(1);
  });

  it('零和空值不会被当作有效份数保存', async () => {
    render(<SettingsHarness />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存快照设置' }).matches(':disabled')).toBe(false),
    );
    fireEvent.click(screen.getByRole('radio', { name: /最多保留/ }));
    fireEvent.change(screen.getByLabelText('每个角色最多保留的快照份数'), {
      target: { value: '0' },
    });
    expect(screen.getByRole('alert').textContent).toContain('大于 0');
    expect(
      (screen.getByRole('button', { name: '保存快照设置' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(await loadArchiveLimit()).toBeNull();
  });
});
