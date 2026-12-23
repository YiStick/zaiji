// @vitest-environment jsdom
/** @file 验证桌宠右键多开子菜单前置派发与主窗口 usePetPresetRequest 前置反馈链路。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetPresetRequest } from '../../src/app/usePetPresetRequest';
import { PetContextMenu } from '../../src/features/desktop-pet/components/PetContextMenu';
import { PET_PRESET_ACTION_EVENT } from '../../src/features/desktop-pet/services/pet-menu-actions';
import { resetPetMenuStoreForTest } from '../../src/features/desktop-pet/services/pet-menu-config-store';
import { makeTestPreset } from './workbench-presets-fixture';

/** 隔离原生 Tauri 命令与跨窗事件监听。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listeners: new Map<string, (event: { payload: unknown }) => void>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, cb: (event: { payload: unknown }) => void) => {
    native.listeners.set(name, cb);
    return () => {
      native.listeners.delete(name);
    };
  }),
}));

describe('桌宠右键多开前置菜单与主窗委托链路', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPetMenuStoreForTest();
    native.invoke.mockReset();
    native.listeners.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('全部运行时一级直触前置、多开子菜单不含重复前置、圆心渲染当前式神本地头像并经主窗回推气泡', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const base = makeTestPreset('preset-huntu', '魂土双开', true, 200);
    const preset = {
      ...base,
      profiles: [
        { ...base.profiles[0], id: '11111111-1111-4111-8111-111111111111' },
        { ...base.profiles[1], id: '22222222-2222-4222-8222-222222222222' },
      ],
    };
    const settingsValues = {
      'pinganchong-multi-v1': JSON.stringify({ root: 'D:\\Game', profiles: preset.profiles }),
      'zaiji-multi-presets-v1': JSON.stringify({
        version: 1,
        activeId: preset.id,
        presets: [preset],
      }),
    };
    localStorage.setItem('pinganchong-multi-v1', settingsValues['pinganchong-multi-v1']);
    localStorage.setItem('zaiji-multi-presets-v1', settingsValues['zaiji-multi-presets-v1']);

    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'get_client_settings') return { version: 1, values: settingsValues };
      if (cmd === 'instance_status') return { pid: 501, running: true };
      if (cmd === 'bring_instances_to_front') return { brought: 2, restored: 0, missing: 0 };
      return undefined;
    });

    const onSelectPresetAction = vi.fn();
    render(
      <PetContextMenu
        x={40}
        y={40}
        character="shiranui"
        isSwitching={false}
        onSelectAction={vi.fn()}
        onSelectPresetAction={onSelectPresetAction}
        onSelectCharacter={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    /** 圆心枢轴渲染当前桌崽式神（不知火）的本地头像。 */
    const hub = document.querySelector('.z-fan-hub');
    expect(hub?.getAttribute('data-has-avatar')).toBe('true');
    expect(hub?.querySelector('.z-fan-hub-avatar img')).toBeTruthy();

    /** 第一层级直接可点击前置「魂土双开」(2个)。 */
    fireEvent.click(await screen.findByRole('menuitem', { name: '前置「魂土双开」(2个)' }));
    expect(onSelectPresetAction).toHaveBeenCalledWith('front', 'preset-huntu');

    /** 多开二级子菜单不再包含重复的前置子项，仅提供管理与关闭。 */
    fireEvent.click(await screen.findByRole('menuitem', { name: '多开 · 魂土双开 (2/2)' }));
    expect(screen.getByRole('menuitem', { name: '管理多开方案' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: '一键关闭「魂土双开」(2个)' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: '前置「魂土双开」(2个)' })).toBeNull();

    const host = renderHook(() => usePetPresetRequest([], true));
    await waitFor(() => expect(native.listeners.has(PET_PRESET_ACTION_EVENT)).toBe(true));
    await act(async () => {
      native.listeners.get(PET_PRESET_ACTION_EVENT)?.({
        payload: { action: 'front', presetId: 'preset-huntu' },
      });
    });
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('notify_pet_preset_feedback', {
        level: 'info',
        message: '已前置「魂土双开」的 2 个窗口。',
      }),
    );
    host.unmount();
  });

  it('未启动游戏时第一层级前置入口禁用不可点击，多方案同时运行时展开选择子菜单', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const p1Base = makeTestPreset('preset-huntu', '魂土双开', true, 200);
    const p1 = {
      ...p1Base,
      profiles: [
        { ...p1Base.profiles[0], id: '11111111-1111-4111-8111-111111111111' },
        { ...p1Base.profiles[1], id: '22222222-2222-4222-8222-222222222222' },
      ],
    };
    const p2Base = makeTestPreset('preset-douji', '斗技单开', false, 100);
    const p2 = {
      ...p2Base,
      profiles: [{ ...p2Base.profiles[0], id: '33333333-3333-4333-8333-333333333333' }],
    };
    const settingsValues = {
      'pinganchong-multi-v1': JSON.stringify({ root: 'D:\\Game', profiles: p1.profiles }),
      'zaiji-multi-presets-v1': JSON.stringify({ version: 1, activeId: p1.id, presets: [p1, p2] }),
    };

    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'get_client_settings') return { version: 1, values: settingsValues };
      if (cmd === 'instance_status') return { pid: null, running: false };
      return undefined;
    });

    const onSelectPresetAction = vi.fn();
    const idleView = render(
      <PetContextMenu
        x={40}
        y={40}
        character="ootengu"
        isSwitching={false}
        onSelectAction={vi.fn()}
        onSelectPresetAction={onSelectPresetAction}
        onSelectCharacter={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const disabledFront = await screen.findByRole('menuitem', { name: '前置窗口（未启动）' });
    expect(disabledFront.matches(':disabled')).toBe(true);
    fireEvent.click(disabledFront);
    expect(onSelectPresetAction).not.toHaveBeenCalled();
    idleView.unmount();

    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'get_client_settings') return { version: 1, values: settingsValues };
      if (cmd === 'instance_status') return { pid: 601, running: true };
      return undefined;
    });
    render(
      <PetContextMenu
        x={40}
        y={40}
        character="ootengu"
        isSwitching={false}
        onSelectAction={vi.fn()}
        onSelectPresetAction={onSelectPresetAction}
        onSelectCharacter={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: '前置窗口 (3个)' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: '前置「斗技单开」(1个)' }));
    expect(onSelectPresetAction).toHaveBeenCalledWith('front', 'preset-douji');
  });
});
