// @vitest-environment jsdom
/** @file 验证纯享模式零装饰缓存保护、工作台迷你预览、提前定位及排列提示协议。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Geometry, LayoutMonitor } from '../src/features/multi-launch/model/layout-types';
import type { MultiPreset } from '../src/features/multi-launch/model/preset-types';
import {
  rememberWindowFrames,
  ZERO_WINDOW_FRAME,
  type WindowFrame,
} from '../src/features/multi-launch/model/window-frames';
import type { WindowProfile } from '../src/features/multi-launch/model/window-types';
import { computePresetMiniPreview } from '../src/features/multi-launch/presets';
import { executePresetArrange } from '../src/features/multi-launch/services/preset-actions';
import { resetPureModeStore } from '../src/features/multi-launch/services/pure-mode-store';
import { completeStartupLayout } from '../src/features/multi-launch/services/startup-layout';
import { startupPlacements } from '../src/features/multi-launch/services/startup-placements';
import { saveWindowFrames } from '../src/features/multi-launch/services/window-frame-cache';
import { startupLayoutResult } from './helpers/startup-layout-result';

/** 拦截原生排列 IPC，用于校验发送给后端的零装饰提示。 */
const bridge = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

/** 4K 参考显示器，用于校验贴边容差与零装饰布局。 */
const monitor4k: LayoutMonitor = {
  id: '\\\\.\\DISPLAY1',
  primary: true,
  screen_left: 0,
  screen_top: 0,
  screen_width: 3840,
  screen_height: 2160,
  left: 0,
  top: 0,
  width: 3840,
  height: 2088,
};

/** 常规窗口装饰样本（150% 缩放，顶部标题栏与 2px 细边框）。 */
const normalFrame: WindowFrame = {
  id: 'w-1',
  monitorId: monitor4k.id,
  extraWidth: 4,
  extraHeight: 47,
  borderLeft: 2,
  borderRight: 2,
  borderTop: 2,
  borderBottom: 2,
};

/** 两窗基础配置，客户区 1280×720。 */
const baseProfiles: WindowProfile[] = [
  { id: 'w-1', selected: true, title: '窗一', width: 1280, height: 720, x: 0, y: 0 },
  { id: 'w-2', selected: true, title: '窗二', width: 1280, height: 720, x: 1280, y: 0 },
];

describe('游戏纯享模式零装饰布局兼容', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPureModeStore(false);
    bridge.invoke.mockReset();
  });

  afterEach(() => {
    resetPureModeStore(false);
  });

  it('rememberWindowFrames 忽略纯享模式 (0, 0) 实测，绝不污染常规窗口装饰缓存', () => {
    /** pureGeometry 模拟纯享模式隐藏标题栏与边框后的实测几何。 */
    const pureGeometry: Geometry = {
      id: 'w-1',
      monitor_id: monitor4k.id,
      left: 0,
      top: 0,
      width: 1280,
      height: 720,
      client_width: 1280,
      client_height: 720,
      border_left: 0,
      border_right: 0,
      border_top: 0,
      border_bottom: 0,
    };
    expect(rememberWindowFrames([], [pureGeometry])).toEqual([]);
    expect(rememberWindowFrames([normalFrame], [pureGeometry])).toEqual([normalFrame]);
  });

  it('computePresetMiniPreview 在纯享模式下使用零标题栏与零容差，常规模式保持原估算', () => {
    saveWindowFrames([normalFrame]);
    const preset: MultiPreset = {
      id: 'preset-pure',
      name: '4K 测试',
      pinned: false,
      updatedAt: 1,
      monitorId: monitor4k.id,
      layout: { mode: 'custom', columns: 2, gap: 0, margin: 0 },
      profiles: [{ ...baseProfiles[0], x: -2, y: 0 }],
    };

    /** 常规模式：读取缓存外框 1284×767，贴边 x=-2 在 2px 细边框容差内不越界。 */
    const normalPreview = computePresetMiniPreview(preset, [], [monitor4k]);
    expect(normalPreview.rects[0]).toMatchObject({ width: 1284, height: 767, overflow: false });

    /** 纯享模式：自动跟随全局快照，使用 1280×720 零装饰且 fallbackBorder=0，x=-2 判定越界。 */
    resetPureModeStore(true);
    const pureOverflow = computePresetMiniPreview(preset, [], [monitor4k]);
    expect(pureOverflow.rects[0]).toMatchObject({ width: 1280, height: 720, overflow: true });

    const pureExact = computePresetMiniPreview(
      { ...preset, profiles: [{ ...baseProfiles[0], x: 0, y: 0 }] },
      [],
      [monitor4k],
    );
    expect(pureExact.rects[0]).toMatchObject({ width: 1280, height: 720, overflow: false });
  });

  it('startupPlacements 在纯享模式下无需历史缓存即可按零装饰提前定位', () => {
    const grid = { mode: 'grid' as const, columns: 2, gap: 0, margin: 0 };
    /** 常规模式无缓存时保守跳过提前定位。 */
    expect(startupPlacements(baseProfiles, grid, monitor4k, [], false)).toEqual({});

    /** 纯享模式即使无缓存或存在旧常规缓存，也一律按零装饰 1280×720 提前定位。 */
    const fromFresh = startupPlacements(baseProfiles, grid, monitor4k, [], true);
    expect(fromFresh['w-1']).toEqual({
      monitorId: monitor4k.id,
      x: 0,
      y: 0,
      width: 1280,
      height: 720,
    });
    expect(fromFresh['w-2']).toEqual({
      monitorId: monitor4k.id,
      x: 1280,
      y: 0,
      width: 1280,
      height: 720,
    });
    const ignoringStaleCache = startupPlacements(
      baseProfiles,
      grid,
      monitor4k,
      [normalFrame],
      true,
    );
    expect(ignoringStaleCache).toEqual(fromFresh);
  });

  it('completeStartupLayout 与 executePresetArrange 在纯享模式下向原生传递零装饰提示与零兜底', async () => {
    saveWindowFrames([normalFrame]);
    resetPureModeStore(true);
    bridge.invoke.mockResolvedValueOnce(startupLayoutResult(['w-1', 'w-2'], 2, monitor4k.id));

    await completeStartupLayout(
      baseProfiles,
      { mode: 'grid', columns: 2, gap: 0, margin: 0 },
      monitor4k,
    );
    expect(bridge.invoke).toHaveBeenCalledWith('arrange_ready_instances', {
      input: expect.objectContaining({
        fallbackHint: ZERO_WINDOW_FRAME,
        frameHints: {
          'w-1': expect.objectContaining(ZERO_WINDOW_FRAME),
          'w-2': expect.objectContaining(ZERO_WINDOW_FRAME),
        },
      }),
    });

    bridge.invoke.mockResolvedValueOnce(2);
    const arranged = await executePresetArrange(
      {
        id: 'p1',
        name: '纯享方案',
        pinned: false,
        updatedAt: 1,
        monitorId: monitor4k.id,
        layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
        profiles: baseProfiles,
      },
      {
        accounts: [],
        monitors: [monitor4k],
        states: {
          'w-1': { pid: 101, running: true },
          'w-2': { pid: 102, running: true },
        },
        sized: { current: {} },
        initializing: { current: new Set() },
        cancelBatch: { current: false },
        launching: {} as never,
        setStates: vi.fn(),
        setError: vi.fn(),
        setMessage: vi.fn(),
        setBusy: vi.fn(),
        refreshMonitors: vi.fn(async () => [monitor4k]),
      },
    );
    expect(arranged).toBe(true);
    expect(bridge.invoke).toHaveBeenLastCalledWith(
      'arrange_instances',
      expect.objectContaining({
        frameHints: {
          'w-1': expect.objectContaining(ZERO_WINDOW_FRAME),
          'w-2': expect.objectContaining(ZERO_WINDOW_FRAME),
        },
      }),
    );
  });
});
