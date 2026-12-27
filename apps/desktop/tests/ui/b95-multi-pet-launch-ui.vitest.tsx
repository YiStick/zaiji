/** @file 补齐 PresetDialog、MultiPresetsPanel、MultiAccountsPanel 与 AudioSettings 边缘交互分支。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const launchUiMocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: launchUiMocks.invoke }));

import { AudioSettings } from '../../src/features/multi-launch/components/AudioSettings';
import { MultiAccountsPanel } from '../../src/features/multi-launch/components/MultiAccountsPanel';
import { MultiPresetsPanel } from '../../src/features/multi-launch/components/MultiPresetsPanel';
import { PresetDialog } from '../../src/features/multi-launch/components/PresetDialog';
import type { useMultiAccounts } from '../../src/features/multi-launch/hooks/useMultiAccounts';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';
import { waitForDialogClosed } from './ui-test-helpers';

beforeEach(() => {
  localStorage.clear();
  launchUiMocks.invoke.mockReset().mockResolvedValue({});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('b95 PresetDialog 与 MultiPresetsPanel 分支', () => {
  it('覆盖空名校验、输入清错、提交报错、窗口数回退及 20 方案上限提示', () => {
    const onSubmit = vi.fn().mockReturnValueOnce('重名冲突').mockReturnValueOnce('');
    const onClose = vi.fn();
    render(<PresetDialog mode="create" initialName="   " onClose={onClose} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: '创建方案' }));
    expect(screen.getByRole('alert').textContent).toContain('请输入方案名称');

    const nameInput = screen.getByPlaceholderText(/魂土三开/);
    fireEvent.change(nameInput, { target: { value: '日常' } });
    expect(screen.queryByRole('alert')).toBeNull();

    const countInput = screen.getByLabelText('初始窗口数');
    fireEvent.change(countInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '创建方案' }));
    expect(onSubmit).toHaveBeenCalledWith({ name: '日常', description: '', windowCount: 2 });
    expect(screen.getByRole('alert').textContent).toBe('重名冲突');

    fireEvent.click(screen.getByRole('button', { name: '创建方案' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // 20 套方案上限与提交抛非 Error 字符串分支（走 localStorage 驱动 useMultiPresets）。
    const twenty: MultiPreset[] = Array.from({ length: 20 }, (_, i) => ({
      id: `p-${i}`,
      name: `方案${i}`,
      pinned: i === 0,
      updatedAt: i + 1,
      monitorId: '',
      layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
      profiles: [],
    }));
    localStorage.setItem(
      'zaiji-multi-presets-v1',
      JSON.stringify({ version: 1, activeId: 'p-0', presets: twenty }),
    );
    const { unmount } = render(<MultiPresetsPanel active={true} busy={false} />);
    fireEvent.click(screen.getByRole('button', { name: /多开方案/ }));
    expect(screen.getByRole('button', { name: '新建方案' }).getAttribute('title')).toContain('20');
    expect(screen.getByRole('button', { name: '另存为' }).getAttribute('title')).toContain('20');
    unmount();
  });
});

describe('b95 MultiAccountsPanel 与 AudioSettings 分支', () => {
  it('覆盖移除档案二次确认取消/确认、错误与状态反馈条', async () => {
    const removeSpy = vi.fn(async () => true);
    const controller = {
      accounts: [{ id: 'a1', label: '大号', running: false, role: null, window_id: null }],
      loaded: true,
      busy: false,
      error: '读取警告',
      message: '已同步档案',
      save: vi.fn(async () => true),
      remove: removeSpy,
      identify: vi.fn(async () => true),
      refresh: vi.fn(async () => {}),
    } as unknown as ReturnType<typeof useMultiAccounts>;

    render(
      <MultiAccountsPanel
        controller={controller}
        profiles={[]}
        disabled={false}
        root="D:\\YYS"
        highDpi={true}
        roles={[]}
        active={true}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /账号档案/ }));
    expect(screen.getByRole('alert').textContent).toContain('读取警告');
    expect(screen.getByRole('status').textContent).toContain('已同步档案');

    fireEvent.click(screen.getByRole('button', { name: '移除档案' }));
    expect(screen.getByRole('alertdialog', { name: '移除账号档案记录？' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await waitForDialogClosed('alertdialog', '移除账号档案记录？');

    fireEvent.click(screen.getByRole('button', { name: '移除档案' }));
    fireEvent.click(screen.getByRole('button', { name: '确认' }));
    await waitFor(() => expect(removeSpy).toHaveBeenCalledWith('a1'));
  });

  it('覆盖 AudioSettings 存储写入失败、configure_audio 与 audio_status 异常提示', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    launchUiMocks.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'configure_audio') throw new Error('cfg-fail');
      if (cmd === 'audio_status') throw new Error('status-fail');
      return {};
    });

    const { unmount } = render(<AudioSettings />);
    await waitFor(() => {
      const alerts = screen.getAllByRole('alert').map((el) => el.textContent);
      expect(alerts.some((t) => t?.includes('音量设置失败'))).toBe(true);
      expect(alerts.some((t) => t?.includes('音量状态不可用'))).toBe(true);
    });
    unmount();
    vi.unstubAllGlobals();
  });
});
