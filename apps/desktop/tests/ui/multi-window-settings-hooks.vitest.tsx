// @vitest-environment jsdom
/** @file 覆盖 WindowCardSettings、WindowSizeLock、useAccountBinding 与 useMultiAccounts 的交互与异常分支。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WindowCardSettings } from '../../src/features/multi-launch/components/WindowCardSettings';
import { WindowSizeLock } from '../../src/features/multi-launch/components/WindowSizeLock';
import { useAccountBinding } from '../../src/features/multi-launch/hooks/useAccountBinding';
import { useMultiAccounts } from '../../src/features/multi-launch/hooks/useMultiAccounts';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listeners: new Map<string, () => void>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, cb: () => void) => {
    native.listeners.set(name, cb);
    return () => {
      native.listeners.delete(name);
    };
  }),
}));

const sampleProfile: WindowProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '窗口 1',
  accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  width: 960,
  height: 540,
  x: 10,
  y: 20,
};
const sampleAccount: MultiAccount = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  label: '主号',
  running: false,
  window_id: null,
  role: { name: '晴明', server_id: 1, short_id: 1001 },
};

describe('WindowCardSettings 编辑、锁定比例、自定义坐标与角色核对', () => {
  it('支持标题、固定/自由宽高草稿与失焦恢复、自定义坐标、核对与运行态调整尺寸', () => {
    const onUpdate = vi.fn();
    const onResize = vi.fn();
    const onDismiss = vi.fn();
    const identify = vi.fn(async () => true);
    const accountController = {
      accounts: [sampleAccount],
      loaded: true,
      busy: false,
      error: '',
      message: '已核对',
      save: vi.fn(async () => true),
      remove: vi.fn(async () => true),
      identify,
      refresh: vi.fn(async () => {}),
    };
    const baseProps = {
      profile: sampleProfile,
      index: 0,
      title: '主号',
      running: true,
      busy: false,
      resizing: false,
      fixedRatio: true,
      custom: true,
      accountController,
      profiles: [sampleProfile],
      onSelect: vi.fn(),
      onUpdate,
      onStart: vi.fn(),
      onClose: vi.fn(),
      onResize,
      onRemove: vi.fn(),
      onDismiss,
    };
    const { rerender } = render(<WindowCardSettings {...baseProps} />);

    fireEvent.change(screen.getByLabelText('自定义窗口标题'), { target: { value: '刷魂土' } });
    const widthInput = screen.getByLabelText('宽度（像素）');
    fireEvent.change(widthInput, { target: { value: '' } });
    fireEvent.change(widthInput, { target: { value: '1280' } });
    expect((screen.getByLabelText('高度（像素）') as HTMLInputElement).value).toBe('720');

    const xInput = screen.getByLabelText('横坐标（像素）');
    const yInput = screen.getByLabelText('纵坐标（像素）');
    fireEvent.change(xInput, { target: { value: '100' } });
    fireEvent.change(yInput, { target: { value: '200' } });
    expect(onUpdate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '读取并核对角色' }));
    expect(identify).toHaveBeenCalledWith(sampleProfile.id, sampleProfile.accountId);
    expect(screen.getByRole('status').textContent).toBe('已核对');

    fireEvent.click(screen.getByRole('button', { name: '保存并调整窗口尺寸' }));
    expect(onUpdate).toHaveBeenCalledWith({
      title: '刷魂土',
      width: 1280,
      height: 720,
      x: 100,
      y: 200,
    });
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onResize).toHaveBeenCalledWith({ width: 1280, height: 720 });

    onUpdate.mockClear();
    rerender(
      <WindowCardSettings
        {...baseProps}
        profile={{ ...sampleProfile, accountId: undefined }}
        title="窗口 1"
        running={false}
        fixedRatio={false}
        custom={false}
        accountController={{ ...accountController, error: '核对失败', message: '' }}
      />,
    );
    fireEvent.change(screen.getByLabelText('宽度（像素）'), { target: { value: '800' } });
    fireEvent.change(screen.getByLabelText('高度（像素）'), { target: { value: '600' } });
    expect(onUpdate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ width: 800, height: 600 }));
  });
});

describe('WindowSizeLock / useAccountBinding / useMultiAccounts 异常与跨窗监听', () => {
  beforeEach(() => {
    native.invoke.mockReset();
    native.listeners.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('WindowSizeLock 覆盖网页提示、非法回执报错、切换与重试按钮', async () => {
    const { unmount } = render(<WindowSizeLock />);
    expect(screen.getByText('打开崽记桌面端可设置固定窗口尺寸。')).toBeTruthy();
    unmount();

    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke
      .mockResolvedValueOnce({ bad: true })
      .mockResolvedValueOnce({ locked: true, error: '部分窗口未响应' })
      .mockRejectedValueOnce(new Error('ipc fail'));
    render(<WindowSizeLock />);
    expect((await screen.findByRole('alert')).textContent).toContain('固定窗口尺寸设置未能读取');
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect((await screen.findByRole('alert')).textContent).toBe('部分窗口未响应');
    fireEvent.click(screen.getByRole('checkbox'));
    expect((await screen.findByRole('alert')).textContent).toContain('ipc fail');
  });

  it('useAccountBinding 与 useMultiAccounts 覆盖空目录、成功、失败及事件刷新', async () => {
    const refresh = vi.fn(async () => {});
    const { result: binding } = renderHook(() => useAccountBinding('', true, refresh));
    await act(async () => {
      expect(await binding.current.start('', null)).toBe(false);
    });
    expect(binding.current.error).toBe('请先选择游戏安装目录。');

    const { result: bindingOk } = renderHook(() => useAccountBinding('D:\\YYS', true, refresh));
    native.invoke.mockResolvedValueOnce({ account_id: 'a', window_id: 'w', pid: 1 });
    await act(async () => {
      expect(await bindingOk.current.start('', sampleAccount.role ?? null)).toBe(true);
    });
    expect(bindingOk.current.message).toContain('独立绑定窗口正在打开');

    native.invoke.mockRejectedValueOnce(new Error('launch fail'));
    await act(async () => {
      expect(await bindingOk.current.start('备注', null, sampleAccount)).toBe(false);
    });
    expect(bindingOk.current.error).toContain('launch fail');

    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'list_multi_accounts') return [sampleAccount];
      if (cmd === 'remove_multi_account') throw new Error('remove denied');
      return undefined;
    });
    const { result: accounts } = renderHook(() => useMultiAccounts(true));
    await waitFor(() => expect(accounts.current.loaded).toBe(true));
    await act(async () => {
      expect(await accounts.current.save('新号')).toBe(true);
      expect(await accounts.current.identify(sampleProfile.id, sampleAccount.id)).toBe(true);
      expect(await accounts.current.remove(sampleAccount.id)).toBe(false);
    });
    expect(accounts.current.error).toContain('remove denied');
  });
});
