// @vitest-environment jsdom
/** @file 验证「保持游戏画面 16:9」IPC 迁移持久化、单窗规整及新屏预览标题栏估算。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WindowCardSettings } from '../../src/features/multi-launch/components/WindowCardSettings';
import { WindowPreferences } from '../../src/features/multi-launch/components/WindowPreferences';
import { useFixedRatio } from '../../src/features/multi-launch/hooks/useFixedRatio';
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';
import { settingHelpCopy } from '../../src/features/multi-launch/model/setting-help-copy';
import {
  estimateMonitorFrame,
  framedProfiles,
} from '../../src/features/multi-launch/model/window-frames';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';

/** 模拟桌面命令桥，拦截 16:9 开关与设置读取。 */
const bridge = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

/** 用于测试非 16:9 尺寸规整的示例窗口配置。 */
const non16x9Profile: WindowProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '测试窗口',
  width: 1280,
  height: 800,
  x: 0,
  y: 0,
};

describe('保持游戏画面 16:9 与新屏标题栏估算', () => {
  beforeEach(() => {
    localStorage.clear();
    bridge.invoke.mockReset();
    bridge.invoke.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('useFixedRatio 首次加载旧版 off 配置时迁移到后端，后续直接查询与切换', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    localStorage.setItem('pinganchong-multi-ratio', 'off');
    bridge.invoke.mockImplementation(async (command: string, args?: Record<string, unknown>) => {
      if (command === 'configure_window_aspect_16_9') {
        return args?.enabled === null ? false : Boolean(args?.enabled);
      }
      return null;
    });

    const first = renderHook(() => useFixedRatio());
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_window_aspect_16_9', {
        enabled: false,
      }),
    );
    expect(first.result.current.fixedRatio).toBe(false);

    act(() => {
      first.result.current.setFixedRatio(true);
    });
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_window_aspect_16_9', {
        enabled: true,
      }),
    );
    expect(first.result.current.fixedRatio).toBe(true);
    first.unmount();

    bridge.invoke.mockClear();
    bridge.invoke.mockResolvedValue(true);
    const second = renderHook(() => useFixedRatio());
    await waitFor(() =>
      expect(bridge.invoke).toHaveBeenCalledWith('configure_window_aspect_16_9', {
        enabled: null,
      }),
    );
    expect(second.result.current.fixedRatio).toBe(true);
  });

  it('WindowPreferences 显示「保持游戏画面 16:9」并在问号说明中明确最大化仍铺满工作区', () => {
    render(<WindowPreferences fixedRatio highDpi onRatio={vi.fn()} onHighDpi={vi.fn()} active />);
    fireEvent.click(screen.getByRole('button', { name: '声音与画面设置' }));
    const aspectCheckbox = screen.getByRole('checkbox', {
      name: '保持游戏画面 16:9',
    }) as HTMLInputElement;
    expect(aspectCheckbox.checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: settingHelpCopy.aspectRatio16x9.label }));
    expect(screen.getByRole('tooltip').textContent).toContain('最大化窗口仍会铺满整个屏幕工作区');
  });

  it('WindowCardSettings 开启 16:9 且点击调整窗口尺寸时先规整非 16:9 高度再触发调整', () => {
    const onUpdate = vi.fn();
    const onResize = vi.fn();
    const onDismiss = vi.fn();
    const accountController = {
      accounts: [],
      loaded: true,
      busy: false,
      error: '',
      message: '',
      identify: vi.fn(async () => true),
    };
    const { rerender } = render(
      <WindowCardSettings
        profile={non16x9Profile}
        index={0}
        title="测试窗口"
        running
        busy={false}
        resizing={false}
        fixedRatio
        custom={false}
        accountController={accountController}
        profiles={[non16x9Profile]}
        onSelect={vi.fn()}
        onUpdate={onUpdate}
        onStart={vi.fn()}
        onClose={vi.fn()}
        onResize={onResize}
        onRemove={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: settingHelpCopy.windowGeometry.label }));
    expect(screen.getByRole('tooltip').textContent).toContain('游戏实际内容画面像素');

    fireEvent.click(screen.getByRole('button', { name: '保存并调整窗口尺寸' }));
    expect(onUpdate).toHaveBeenCalledWith({ height: 720 });
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(onResize).toHaveBeenCalledWith({ width: 1280, height: 720 });

    onUpdate.mockClear();
    onResize.mockClear();
    rerender(
      <WindowCardSettings
        profile={non16x9Profile}
        index={0}
        title="测试窗口"
        running
        busy={false}
        resizing={false}
        fixedRatio={false}
        custom={false}
        accountController={accountController}
        profiles={[non16x9Profile]}
        onSelect={vi.fn()}
        onUpdate={onUpdate}
        onStart={vi.fn()}
        onClose={vi.fn()}
        onResize={onResize}
        onRemove={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '保存并调整窗口尺寸' }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(onResize).toHaveBeenCalledWith();
  });

  it('无缓存新屏预览优先使用后端提供的真实 DPI estimated_frame，与启动后外框高度一致', () => {
    /** monitor1080p150 模拟 1080p@150% 缩放显示器，后端实测估算标题栏与边框。 */
    const monitor1080p150: LayoutMonitor = {
      id: '\\\\.\\DISPLAY1',
      primary: true,
      screen_left: 0,
      screen_top: 0,
      screen_width: 1920,
      screen_height: 1080,
      left: 0,
      top: 0,
      width: 1920,
      height: 1020,
      dpi: 144,
      estimated_frame: {
        extraWidth: 4,
        extraHeight: 47,
        borderLeft: 2,
        borderRight: 2,
        borderTop: 2,
        borderBottom: 2,
      },
    };
    const fallback = estimateMonitorFrame(monitor1080p150);
    expect(fallback).toEqual(monitor1080p150.estimated_frame);

    const [preview] = framedProfiles(
      [{ ...non16x9Profile, width: 960, height: 540 }],
      {},
      {},
      fallback,
    );
    expect(preview.width).toBe(964);
    expect(preview.height).toBe(587);
    expect(preview.borderLeft).toBe(2);
    expect(preview.borderBottom).toBe(2);

    /** 缺失 estimated_frame 的旧夹具仍保持分辨率兜底估算。 */
    const legacyFallback = estimateMonitorFrame({ screen_width: 1920, screen_height: 1080 });
    expect(legacyFallback.extraHeight).toBe(32);
  });
});
