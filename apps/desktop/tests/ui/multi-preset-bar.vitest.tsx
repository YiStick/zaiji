/** @file 验证顶栏四卡并排的“多开方案”弹框管理及前端排列/拖动回滚/异屏过滤等页面级修复。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import {
  presetsStorageKey,
  readPresetsStore,
} from '../../src/features/multi-launch/services/preset-store';
import { initializeLayout } from './multi-layout-fixture';
import { getChoiceTrigger } from './ui-test-helpers';

/** 桌面桥接模拟，隔绝真实游戏进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));

describe('顶栏多开方案弹框与预览交互修复', () => {
  beforeEach(() => initializeLayout(bridge));

  it('新用户首次打开页面不静默写入 zaiji-multi-presets-v1', async () => {
    localStorage.clear();
    render(<MultiLaunchPage />);
    await waitFor(() => expect(getChoiceTrigger('目标显示器').textContent).toContain('1 · 主屏'));
    expect(localStorage.getItem(presetsStorageKey)).toBeNull();
  });

  it('多开方案位于顶栏第四卡，弹框内支持新建、另存为含备注、切换、置顶、重命名与删除保护', async () => {
    render(<MultiLaunchPage />);
    const setup = within(screen.getByRole('group', { name: '多开设置' }));
    expect(setup.getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(
      ['游戏目录', '声音与画面设置', '账号档案（可选）', '多开方案'],
    );
    fireEvent.click(setup.getByRole('button', { name: '多开方案' }));
    const manager = screen.getByRole('dialog', { name: '多开方案' });
    expect(
      (within(manager).getByRole('button', { name: '删除' }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(within(manager).getByRole('button', { name: '新建方案' }));
    const createDialog = screen.getByRole('dialog', { name: '新建多开方案' });
    fireEvent.change(within(createDialog).getByLabelText('方案名称'), {
      target: { value: '魂土三开' },
    });
    fireEvent.change(within(createDialog).getByLabelText('初始窗口数'), { target: { value: '3' } });
    fireEvent.click(within(createDialog).getByRole('button', { name: '创建方案' }));
    expect(readPresetsStore().presets).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: '窗口设置' })).toHaveLength(3);

    fireEvent.click(within(manager).getByRole('button', { name: '另存为' }));
    const dupDialog = screen.getByRole('dialog', { name: '另存为新方案' });
    fireEvent.change(within(dupDialog).getByLabelText('场景备注（可选）'), {
      target: { value: '另存场景说明' },
    });
    fireEvent.click(within(dupDialog).getByRole('button', { name: '另存方案' }));
    expect(readPresetsStore().presets).toHaveLength(3);
    expect(readPresetsStore().presets[2].description).toBe('另存场景说明');
    expect(bridge.invoke).not.toHaveBeenCalledWith('force_close_instance', expect.anything());

    fireEvent.click(within(manager).getAllByRole('button', { name: '重命名' })[0]);
    const renameDialog = screen.getByRole('dialog', { name: '重命名方案' });
    fireEvent.change(within(renameDialog).getByLabelText('方案名称'), {
      target: { value: '道馆方案' },
    });
    fireEvent.click(within(renameDialog).getByRole('button', { name: '保存名称' }));
    expect(readPresetsStore().presets.some((item) => item.name === '道馆方案')).toBe(true);

    expect(within(manager).queryByRole('button', { name: '切换使用' })).toBeNull();
    const inactiveRow = within(manager)
      .getAllByRole('listitem')
      .find((item) => item.getAttribute('data-active') !== 'true')!;
    fireEvent.click(inactiveRow);
    expect(bridge.invoke).not.toHaveBeenCalledWith('force_close_instance', expect.anything());

    fireEvent.click(within(manager).getAllByRole('button', { name: '置顶常用' })[0]);
    expect(readPresetsStore().presets.filter((item) => item.pinned).length).toBeGreaterThanOrEqual(
      2,
    );

    fireEvent.click(within(manager).getAllByRole('button', { name: '删除' })[0]);
    const confirm = screen.getByRole('alertdialog', { name: '删除多开方案？' });
    fireEvent.click(within(confirm).getByRole('button', { name: '确认' }));
    await waitFor(() => expect(readPresetsStore().presets).toHaveLength(2));
  });

  it('Bug 2 & 3：清空列数不使预览消失；改排列参数自动切回计划预览；拖动失败自动回滚', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'list_layout_monitors')
        return [
          {
            id: 'screen-main',
            primary: true,
            screen_left: 0,
            screen_top: 0,
            screen_width: 3840,
            screen_height: 2160,
            left: 0,
            top: 0,
            width: 3840,
            height: 2088,
          },
        ];
      if (command === 'instance_status') return { pid: 123, running: true };
      if (command === 'list_instance_geometries')
        return [
          {
            id: '11111111-1111-4111-8111-111111111111',
            monitor_id: 'screen-main',
            left: 100,
            top: 100,
            width: 644,
            height: 400,
            client_width: 640,
            client_height: 360,
            border_left: 2,
            border_right: 2,
            border_top: 2,
            border_bottom: 2,
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            monitor_id: 'screen-other',
            left: -1800,
            top: 0,
            width: 644,
            height: 400,
            client_width: 640,
            client_height: 360,
            border_left: 2,
            border_right: 2,
            border_top: 2,
            border_bottom: 2,
          },
        ];
      if (command === 'audio_status') return { error: null };
      if (command === 'move_instance') return Promise.reject('窗口内容超出目标工作区');
      return true;
    });
    try {
      render(<MultiLaunchPage />);
      const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
      const columnsInput = screen.getByLabelText('列数') as HTMLInputElement;
      fireEvent.change(columnsInput, { target: { value: '' } });
      expect(stage.querySelectorAll('button[data-tile-id]').length).toBeGreaterThan(0);
      fireEvent.blur(columnsInput);
      expect(columnsInput.value).toBe('2');

      fireEvent.click(screen.getByRole('radio', { name: '错落排列' }));
      expect((screen.getByLabelText('显示游戏实际位置') as HTMLInputElement).checked).toBe(false);
      await waitFor(() => expect(stage.querySelectorAll('[data-actual-window]')).toHaveLength(1));

      const workArea = stage.querySelector('[data-monitor-work-area="true"]')!;
      vi.spyOn(workArea, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 384,
        height: 208.8,
        right: 384,
        bottom: 208.8,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      const tile = stage.querySelector('button[data-tile-id]')!;
      Object.defineProperty(tile, 'setPointerCapture', { value: vi.fn() });
      fireEvent.pointerDown(tile, { clientX: 10, clientY: 10, pointerId: 1 });
      fireEvent.pointerMove(tile, { clientX: 60, clientY: 30, pointerId: 1 });
      fireEvent.pointerUp(tile, { clientX: 60, clientY: 30, pointerId: 1 });
      await waitFor(() =>
        expect((screen.getByRole('radio', { name: '错落排列' }) as HTMLInputElement).checked).toBe(
          true,
        ),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
