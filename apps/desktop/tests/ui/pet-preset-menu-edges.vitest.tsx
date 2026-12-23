// @vitest-environment jsdom
/** @file 覆盖 usePetPresetMenu 桌面异常回退、usePetPresetFeedback 校验与 PetContextMenu 兜底菜单。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetContextMenu } from '../../src/features/desktop-pet/components/PetContextMenu';
import {
  usePetPresetFeedback,
  usePetPresetMenu,
} from '../../src/features/desktop-pet/hooks/usePetPresetMenu';
import {
  defaultPetMenuConfig,
  PET_MENU_CONFIG_KEY,
} from '../../src/features/desktop-pet/model/pet-menu-config';
import {
  notifyPetPresetFeedback,
  PET_PRESET_FEEDBACK_EVENT,
} from '../../src/features/desktop-pet/services/pet-menu-actions';
import { resetPetMenuStoreForTest } from '../../src/features/desktop-pet/services/pet-menu-config-store';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }));

describe('usePetPresetMenu / usePetPresetFeedback / PetContextMenu 边界', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPetMenuStoreForTest();
    mocks.invoke.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('覆盖网页反馈校验、桌面异常回退与全隐藏兜底菜单', async () => {
    const infoSpy = vi.fn();
    const errorSpy = vi.fn();
    renderHook(() => usePetPresetFeedback(infoSpy, errorSpy));
    await act(async () => {
      await notifyPetPresetFeedback('info', '   ');
      await notifyPetPresetFeedback('info', '启动完成');
      await notifyPetPresetFeedback('error', '启动异常');
      window.dispatchEvent(new CustomEvent(PET_PRESET_FEEDBACK_EVENT, { detail: { level: 'x' } }));
    });
    expect(infoSpy).toHaveBeenCalledWith('启动完成');
    expect(errorSpy).toHaveBeenCalledWith('启动异常');

    vi.stubGlobal('__TAURI_INTERNALS__', {});
    mocks.invoke.mockRejectedValue(new Error('ipc down'));
    const { result } = renderHook(() => usePetPresetMenu());
    await waitFor(() => expect(result.current.label).toBe('多开 · 默认方案 (状态未知)'));

    vi.unstubAllGlobals();
    const allHidden = {
      version: 1,
      items: defaultPetMenuConfig().items.map((item) => ({ ...item, visible: false })),
    };
    localStorage.setItem(PET_MENU_CONFIG_KEY, JSON.stringify(allHidden));
    resetPetMenuStoreForTest();
    const onAction = vi.fn();
    render(
      <PetContextMenu
        x={10}
        y={10}
        character="shiranui"
        isSwitching={false}
        onSelectAction={onAction}
        onSelectPresetAction={vi.fn()}
        onSelectCharacter={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('menuitem', { name: '打开桌崽图鉴…' }));
    expect(onAction).toHaveBeenCalledWith('gallery');
  });
});
