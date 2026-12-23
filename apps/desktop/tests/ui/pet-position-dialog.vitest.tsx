/** @file 验证桌崽位置设置弹框交互、原生命令调用、实时事件同步、网页预览回退与页头入口。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetPositionDialog } from '../../src/features/desktop-pet/components/PetPositionDialog';
import { DesktopPetPage } from '../../src/features/desktop-pet/DesktopPetPage';
import {
  PET_POSITION_EVENT,
  PET_POSITION_PREVIEW_KEY,
  type PetPositionConfig,
} from '../../src/features/desktop-pet/model/pet-position-config';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listeners: new Map<string, (event: { payload: unknown }) => void>(),
  unlistenSpy: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, cb: (event: { payload: unknown }) => void) => {
    mocks.listeners.set(name, cb);
    return () => {
      mocks.listeners.delete(name);
      mocks.unlistenSpy();
    };
  }),
}));

describe('桌崽位置设置弹框与桥接交互', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockReset();
    mocks.listeners.clear();
    mocks.unlistenSpy.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('桌面端支持 5 点选位实时调用、记忆开关、恢复默认与拖动事件同步', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    let state: PetPositionConfig = {
      anchor: 'bottom-right',
      rememberLastPosition: true,
      lastPosition: { x: 420, y: 260 },
    };
    mocks.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_desktop_pet_position') return state;
      if (cmd === 'set_desktop_pet_position_anchor') {
        state = {
          ...state,
          anchor: args?.anchor as PetPositionConfig['anchor'],
          lastPosition: null,
        };
        return state;
      }
      if (cmd === 'set_desktop_pet_remember_position') {
        state = { ...state, rememberLastPosition: Boolean(args?.remember) };
        return state;
      }
      if (cmd === 'reset_desktop_pet_position') {
        state = { anchor: 'bottom-right', rememberLastPosition: true, lastPosition: null };
        return state;
      }
      return undefined;
    });

    const onClose = vi.fn();
    const { unmount } = render(<PetPositionDialog onClose={onClose} />);
    expect(await screen.findByText(/已记忆上次坐标 \(420, 260\)/)).toBeTruthy();
    expect(screen.getByRole('radio', { name: '右下角' }).getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByRole('radio', { name: '左上角' }));
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('set_desktop_pet_position_anchor', {
        anchor: 'top-left',
      }),
    );
    expect(screen.getByRole('radio', { name: '左上角' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('当前快捷位置：左上角');

    const rememberBox = screen.getByRole('checkbox', { name: '记忆上次关闭的位置' });
    expect((rememberBox as HTMLInputElement).checked).toBe(true);
    fireEvent.click(rememberBox);
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('set_desktop_pet_remember_position', {
        remember: false,
      }),
    );
    expect((rememberBox as HTMLInputElement).checked).toBe(false);

    // 模拟用户拖动桌崽后后端广播新坐标。
    act(() => {
      mocks.listeners.get(PET_POSITION_EVENT)?.({
        payload: { anchor: 'top-left', rememberLastPosition: true, lastPosition: { x: 88, y: 99 } },
      });
    });
    expect(screen.getByRole('status').textContent).toContain('已记忆上次坐标 (88, 99)');

    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('reset_desktop_pet_position'));
    expect(screen.getByRole('radio', { name: '右下角' }).getAttribute('aria-checked')).toBe('true');

    const closeButtons = screen.getAllByRole('button', { name: '关闭' });
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(mocks.unlistenSpy).toHaveBeenCalledTimes(1);
  });

  it('桌面端读取与保存异常时展示友好告警且不崩溃', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    mocks.invoke.mockRejectedValueOnce(new Error('disk offline'));
    render(<PetPositionDialog onClose={vi.fn()} />);
    expect((await screen.findByRole('alert')).textContent).toContain('读取位置设置失败');

    mocks.invoke.mockRejectedValueOnce(new Error('move failed'));
    fireEvent.click(screen.getByRole('radio', { name: '屏幕中间' }));
    expect((await screen.findByRole('alert')).textContent).toContain('保存位置设置失败');
  });

  it('网页预览模式下支持损坏存储回退、切换保存、恢复默认与页头入口打开关闭', async () => {
    localStorage.setItem(PET_POSITION_PREVIEW_KEY, '{broken-json');
    const petState = {
      enabled: false,
      ready: true,
      busy: false,
      error: '',
      changeEnabled: vi.fn(async () => {}),
    };
    render(<DesktopPetPage pet={petState} />);

    fireEvent.click(screen.getByRole('button', { name: '位置设置' }));
    expect(await screen.findByRole('dialog', { name: '桌崽位置设置' })).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: '右上角' }));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: '右上角' }).getAttribute('aria-checked')).toBe(
        'true',
      ),
    );
    expect(JSON.parse(localStorage.getItem(PET_POSITION_PREVIEW_KEY) ?? '{}')).toMatchObject({
      anchor: 'top-right',
      rememberLastPosition: true,
      lastPosition: null,
    });

    fireEvent.click(screen.getByRole('checkbox', { name: '记忆上次关闭的位置' }));
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem(PET_POSITION_PREVIEW_KEY) ?? '{}')).toMatchObject({
        rememberLastPosition: false,
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: '恢复默认' }));
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem(PET_POSITION_PREVIEW_KEY) ?? '{}')).toMatchObject({
        anchor: 'bottom-right',
        rememberLastPosition: true,
      }),
    );

    const closeButtons = screen.getAllByRole('button', { name: '关闭' });
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '桌崽位置设置' })).toBeNull());
  });
});
