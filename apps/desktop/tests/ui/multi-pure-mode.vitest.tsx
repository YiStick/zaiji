// @vitest-environment jsdom
/** @file 验证「游戏纯享模式」设置交互、失败回滚、问号说明及跨组件即时同步。 */
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WindowLayout } from '../../src/features/multi-launch/components/WindowLayout';
import { WindowPreferences } from '../../src/features/multi-launch/components/WindowPreferences';
import { useWindowGeometries } from '../../src/features/multi-launch/hooks/useWindowGeometries';
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';
import { settingHelpCopy } from '../../src/features/multi-launch/model/setting-help-copy';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';
import { usePureMode } from '../../src/features/multi-launch/presets';
import { resetPureModeStore } from '../../src/features/multi-launch/services/pure-mode-store';

/** 拦截全部原生 Tauri 命令调用，隔离桌面窗口依赖。 */
const bridge = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

/** 1080p 测试显示器，携带 32px 常规标题栏估算。 */
const testMonitor: LayoutMonitor = {
  id: '\\\\.\\DISPLAY1',
  primary: true,
  screen_left: 0,
  screen_top: 0,
  screen_width: 1920,
  screen_height: 1080,
  left: 0,
  top: 0,
  width: 1920,
  height: 1040,
  estimated_frame: {
    extraWidth: 2,
    extraHeight: 32,
    borderLeft: 1,
    borderRight: 1,
    borderTop: 1,
    borderBottom: 1,
  },
};

/** 未启动双窗配置（两排 520 高度刚好铺满 1040 工作区），用于对比常规与纯享模式预览占位。 */
const sampleProfiles: WindowProfile[] = [
  { id: 'win-1', selected: true, title: '一号', width: 960, height: 520, x: 0, y: 0 },
  { id: 'win-2', selected: true, title: '二号', width: 960, height: 520, x: 0, y: 520 },
];

describe('游戏纯享模式 UI 与响应式同步', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPureModeStore(false);
    bridge.invoke.mockReset();
    bridge.invoke.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('非桌面端默认关闭且禁用，问号说明清晰强调配合崽记「窗口排列」布局', () => {
    render(<WindowPreferences fixedRatio highDpi onRatio={vi.fn()} onHighDpi={vi.fn()} active />);
    fireEvent.click(screen.getByRole('button', { name: '声音与画面设置' }));
    const dialog = within(screen.getByRole('dialog', { name: '声音与画面设置' }));
    const checkbox = dialog.getByRole('checkbox', { name: '游戏纯享模式' }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(checkbox.disabled).toBe(true);
    expect(dialog.getByText('打开崽记桌面端可开启游戏纯享模式。')).toBeTruthy();

    fireEvent.click(dialog.getByRole('button', { name: settingHelpCopy.pureMode.label }));
    const tooltipText = screen.getByRole('tooltip').textContent ?? '';
    expect(tooltipText).toContain('隐藏游戏窗口顶部标题栏与边框');
    expect(tooltipText).toContain('窗口排列');
    expect(tooltipText).toContain('Alt+F4');
  });

  it('桌面端默认未勾选，支持开关持久化及失败回滚与重试', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    let persisted = false;
    let shouldFail = false;
    bridge.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'configure_window_pure_mode') {
        if (args?.enabled === null) return persisted;
        if (shouldFail) throw new Error('测试模拟应用失败');
        persisted = Boolean(args?.enabled);
        return persisted;
      }
      if (command === 'configure_window_size_lock') return { locked: false, error: null };
      return { error: null };
    });

    render(<WindowPreferences fixedRatio highDpi onRatio={vi.fn()} onHighDpi={vi.fn()} active />);
    fireEvent.click(screen.getByRole('button', { name: '声音与画面设置' }));
    const dialog = within(screen.getByRole('dialog', { name: '声音与画面设置' }));
    const checkbox = dialog.getByRole('checkbox', { name: '游戏纯享模式' }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_window_pure_mode', { enabled: null }),
    );

    /** 失败时乐观状态回滚并显示错误与重试按钮。 */
    shouldFail = true;
    fireEvent.click(checkbox);
    await waitFor(() =>
      expect(dialog.getByRole('alert').textContent).toContain('测试模拟应用失败'),
    );
    expect(checkbox.checked).toBe(false);

    /** 点击重试后应用成功并保持勾选。 */
    shouldFail = false;
    fireEvent.click(dialog.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(checkbox.checked).toBe(true));
    expect(bridge.invoke).toHaveBeenCalledWith('configure_window_pure_mode', { enabled: true });
    expect(dialog.queryByRole('alert')).toBeNull();
  });

  it('切换纯享模式后立即触发几何重测，并同步切换 WindowLayout 零边框预览', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    let pureState = false;
    bridge.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'configure_window_pure_mode') {
        if (args?.enabled !== null) pureState = Boolean(args?.enabled);
        return pureState;
      }
      if (command === 'list_instance_geometries') {
        return [
          {
            id: 'win-1',
            monitor_id: testMonitor.id,
            left: 0,
            top: 0,
            width: pureState ? 960 : 962,
            height: pureState ? 520 : 552,
            client_width: 960,
            client_height: 520,
            border_left: pureState ? 0 : 1,
            border_right: pureState ? 0 : 1,
            border_top: pureState ? 0 : 1,
            border_bottom: pureState ? 0 : 1,
          },
        ];
      }
      return null;
    });

    const controller = {
      layout: { mode: 'grid' as const, columns: 1, gap: 0, margin: 0 },
      setLayout: vi.fn(),
      busy: false,
      message: '',
      arrange: vi.fn(async () => true),
      resize: vi.fn(async () => undefined),
      move: vi.fn(async () => ({ moved: false, positions: [] })),
      screens: {
        monitors: [testMonitor],
        monitor: testMonitor,
        monitorId: testMonitor.id,
        monitorError: '',
        setMonitorId: vi.fn(),
        refreshMonitors: vi.fn(async () => [testMonitor]),
      },
      geometryRevision: 0,
      startupTiming: { current: undefined },
      captureStartup: vi.fn(),
      arrangeReady: vi.fn(async () => true),
      startupPlacements: vi.fn(() => ({})),
    };
    const geometryHook = renderHook(() => useWindowGeometries([sampleProfiles[0]]));
    const pureHook = renderHook(() => usePureMode());
    const layoutView = render(
      <WindowLayout
        windows={[]}
        profiles={sampleProfiles}
        controller={controller as never}
        geometryState={{ geometries: {}, geometryError: '', frames: [] }}
        onPositions={vi.fn()}
      />,
    );

    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('list_instance_geometries', { ids: ['win-1'] }),
    );
    expect(geometryHook.result.current.geometries['win-1']?.height).toBe(552);
    /** 常规模式下双排 552×2-2=1102 超出 1040 工作区高度，预览提示超出范围。 */
    expect(layoutView.container.textContent).toContain('超出');

    await act(async () => {
      await pureHook.result.current.setPureMode(true);
    });
    await waitFor(() => expect(geometryHook.result.current.geometries['win-1']?.height).toBe(520));
    /** 纯享模式下零标题栏 520×2=1040 恰好铺满工作区，不再越界。 */
    expect(layoutView.container.textContent).not.toContain('超出');
  });
});
