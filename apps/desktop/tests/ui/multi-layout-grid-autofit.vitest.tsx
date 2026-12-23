/** @file 验证自适应网格模式在多分辨率/多 DPI 下的标题栏扣除、16:9 锁比、过小保护与原尺寸零篡改。 */
import { describe, expect, it } from 'vitest';
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';
import {
  estimateMonitorFrame,
  framedProfiles,
  ZERO_WINDOW_FRAME,
} from '../../src/features/multi-launch/model/window-frames';
import { previewWindows } from '../../src/features/multi-launch/model/window-preview';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';

/** 构造测试用窗口配置。 */
function makeProfile(id: string, width: number, height: number): WindowProfile {
  return { id, selected: true, title: id, width, height, x: 0, y: 0 };
}

/** 构造显示器描述。 */
function makeMonitor(overrides: Partial<LayoutMonitor>): LayoutMonitor {
  return {
    id: 'screen-autofit',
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

describe('自适应网格多屏多 DPI 边界核验', () => {
  it('按 4K 150% DPI 边框精确扣除，支持 16:9 锁比与铺满切换，且绝不改写原设定尺寸', () => {
    const monitor4k = makeMonitor({});
    const frame4k = estimateMonitorFrame(monitor4k);
    const raw = [makeProfile('a', 1136, 640), makeProfile('b', 1136, 640)];
    const profiles = framedProfiles(raw, {}, {}, frame4k);

    const locked = previewWindows(
      profiles,
      {
        mode: 'grid',
        columns: 2,
        gap: 0,
        margin: 0,
        gridStyle: 'autofit',
        alignX: 'center',
        alignY: 'center',
        keepAspect: true,
      },
      monitor4k,
    );
    const stretched = previewWindows(
      profiles,
      {
        mode: 'grid',
        columns: 2,
        gap: 0,
        margin: 0,
        gridStyle: 'autofit',
        alignX: 'center',
        alignY: 'center',
        keepAspect: false,
      },
      monitor4k,
    );
    expect(locked[0].clientWidth).toBe(1920);
    expect(locked[0].clientHeight).toBe(1080);
    expect(locked[0].cellTooSmall).toBe(false);
    expect(stretched[0].clientHeight).toBe(2088 - frame4k.extraHeight + frame4k.borderBottom);
    expect(raw[0].width).toBe(1136);
    expect(raw[0].height).toBe(640);

    // 4K 150% 对称 2px 透明边框 2×2 自适应铺满：行间仅共享 1 层透明边框（2px），底边藏出工作区且不压标题栏。
    const symFrame = {
      extraWidth: 4,
      extraHeight: 47,
      borderLeft: 2,
      borderRight: 2,
      borderTop: 2,
      borderBottom: 2,
    };
    const four = previewWindows(
      framedProfiles(
        ['a', 'b', 'c', 'd'].map((id) => makeProfile(id, 1136, 640)),
        {},
        {},
        symFrame,
      ),
      {
        mode: 'grid',
        columns: 2,
        gap: 0,
        margin: 0,
        gridStyle: 'autofit',
        alignX: 'start',
        alignY: 'start',
        keepAspect: false,
      },
      monitor4k,
    );
    expect([four[0].x, four[0].y]).toEqual([-2, 0]);
    expect([four[2].x, four[2].y]).toEqual([-2, 1044]);
    expect(four[0].y + four[0].height - four[2].y).toBe(2);
    expect(four[2].y + four[2].height).toBe(2088 + 2);
  });

  it('1080P 列数过多导致单格小于 320×200 时给出 cellTooSmall 提示并保底不崩溃', () => {
    const monitor1080 = makeMonitor({
      screen_width: 1920,
      screen_height: 1080,
      width: 1920,
      height: 1040,
    });
    const profiles = framedProfiles(
      Array.from({ length: 8 }, (_, idx) => makeProfile(`w-${idx}`, 640, 360)),
      {},
      {},
      ZERO_WINDOW_FRAME,
    );
    const result = previewWindows(
      profiles,
      {
        mode: 'grid',
        columns: 8,
        gap: 0,
        margin: 0,
        gridStyle: 'autofit',
        alignX: 'center',
        alignY: 'center',
        keepAspect: true,
      },
      monitor1080,
    );
    expect(result[0].cellTooSmall).toBe(true);
    expect(result[0].clientWidth).toBeGreaterThanOrEqual(320);
  });
});
