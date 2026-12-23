/** @file 覆盖窗口贴边、均衡吸附与布局预览模型中未命中的分支。 */
import { describe, expect, it } from 'vitest';
import type { PositionedWindow } from '../src/features/multi-launch/model/custom-window-positions';
import type { LayoutSettings } from '../src/features/multi-launch/model/layout-types';
import { fitHorizontalEdges } from '../src/features/multi-launch/model/window-edge-positions';
import { previewWindows } from '../src/features/multi-launch/model/window-preview';
import { balancedSnapX } from '../src/features/multi-launch/model/window-snap-balance';
import type { WindowProfile } from '../src/features/multi-launch/model/window-types';

/** 构造窗口配置测试样本。
 * @param id 窗口标识。
 * @param overrides 需覆盖的坐标或边框字段。
 * @returns 完整窗口配置对象。
 */
function makeProfile(id: string, overrides: Partial<WindowProfile> = {}): WindowProfile {
  return {
    id,
    title: id,
    width: 400,
    height: 300,
    x: 0,
    y: 0,
    selected: true,
    ...overrides,
  };
}

/** 带标识的定位窗口样本类型。 */
type LabeledPositionedWindow = PositionedWindow & { id: string };

/** 构造贴边计算的定位窗口样本。
 * @param id 窗口标识。
 * @param x 横坐标。
 * @param y 纵坐标。
 * @param width 窗口宽度。
 * @param height 窗口高度。
 * @param extra 可选边框覆盖。
 * @returns 定位窗口对象。
 */
function makePos(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  extra: Partial<PositionedWindow> = {},
): LabeledPositionedWindow {
  return { id, x, y, width, height, ...extra };
}

describe('window-edge-positions 分支覆盖', () => {
  it('覆盖无边框字段的零值回退、逆序邻窗配对与靠右贴齐', () => {
    const windows = [
      makePos('right', 600, 10, 400, 300),
      makePos('left', 200, 10, 400, 300),
      makePos('other-row', 200, 500, 400, 300),
      makePos('shifted-y', 600, 60, 400, 200),
    ];
    const fitted = fitHorizontalEdges(windows, { width: 1000 });
    expect(fitted.find((w) => w.id === 'left')?.x).toBe(200);
    expect(fitted.find((w) => w.id === 'right')?.x).toBe(600);
    expect(fitted.every((w) => !w.conflict)).toBe(true);
  });

  it('覆盖首尾触边但总宽超出工作区时的冲突标记与刻意叠放放行', () => {
    const borderedConflict = fitHorizontalEdges(
      [
        makePos('a', -8, 0, 520, 300, { borderLeft: 8, borderRight: 8 }),
        makePos('b', 496, 0, 520, 300, { borderLeft: 8, borderRight: 8 }),
      ],
      { width: 1000 },
    );
    expect(borderedConflict.every((w) => w.conflict === true)).toBe(true);

    const intentional = fitHorizontalEdges(
      [
        makePos('a', -8, 0, 524, 300, { borderLeft: 8, borderRight: 8 }),
        makePos('b', 492, 0, 524, 300, { borderLeft: 8, borderRight: 8 }),
      ],
      { width: 1000 },
    );
    expect(intentional.every((w) => !w.conflict)).toBe(true);
  });

  it('覆盖深度重叠提前保留坐标及无工作区原样返回', () => {
    const stacked = fitHorizontalEdges(
      [makePos('a', 0, 0, 400, 300), makePos('b', 380, 0, 400, 300)],
      { width: 1000 },
    );
    expect(stacked[0].x).toBe(0);
    expect(stacked[1].x).toBe(380);
    const noWork = fitHorizontalEdges([makePos('solo', 15, 20, 300, 200)]);
    expect(noWork[0].x).toBe(15);
  });
});

describe('window-snap-balance 分支覆盖', () => {
  it('覆盖多候选排序、无边框回退、超容拒绝与取整超阈值拒绝', () => {
    const multiSnap = balancedSnapX(
      { x: 402, y: 0, width: 400, height: 300 },
      [
        { x: 0, y: 0, width: 400, height: 300 },
        { x: -10, y: 0, width: 400, height: 300 },
        { x: 804, y: 0, width: 400, height: 300 },
        { x: 814, y: 0, width: 400, height: 300 },
      ],
      20,
    );
    expect(multiSnap).toBe(402);

    const overflow = balancedSnapX(
      { x: 400, y: 0, width: 410, height: 300 },
      [
        { x: 0, y: 0, width: 405, height: 300 },
        { x: 805, y: 0, width: 400, height: 300 },
      ],
      20,
    );
    expect(overflow).toBeUndefined();

    const roundedOut = balancedSnapX(
      { x: 0.4, y: 0, width: 100, height: 100 },
      [
        { x: -99.3, y: 0, width: 100, height: 100 },
        { x: 100.8, y: 0, width: 100, height: 100 },
      ],
      0.4,
    );
    expect(roundedOut).toBeUndefined();
  });
});

describe('window-preview 分支覆盖', () => {
  it('覆盖非法排列参数拦截与网格第二行缺省上边框', () => {
    const base: LayoutSettings = { mode: 'grid', columns: 2, gap: 0, margin: 0 };
    expect(previewWindows([makeProfile('a')], { ...base, gap: -1 })).toEqual([]);
    expect(previewWindows([makeProfile('a')], { ...base, columns: 0 })).toEqual([]);
    expect(previewWindows([makeProfile('a')], { ...base, margin: 501 })).toEqual([]);

    const grid = previewWindows(
      [makeProfile('a'), makeProfile('b'), makeProfile('c')],
      { mode: 'grid', columns: 2, gap: 8, margin: 0 },
      { width: 1200, height: 900 },
    );
    expect(grid).toHaveLength(3);
    expect(grid[2].y).toBe(308);
  });

  it('覆盖自定义钳制纵轴回退、角点脱困与停止退出分支', () => {
    const custom: LayoutSettings = { mode: 'custom', columns: 1, gap: 0, margin: 0 };
    const work = { width: 420, height: 320 };
    const clampedY = previewWindows(
      [makeProfile('a', { x: 0, y: 200 }), makeProfile('b', { x: 0, y: 200 })],
      custom,
      work,
    );
    expect(clampedY[1].y).toBe(0);

    const pinned = previewWindows(
      [
        makeProfile('a', { x: 100, y: 100 }),
        makeProfile('b', { x: 100, y: 100 }),
        makeProfile('c', { x: 100, y: 100 }),
      ],
      custom,
      { width: 400, height: 300 },
    );
    expect(pinned.every((w) => w.x === 0 && w.y === 0)).toBe(true);
  });

  it('覆盖层叠无工作区、换列归零及实测缺省工作区原点', () => {
    const cascade: LayoutSettings = { mode: 'cascade', columns: 1, gap: 0, margin: 0 };
    const unbounded = previewWindows([makeProfile('a'), makeProfile('b')], cascade);
    expect(unbounded[1].x).toBe(32);

    const wrapped = previewWindows(
      [
        makeProfile('a', { width: 350, height: 280 }),
        makeProfile('b', { width: 350, height: 280 }),
      ],
      cascade,
      { width: 370, height: 300 },
    );
    expect(wrapped[1].x).toBe(0);
    expect(wrapped[1].y).toBe(0);

    const actual = previewWindows([makeProfile('a')], cascade, undefined, {
      a: {
        id: 'a',
        left: 120,
        top: 80,
        width: 400,
        height: 300,
        client_width: 400,
        client_height: 300,
        border_left: 0,
        border_right: 0,
      },
    });
    expect(actual[0]).toMatchObject({ x: 120, y: 80, conflict: false });
  });
});
