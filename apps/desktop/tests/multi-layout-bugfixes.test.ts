/** @file 回归前端排列与预览算法的七类边界修复（与 Rust 后端口径一致）。 */
import { describe, expect, it } from 'vitest';
import type { PositionedWindow } from '../src/features/multi-launch/model/custom-window-positions';
import { snapWindow } from '../src/features/multi-launch/model/snap-window';
import { fitHorizontalEdges } from '../src/features/multi-launch/model/window-edge-positions';
import {
  estimateMonitorFrame,
  framedProfiles,
} from '../src/features/multi-launch/model/window-frames';
import { previewWindows } from '../src/features/multi-launch/model/window-preview';
import { balancedSnapX } from '../src/features/multi-launch/model/window-snap-balance';
import type { WindowProfile } from '../src/features/multi-launch/model/window-types';

/** 构造测试用窗口样本。@param overrides 覆盖字段。@returns 窗口配置。 */
function makeWindow(overrides: Partial<WindowProfile> & { id: string }): WindowProfile {
  return {
    selected: true,
    title: overrides.id,
    width: 640,
    height: 360,
    x: 0,
    y: 0,
    borderLeft: 2,
    borderRight: 2,
    borderTop: 2,
    borderBottom: 2,
    ...overrides,
  };
}

describe('前端排列与预览算法 Bug 修复回归', () => {
  it('Bug 2：按 mode 校验参数，非当前模式的禁用字段不导致预览消失', () => {
    const windows = [makeWindow({ id: 'a' }), makeWindow({ id: 'b', x: 300, y: 120 })];
    expect(
      previewWindows(
        windows,
        { mode: 'cascade', columns: 0, gap: 0, margin: 0 },
        { width: 1920, height: 1040 },
      ),
    ).toHaveLength(2);
    expect(
      previewWindows(
        windows,
        { mode: 'custom', columns: 0, gap: 999, margin: 999 },
        { width: 1920, height: 1040 },
      ),
    ).toHaveLength(2);
    expect(
      previewWindows(
        windows,
        { mode: 'grid', columns: 0, gap: 0, margin: 0 },
        { width: 1920, height: 1040 },
      ),
    ).toEqual([]);
  });

  it('Bug 5：无装饰缓存的新屏按分辨率估算标题栏高度，避免预览漏算纵向占用', () => {
    const fhd = estimateMonitorFrame({ screen_width: 1920, screen_height: 1080 });
    const uhd = estimateMonitorFrame({ screen_width: 3840, screen_height: 2160 });
    expect(fhd.extraHeight).toBe(32);
    expect(uhd.extraHeight).toBe(48);
    expect(fhd.borderLeft).toBe(0);

    const profile = makeWindow({
      id: 'w1',
      width: 960,
      height: 500,
      borderLeft: 0,
      borderRight: 0,
    });
    const framed = framedProfiles([profile], {}, {}, fhd);
    expect(framed[0]).toMatchObject({
      width: 960,
      height: 532,
      clientWidth: 960,
      clientHeight: 500,
    });
  });

  it('Bug 6：满宽窗口拖动 maxX 不超过 -borderLeft，居中平衡吸附可均分余量间隙', () => {
    const fullWidth = {
      x: 10,
      y: 0,
      width: 1924,
      height: 760,
      borderLeft: 2,
      borderRight: 2,
      borderTop: 2,
      borderBottom: 2,
    };
    expect(snapWindow(fullWidth, [], { width: 1920, height: 1040 }, 20, 20).x).toBe(-2);

    /** 左右两窗之间比中间窗多出 2px 间隙，balancedSnapX 应均分至中点而不返回空。 */
    const left = { x: -2, y: 0, width: 644, height: 400, borderLeft: 2, borderRight: 2 };
    const right = { x: 1280, y: 0, width: 644, height: 400, borderLeft: 2, borderRight: 2 };
    const middle = { x: 639, y: 0, width: 644, height: 400, borderLeft: 2, borderRight: 2 };
    expect(balancedSnapX(middle, [left, right], 20)).toBe(639);
  });

  it('Bug 7：网格同行等高取较小底边，防止下一行侵入前窗客户区', () => {
    const windows = [
      makeWindow({ id: 'a', width: 600, height: 400, borderBottom: 0 }),
      makeWindow({ id: 'b', width: 600, height: 400, borderBottom: 4 }),
      makeWindow({ id: 'c', width: 600, height: 400, borderTop: 2, borderBottom: 2 }),
    ];
    const result = previewWindows(
      windows,
      { mode: 'grid', columns: 2, gap: 0, margin: 0 },
      { width: 1920, height: 1040 },
    );
    expect(result[2].y).toBe(400);
  });

  it('Bug 7：错落排列零留白首窗贴边，触底自动折列避免越界', () => {
    const windows = Array.from({ length: 10 }, (_, index) =>
      makeWindow({ id: `c${index}`, width: 1284, height: 767 }),
    );
    const work = { width: 1920, height: 1040 };
    const result = previewWindows(
      windows,
      { mode: 'cascade', columns: 1, gap: 0, margin: 0 },
      work,
    );
    expect(result[0]).toMatchObject({ x: -2, y: 0 });
    expect(result[9].y).toBe(0);
    expect(result[9].x).toBeGreaterThan(result[0].x);
    expect(result.every((item) => item.y + item.height <= work.height + item.borderBottom)).toBe(
      true,
    );
  });

  it('Bug 7：自定义贴边轻微重叠不误判冲突，切小屏钳制不堆叠且不推成非法负坐标', () => {
    const overlapRow = fitHorizontalEdges<PositionedWindow>(
      [
        {
          x: -2,
          y: 0,
          width: 965,
          height: 500,
          borderLeft: 2,
          borderRight: 2,
          borderTop: 2,
          borderBottom: 2,
        },
        {
          x: 957,
          y: 0,
          width: 965,
          height: 500,
          borderLeft: 2,
          borderRight: 2,
          borderTop: 2,
          borderBottom: 2,
        },
      ],
      { width: 1920 },
    );
    expect(overlapRow.some((item) => item.conflict)).toBe(false);

    /** 双轴同时超界时按与 Rust 一致的对角 32px 阶梯向内收缩，精确对齐 (x, y)。 */
    const smallScreen = previewWindows(
      [
        makeWindow({ id: 'w1', width: 1284, height: 767, x: 2558, y: 1200 }),
        makeWindow({ id: 'w2', width: 1284, height: 767, x: 2558, y: 1200 }),
      ],
      { mode: 'custom', columns: 2, gap: 0, margin: 0 },
      { width: 1920, height: 1040 },
    );
    expect([smallScreen[0].x, smallScreen[0].y]).toEqual([638, 275]);
    expect([smallScreen[1].x, smallScreen[1].y]).toEqual([606, 243]);
  });
});
