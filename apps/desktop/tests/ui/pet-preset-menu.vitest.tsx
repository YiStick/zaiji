// @vitest-environment jsdom
/** @file 验证桌宠右键自适应单入口多开菜单、子菜单补启/关闭、直达配置页与设置弹框。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetPresetRequest } from '../../src/app/usePetPresetRequest';
import { PetCompanion } from '../../src/features/desktop-pet/components/PetCompanion';
import { PetMenuSettingsDialog } from '../../src/features/desktop-pet/components/PetMenuSettingsDialog';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import { resetPetMenuStoreForTest } from '../../src/features/desktop-pet/services/pet-menu-config-store';
import {
  PET_PRESET_ACTION_EVENT,
  PET_PRESET_FEEDBACK_EVENT,
} from '../../src/features/desktop-pet/services/pet-menu-actions';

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
vi.mock('../../src/features/desktop-pet/components/PetModel', () => ({
  PetModel: ({ onReady }: { onReady?: () => void }) => {
    useEffect(() => {
      onReady?.();
    }, [onReady]);
    return <canvas />;
  },
}));

const makeProfile = (id: string, title: string) => ({
  id,
  selected: true,
  title,
  width: 960,
  height: 540,
  x: 0,
  y: 0,
});
const pA = makeProfile('11111111-1111-4111-8111-111111111111', '大号');
const pB = makeProfile('22222222-2222-4222-8222-222222222222', '小号');
const presetFixture = {
  id: 'preset-huntu',
  name: '魂土双开',
  pinned: true,
  updatedAt: 200,
  monitorId: '',
  layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
  profiles: [pA, pB],
};
const settingsValues = {
  'pinganchong-multi-v1': JSON.stringify({ root: 'D:\\Onmyoji', profiles: [pA, pB] }),
  'zaiji-multi-presets-v1': JSON.stringify({
    version: 1,
    activeId: 'preset-huntu',
    presets: [presetFixture],
  }),
};

/** 挂载主窗口监听 Hook 验证关闭与反馈。@returns 空节点。 */
function MainPresetHost() {
  usePetPresetRequest([], true);
  return null;
}

/** 打开角色右键菜单。@returns 无返回值。 */
const openPetMenu = (): void => {
  fireEvent.contextMenu(screen.getByRole('button', { name: '和不知火互动' }), {
    clientX: 200,
    clientY: 160,
  });
};

describe('桌宠右键自适应单入口多开与反馈链路', () => {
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

  it('部分运行态展开极简 2 项子菜单，点击后开启瞬态锁并在收到最终反馈后释放', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    native.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'get_client_settings') return { version: 1, values: settingsValues };
      if (cmd === 'instance_status')
        return args?.id === pA.id ? { pid: 1001, running: true } : { pid: null, running: false };
      return undefined;
    });

    render(<PetCompanion character={petCharacters.shiranui} onSelectCharacter={vi.fn()} />);
    openPetMenu();
    fireEvent.click(await screen.findByRole('menuitem', { name: '多开 · 魂土双开 (1/2)' }));
    const resumeItem = await screen.findByRole('menuitem', { name: '补启遗漏窗口 (1个)' });
    const closeItem = screen.getByRole('menuitem', { name: '一键关闭运行中 (1个)' });
    expect(closeItem.getAttribute('data-danger')).toBe('true');

    fireEvent.click(resumeItem);
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('run_pet_preset_action', {
        action: 'start',
        presetId: 'preset-huntu',
      }),
    );

    openPetMenu();
    expect(await screen.findByRole('menuitem', { name: '正在启动多开…' })).toBeTruthy();

    act(() => {
      native.listeners.get(PET_PRESET_FEEDBACK_EVENT)?.({
        payload: { level: 'info', message: '已完成「魂土双开」启动操作。' },
      });
    });
    expect((await screen.findByRole('status')).textContent).toContain('已完成「魂土双开」');

    fireEvent.click(await screen.findByRole('menuitem', { name: '多开 · 魂土双开 (1/2)' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: '一键关闭运行中 (1个)' }));
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('run_pet_preset_action', {
        action: 'close',
        presetId: 'preset-huntu',
      }),
    );
    act(() => {
      native.listeners.get(PET_PRESET_FEEDBACK_EVENT)?.({
        payload: { level: 'error', message: '原显示器已断开' },
      });
    });
    expect((await screen.findByRole('alert')).textContent).toContain('原显示器已断开');
  });

  it('未配置目录点击直达多开页、主窗强制关闭运行窗且设置弹框仅展示单项', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const noRootValues = {
      'pinganchong-multi-v1': JSON.stringify({ root: '', profiles: [pA] }),
      'zaiji-multi-presets-v1': settingsValues['zaiji-multi-presets-v1'],
    };
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'get_client_settings') return { version: 1, values: noRootValues };
      if (cmd === 'instance_status') return { pid: null, running: false };
      return undefined;
    });
    const pet = render(
      <PetCompanion character={petCharacters.shiranui} onSelectCharacter={vi.fn()} />,
    );
    openPetMenu();
    fireEvent.click(await screen.findByRole('menuitem', { name: '多开 · 前往配置目录' }));
    await waitFor(() => expect(native.invoke).toHaveBeenCalledWith('open_pet_multi_launch'));
    pet.unmount();

    localStorage.setItem('pinganchong-multi-v1', settingsValues['pinganchong-multi-v1']);
    localStorage.setItem('zaiji-multi-presets-v1', settingsValues['zaiji-multi-presets-v1']);
    native.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'get_launch_workload') return false;
      if (cmd === 'list_layout_monitors') return [];
      if (cmd === 'instance_status')
        return args?.id === pA.id ? { pid: 2001, running: true } : { pid: null, running: false };
      return undefined;
    });
    render(<MainPresetHost />);
    await waitFor(() => expect(native.listeners.has(PET_PRESET_ACTION_EVENT)).toBe(true));
    await act(async () => {
      native.listeners.get(PET_PRESET_ACTION_EVENT)?.({
        payload: { action: 'close', presetId: 'preset-huntu' },
      });
    });
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('force_close_instance', { id: pA.id }),
    );
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('notify_pet_preset_feedback', {
        level: 'info',
        message: '已关闭「魂土双开」的 1 个窗口。',
      }),
    );

    render(<PetMenuSettingsDialog onClose={vi.fn()} />);
    expect(screen.getByLabelText('形象与模型')).toBeTruthy();
    expect(screen.getByLabelText('一键启停多开')).toBeTruthy();
    expect(screen.getByLabelText('前置多开窗口')).toBeTruthy();
    expect(screen.queryByLabelText('一键启动多开')).toBeNull();
    expect(screen.queryByLabelText('模型管理 / 图鉴')).toBeNull();
    expect(screen.getByRole('button', { name: '上移 一键启停多开' })).toBeTruthy();
  });
});
