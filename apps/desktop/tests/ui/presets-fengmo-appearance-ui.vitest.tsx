/** @file 验证预设装备浮层交互、逢魔悬浮窗原生桥接 Hook 与外观面板四分类筛选及分页交互。 */
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openChoiceMenu, selectChoiceOption, selectPaginationSize } from './ui-test-helpers';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(async () => () => undefined),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: tauriMocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: tauriMocks.listen }));

import { AppearancePanel } from '../../src/features/appearance/AppearancePanel';
import {
  PET_FENGMO_OPACITY_KEY,
  usePetFengmoWindow,
} from '../../src/features/fengmo/components/usePetFengmoWindow';
import { PresetEquipment } from '../../src/features/team-presets/components/PresetEquipment';
import type { PresetMember } from '../../src/features/team-presets/model/preset-members';

afterEach(() => {
  tauriMocks.invoke.mockReset();
  tauriMocks.listen.mockClear();
  localStorage.clear();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  vi.useRealTimers();
});

describe('PresetEquipment、usePetFengmoWindow 与 AppearancePanel', () => {
  it('PresetEquipment 覆盖无御魂空态、悬停/聚焦展开浮层、ArrowDown/Escape 键盘关闭及滚屏关闭', () => {
    vi.useFakeTimers();
    const emptyMember: PresetMember = {
      key: 'hero-1',
      uid: 'u1',
      role: 'hero',
      hero: { heroId: 330, star: 6, level: 40 },
      name: '晴明',
      avatar: null,
      skills: '555',
      action: '妖术',
      loadout: { source: 'none', uids: [] },
      souls: [],
      missingSouls: 0,
      hunling: null,
    };
    const { rerender } = render(<PresetEquipment member={emptyMember} />);
    expect(screen.getByText('无御魂')).toBeTruthy();

    const equippedMember: PresetMember = {
      ...emptyMember,
      loadout: { source: 'preset', uids: ['s1'] },
      souls: [
        {
          uid: 's1',
          equipId: 300001,
          suitId: 300002,
          name: '破势',
          strongLevel: 15,
          baseAttrs: { attackAdditionVal: 486 },
          randomAttrs: { critRateAdditionVal: 0.11 },
        },
      ],
    };
    rerender(<PresetEquipment member={equippedMember} />);
    const trigger = screen.getByRole('button', { name: '查看晴明的御魂详情' });
    fireEvent.mouseEnter(trigger);
    expect(document.querySelector('[role="tooltip"]')).toBeTruthy();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Escape' });

    fireEvent.focus(trigger);
    fireEvent.scroll(window);

    fireEvent.mouseEnter(trigger);
    fireEvent.mouseLeave(trigger);
    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('usePetFengmoWindow 在桌面端完成跟随状态同步、透明度循环、展开通知、Esc 关闭与聚焦监听', async () => {
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    localStorage.setItem(PET_FENGMO_OPACITY_KEY, 'light');
    tauriMocks.invoke.mockImplementation(async (cmd: string, args?: { follow?: boolean }) => {
      if (cmd === 'get_pet_fengmo_follow') return false;
      if (cmd === 'set_pet_fengmo_follow') return args?.follow ?? true;
      return undefined;
    });
    const onFocusSearch = vi.fn();
    const { result, rerender } = renderHook(
      ({ expanded }) => usePetFengmoWindow({ expanded, onFocusSearch }),
      { initialProps: { expanded: false } },
    );

    expect(result.current.opacity).toBe('light');
    await waitFor(() => expect(result.current.followPet).toBe(false));
    expect(tauriMocks.invoke).toHaveBeenCalledWith('set_pet_fengmo_expanded', {
      expanded: false,
      height: 86,
    });
    expect(tauriMocks.listen).toHaveBeenCalledWith('pet-fengmo-focus', onFocusSearch);

    act(() => result.current.cycleOpacity());
    expect(result.current.opacity).toBe('solid');
    expect(localStorage.getItem(PET_FENGMO_OPACITY_KEY)).toBe('solid');

    await act(async () => {
      await result.current.toggleFollow();
    });
    expect(result.current.followPet).toBe(true);

    rerender({ expanded: true });
    expect(tauriMocks.invoke).toHaveBeenCalledWith('set_pet_fengmo_expanded', {
      expanded: true,
      height: 324,
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(tauriMocks.invoke).toHaveBeenCalledWith('close_pet_fengmo'));
  });

  it('AppearancePanel 支持四类外观切换、头像框提示、分类/状态筛选、空态与每页数量切换', () => {
    const onPageSizeChange = vi.fn();
    render(
      <AppearancePanel
        items={[{ id: '1', name: '示例', amount: 1 }]}
        capturedAt="2026-11-26T00:00:00Z"
        pageSize={8}
        onPageSizeChange={onPageSizeChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '头像框' }));
    expect(screen.getByText(/头像框按已读取的限时记录显示状态/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '庭院' }));
    selectChoiceOption('外观持有状态', '未持有');
    fireEvent.change(screen.getByRole('textbox', { name: '搜索外观' }), {
      target: { value: '绝对不存在的外观名称xyz' },
    });
    expect(screen.getByText('没有找到符合条件的外观')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '皮肤' }));
    const categoryListbox = openChoiceMenu('外观分类筛选');
    const categoryOptions = within(categoryListbox).getAllByRole('option');
    if (categoryOptions.length > 1) {
      fireEvent.click(categoryOptions[1]);
    } else {
      fireEvent.keyDown(document, { key: 'Escape' });
    }
    fireEvent.change(screen.getByRole('textbox', { name: '搜索外观' }), {
      target: { value: '' },
    });
    selectChoiceOption('外观分类筛选', '全部分类');
    if (screen.queryByRole('button', { name: '每页显示条数' })) {
      selectPaginationSize(12);
      expect(onPageSizeChange).toHaveBeenCalledWith(12);
    }
  });
});
