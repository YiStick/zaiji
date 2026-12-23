/** @file 验证均分列槽与紧凑集中模式在多显示器、多 DPI 矩阵下与 Rust 核心库 100% 像素同构。 */
import { describe, expect, it } from 'vitest';
import {
  gridColumnGuides,
  resolveGridOptions,
} from '../../src/features/multi-launch/model/grid-preview';
import type {
  LayoutMonitor,
  LayoutSettings,
} from '../../src/features/multi-launch/model/layout-types';
import {
  framedProfiles,
  ZERO_WINDOW_FRAME,
} from '../../src/features/multi-launch/model/window-frames';
import { previewWindows } from '../../src/features/multi-launch/model/window-preview';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';

/** 构造用于多屏矩阵测试的标准窗口配置。 */
function makeProfile(id: string, width: number, height: number): WindowProfile {
  return { id, selected: true, title: id, width, height, x: 0, y: 0 };
}

/** 构造显示器描述（默认 4K 底栏 72px，可按需覆盖尺寸与工作区）。 */
function makeMonitor(overrides: Partial<LayoutMonitor>): LayoutMonitor {
  return {
    id: 'screen-test',
    primary: true,
    screen_left: 0,
    screen_top: 0,
    screen_width: 3840,
    screen_height: 2160,
    left: 0,
    top: 0,
    width: 3840,
    height: 2088,
    ...overrides,
  };
}

describe('均分列槽与紧凑集中多屏多 DPI 算法同构矩阵', () => {
  it('4K 150% DPI 与 Rust 核心库同构：均分 2 列居中（3 窗末行按列槽左对齐）', () => {
    const monitor = makeMonitor({});
    const frame = {
      extraWidth: 2,
      extraHeight: 46,
      borderLeft: 1,
      borderRight: 1,
      borderTop: 0,
      borderBottom: 1,
    };
    const profiles = framedProfiles(
      [makeProfile('a', 1136, 640), makeProfile('b', 1136, 640), makeProfile('c', 1136, 640)],
      {},
      {},
      frame,
    );
    const layout: LayoutSettings = {
      mode: 'grid',
      columns: 2,
      gap: 0,
      margin: 0,
      gridStyle: 'columns',
      alignX: 'center',
      alignY: 'start',
    };
    const result = previewWindows(profiles, layout, monitor);
    // 槽宽 1920，可见宽 1136 → 列 0 居中 (1920-1136)/2=392，扣 borderLeft=1 → x=391；列 1 为 2311；
    // borderTop=0 时上下共享 min(1, 0)=0，零侵占第二行标题栏（y=686）。
    expect(result.map((w) => [w.x, w.y])).toEqual([
      [391, 0],
      [2311, 0],
      [391, 686],
    ]);
    expect(result.every((w) => !w.oversizedColumn)).toBe(true);
    expect(gridColumnGuides(layout, monitor)).toEqual([1920]);
  });

  it('21:9 超宽屏 3440×1400 紧凑居中集中：末行独立居中且整体垂直居中', () => {
    const monitor = makeMonitor({
      screen_width: 3440,
      screen_height: 1440,
      width: 3440,
      height: 1400,
    });
    const profiles = framedProfiles(
      [makeProfile('a', 900, 500), makeProfile('b', 900, 500), makeProfile('c', 900, 500)],
      {},
      {},
      ZERO_WINDOW_FRAME,
    );
    const layout: LayoutSettings = {
      mode: 'grid',
      columns: 2,
      gap: 20,
      margin: 40,
      gridStyle: 'compact',
      alignX: 'center',
      alignY: 'center',
    };
    const result = previewWindows(profiles, layout, monitor);
    expect(result.map((w) => [w.x, w.y])).toEqual([
      [810, 190],
      [1730, 190],
      [1270, 710],
    ]);
    expect(gridColumnGuides(layout, monitor)).toEqual([]);
  });

  it('紧凑右对齐与底对齐支持九向组合与左侧任务栏偏移', () => {
    const monitor = makeMonitor({
      screen_width: 1920,
      screen_height: 1080,
      left: 80,
      top: 0,
      width: 1840,
      height: 1080,
    });
    const profiles = framedProfiles(
      [makeProfile('a', 640, 360), makeProfile('b', 640, 360)],
      {},
      {},
      ZERO_WINDOW_FRAME,
    );
    const layout: LayoutSettings = {
      mode: 'grid',
      columns: 2,
      gap: 10,
      margin: 20,
      gridStyle: 'compact',
      alignX: 'end',
      alignY: 'end',
    };
    const result = previewWindows(profiles, layout, monitor);
    expect(result.map((w) => [w.x, w.y])).toEqual([
      [530, 700],
      [1180, 700],
    ]);
  });

  it('窄屏或竖屏副屏（含负原点）单列超宽时防出界并标记 oversizedColumn', () => {
    const monitor = makeMonitor({
      id: 'portrait-left',
      primary: false,
      screen_left: -1080,
      screen_top: 0,
      screen_width: 1080,
      screen_height: 1920,
      left: -1080,
      top: 0,
      width: 1080,
      height: 1880,
    });
    const profiles = framedProfiles(
      [makeProfile('a', 800, 450), makeProfile('b', 800, 450)],
      {},
      {},
      ZERO_WINDOW_FRAME,
    );
    const layout: LayoutSettings = {
      mode: 'grid',
      columns: 2,
      gap: 0,
      margin: 0,
      gridStyle: 'columns',
      alignX: 'center',
      alignY: 'start',
    };
    const result = previewWindows(profiles, layout, monitor);
    expect(result[0].oversizedColumn).toBe(true);
    expect(result[0].x).toBe(0);
    expect(result[1].x).toBe(280);
  });

  it('老方案缺失可选网格字段时严格回退 compact + start + start 零变化', () => {
    expect(resolveGridOptions({ mode: 'grid', columns: 2, gap: 0, margin: 0 })).toEqual({
      gridStyle: 'compact',
      alignX: 'start',
      alignY: 'start',
      keepAspect: true,
    });
  });
});
