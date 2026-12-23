/** @file 验证多显示器选择与预览拖动触发实际窗口移动。 */
import { startupLayoutResult } from '../helpers/startup-layout-result';
import { startupOutcome } from '../helpers/startup-outcome';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MultiLaunchPage } from '../../src/features/multi-launch/MultiLaunchPage';
import { initializeLayout } from './multi-layout-fixture';
import { instanceReadinessFixture } from '../helpers/instance-readiness';
import { getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** 桌面桥接模拟，提供位于主屏左侧的副屏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args?: unknown) =>
    command === 'list_multi_accounts' ? Promise.resolve([]) : bridge.invoke(command, args),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 只对历史协议回归替换配置入口，标准启动另有真实页面集成验证。 */
vi.mock(
  '../../src/features/multi-launch/services/launch-experiments',
  async () => import('../helpers/legacy-launch-experiments'),
);

/** 获取排列勾选窗口按钮。@returns 按钮元素。 */
const arrangeButton = () =>
  screen.getByRole('button', { name: '排列勾选窗口' }) as HTMLButtonElement;

describe('多显示器窗口排列', () => {
  beforeEach(() => initializeLayout(bridge));

  it('选择副屏后，排列命令传入该显示器及设置', async () => {
    render(<MultiLaunchPage />);
    await waitFor(() => expect(getChoiceTrigger('目标显示器').textContent).toContain('1 · 主屏'));
    selectChoiceOption('目标显示器', /2 · 1920×1080/);
    fireEvent.change(screen.getByLabelText('窗口间距（像素）'), { target: { value: '20' } });
    await waitFor(() => expect(arrangeButton().disabled).toBe(false));
    fireEvent.click(arrangeButton());
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith(
        'arrange_instances',
        expect.objectContaining({
          monitorId: 'screen-left',
          gap: 20,
          activeIds: [
            '11111111-1111-4111-8111-111111111111',
            '22222222-2222-4222-8222-222222222222',
          ],
        }),
      ),
    );
  });

  it('预览显示完整屏幕和任务栏占用的区域', async () => {
    render(<MultiLaunchPage />);
    const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
    expect(stage.getAttribute('data-screen-width')).toBe('3840');
    expect(stage.getAttribute('data-screen-height')).toBe('2160');
    expect(stage.getAttribute('data-has-reserved')).toBe('true');
    expect(stage.querySelector('[data-monitor-reserved="true"]')).toBeTruthy();
    expect(stage.querySelector('[data-taskbar-band="true"]')?.textContent).toContain('72px');
    expect(screen.getByText(/拖动窗口可预设位置/)).toBeTruthy();
  });

  it('任务栏位于左侧或顶部时按实际工作区偏移显示', async () => {
    bridge.invoke.mockImplementation((command: string) => {
      if (command === 'list_layout_monitors')
        return Promise.resolve([
          {
            id: 'screen-main',
            primary: true,
            screen_left: -1920,
            screen_top: -1080,
            screen_width: 1920,
            screen_height: 1080,
            left: -1880,
            top: -1040,
            width: 1880,
            height: 1040,
          },
        ]);
      if (command === 'instance_status') return Promise.resolve({ pid: null, running: false });
      if (command === 'audio_status') return Promise.resolve({ error: null });
      return Promise.resolve(true);
    });
    render(<MultiLaunchPage />);
    const stage = await screen.findByRole('region', { name: '显示器窗口排列预览' });
    const workArea = stage.querySelector('[data-monitor-work-area="true"]') as HTMLElement;
    expect(parseFloat(workArea.style.left)).toBeCloseTo((40 / 1920) * 100, 2);
    expect(parseFloat(workArea.style.top)).toBeCloseTo((40 / 1080) * 100, 2);
  });

  it('手动排列不重新设置游戏窗口尺寸', async () => {
    render(<MultiLaunchPage />);
    await waitFor(() => expect(arrangeButton().disabled).toBe(false));
    /** 页面轮询和排列都不应重新初始化既有窗口。 */
    expect(bridge.invoke).not.toHaveBeenCalledWith('resize_instance', expect.anything());
    bridge.invoke.mockClear();
    fireEvent.click(arrangeButton());
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('arrange_instances', expect.anything()),
    );
    expect(bridge.invoke).not.toHaveBeenCalledWith('resize_instance', expect.anything());
  });

  it('全部勾选进程创建后统一调整窗口并只排列一次', async () => {
    vi.useFakeTimers();
    localStorage.setItem(
      'pinganchong-launch-experiments-v1',
      JSON.stringify({ nativeCreation: false }),
    );
    try {
      /** started 记录测试中由崽记新启动的实例。 */
      const started = new Set<string>();
      bridge.invoke.mockImplementation(
        (
          command: string,
          args?: { id?: string; ids?: string[]; input?: { planVersion?: string } },
        ) => {
          if (command === 'list_instance_readiness')
            return Promise.resolve(instanceReadinessFixture(args?.ids, started));
          if (command === 'list_layout_monitors')
            return Promise.resolve([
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
            ]);
          if (command === 'launch_instance' && args?.id) {
            started.add(args.id);
            return Promise.resolve(123);
          }
          if (command === 'instance_status')
            return Promise.resolve({
              pid: args?.id && started.has(args.id) ? 123 : null,
              running: Boolean(args?.id && started.has(args.id)),
            });
          if (command === 'arrange_ready_instances')
            return Promise.resolve({
              ...startupLayoutResult([...started]),
              plan_version: args?.input?.planVersion,
            });
          if (command === 'initialize_instance')
            return Promise.resolve({
              ...startupOutcome(640, 360),
              plan_version: args?.input?.planVersion,
            });
          if (command === 'wait_instance_window')
            return Promise.resolve(Boolean(args?.id && started.has(args.id)));
          if (command === 'list_instance_geometries') return Promise.resolve([]);
          if (command === 'audio_status') return Promise.resolve({ error: null });
          return Promise.resolve(command === 'arrange_instances' ? started.size : true);
        },
      );
      render(<MultiLaunchPage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      fireEvent.click(screen.getByRole('button', { name: '启动勾选窗口' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      const requests = bridge.invoke.mock.calls.filter(
        (call) => call[0] === 'arrange_ready_instances',
      );
      expect(requests).toHaveLength(1);
      expect(requests[0][1].input.selectedIds).toEqual([
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ]);
      const commands = bridge.invoke.mock.calls.map((call) => call[0]);
      expect(commands.lastIndexOf('launch_instance')).toBeLessThan(
        commands.indexOf('initialize_instance'),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('保存的显示器断开时要求重新选择，避免误移到其他屏幕', async () => {
    localStorage.setItem('pinganchong-layout-monitor', 'screen-disconnected');
    render(<MultiLaunchPage />);
    await waitFor(() =>
      expect(getChoiceTrigger('目标显示器').textContent).toContain('原显示器已断开'),
    );
    expect(arrangeButton().disabled).toBe(true);
    selectChoiceOption('目标显示器', /2 · 1920×1080/);
    await waitFor(() => expect(arrangeButton().disabled).toBe(false));
  });
});
