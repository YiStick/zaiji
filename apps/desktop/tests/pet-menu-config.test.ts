// @vitest-environment jsdom
/** @file 验证桌宠右键菜单解耦配置的 7 项默认操作及跨窗口订阅同步。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetMenuConfig } from '../src/features/desktop-pet/hooks/usePetMenuConfig';
import {
  defaultPetMenuConfig,
  movePetMenuItem,
  PET_MENU_CONFIG_EVENT,
  PET_MENU_CONFIG_KEY,
  reorderPetMenuItems,
  togglePetMenuItem,
} from '../src/features/desktop-pet/model/pet-menu-config';
import {
  getPetMenuConfigSnapshot,
  refreshPetMenuConfig,
  resetPetMenuConfig,
  resetPetMenuStoreForTest,
  savePetMenuConfig,
  subscribePetMenuConfig,
} from '../src/features/desktop-pet/services/pet-menu-config-store';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  listener: undefined as ((event: { payload: unknown }) => void) | undefined,
  unlisten: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (_name: string, callback: (event: { payload: unknown }) => void) => {
    native.listener = callback;
    return native.unlisten;
  },
}));

describe('桌宠右键菜单配置纯函数操作', () => {
  it('支持切换显隐、边界安全上下移动及整表重排', () => {
    const base = defaultPetMenuConfig();
    const hidden = togglePetMenuItem(base, 'fengmo');
    expect(hidden.items.find((i) => i.id === 'fengmo')?.visible).toBe(false);
    expect(movePetMenuItem(base, 'workbench', 'up').items[0]?.id).toBe('workbench');
    expect(movePetMenuItem(base, 'workbench', 'down').items[1]?.id).toBe('workbench');
    const reordered = reorderPetMenuItems(base, ['quit', 'multiFront']);
    expect(reordered.items.slice(0, 2).map((i) => i.id)).toEqual(['quit', 'multiFront']);
    expect(reordered.items).toHaveLength(7);
  });
});

describe('桌宠右键菜单外部订阅仓库与跨窗口同步', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPetMenuStoreForTest();
    vi.clearAllMocks();
    native.listener = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('网页模式下保存与重置立即通知订阅者并同步至本地存储', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribePetMenuConfig(listener);
    await savePetMenuConfig(togglePetMenuItem(getPetMenuConfigSnapshot(), 'hide', false));
    expect(listener).toHaveBeenCalled();
    expect(getPetMenuConfigSnapshot().items.find((i) => i.id === 'hide')?.visible).toBe(false);
    expect(localStorage.getItem(PET_MENU_CONFIG_KEY)).toContain('"hide"');
    await resetPetMenuConfig();
    expect(getPetMenuConfigSnapshot().items.every((i) => i.visible)).toBe(true);
    unsubscribe();
  });

  it('桌面端保存后广播原生事件，独立窗口收到事件后从原生设置刷新并迁移配置', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const remoteJson = JSON.stringify({
      version: 1,
      items: [{ id: 'gallery', label: '模型图鉴', visible: true }],
    });
    native.invoke.mockImplementation(async (cmd: unknown) =>
      cmd === 'get_client_settings'
        ? { version: 1, values: { [PET_MENU_CONFIG_KEY]: remoteJson } }
        : undefined,
    );
    const unsubscribe = subscribePetMenuConfig(vi.fn());
    await savePetMenuConfig(togglePetMenuItem(defaultPetMenuConfig(), 'fengmo', false));
    expect(native.invoke).toHaveBeenCalledWith('notify_pet_menu_config_changed');
    native.listener?.({ payload: null });
    await refreshPetMenuConfig();
    expect(getPetMenuConfigSnapshot().items[0]).toEqual({
      id: 'switch',
      label: '模型图鉴',
      visible: true,
    });
    expect(PET_MENU_CONFIG_EVENT).toBe('pet-menu-config-changed');
    unsubscribe();
    expect(native.unlisten).toHaveBeenCalledOnce();
  });

  it('usePetMenuConfig 支持显隐切换、排序、重置与原生写入失败错误反馈', async () => {
    const { result } = renderHook(() => usePetMenuConfig());
    await act(async () => {
      expect(await result.current.toggleItem('fengmo', false)).toBe(true);
      expect(await result.current.moveItem('workbench', 'down')).toBe(true);
      expect(await result.current.reorderItems(['quit', 'switch'])).toBe(true);
      await result.current.refresh();
    });
    expect(result.current.items[0]?.id).toBe('quit');
    expect(result.current.visibleItems.some((item) => item.id === 'fengmo')).toBe(false);
    await act(async () => {
      expect(await result.current.reset()).toBe(true);
    });
    expect(result.current.visibleItems).toHaveLength(7);

    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockRejectedValue(new Error('ipc denied'));
    await act(async () => {
      expect(await result.current.toggleItem('hide', false)).toBe(false);
    });
    expect(result.current.error).toContain('右键菜单配置保存失败');
    await act(async () => {
      expect(await result.current.reset()).toBe(false);
    });
    expect(result.current.error).toContain('重置右键菜单配置失败');
  });
});
