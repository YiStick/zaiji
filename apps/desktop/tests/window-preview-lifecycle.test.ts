/** @file 回归自定义重叠排列在未启动、部分运行、全部运行和关闭后的预览一致性。 */
import { expect, it } from 'vitest';
import type { Geometry } from '../src/features/multi-launch/model/layout-types';
import { previewWindows } from '../src/features/multi-launch/model/window-preview';

/** 四窗自定义坐标包含纵向画面重叠，整个运行生命周期都应保留。 */
const windows = [
  [0, 1321],
  [1278, 1321],
  [2558, 1321],
  [2558, 601],
].map(([x, y], index) => ({
  id: String(index),
  selected: true,
  title: '',
  width: 1284,
  height: 767,
  x,
  y,
  borderLeft: 2,
  borderRight: 2,
  borderTop: 2,
  borderBottom: 2,
}));
/** 工作区原点模拟副屏；实测使用全局坐标，计划使用工作区内坐标。 */
const work = { id: 'screen', left: -3840, top: 80, width: 3840, height: 2088 };
const layout = { mode: 'custom' as const, columns: 3, gap: 0, margin: 0 };
/** 与原生公共排列夹具一致的修正结果，不通过前端实现生成预期。 */
const expected = [
  [-2, 1321],
  [1278, 1321],
  [2558, 1321],
  [2558, 601],
];
/** 实测表独立模拟游戏已接受的布局，不修改保存的旧坐标。 */
const actual: Record<string, Geometry> = Object.fromEntries(
  windows.map((window, index) => [
    window.id,
    {
      id: window.id,
      monitor_id: work.id,
      left: expected[index][0] + work.left,
      top: expected[index][1] + work.top,
      width: 1284,
      height: 767,
      client_width: 1280,
      client_height: 720,
      border_left: 2,
      border_right: 2,
      border_top: 2,
      border_bottom: 2,
    },
  ]),
);

it('默认实际视图在启动前、部分启动、全部启动和关闭后均保留自定义重叠', () => {
  /** measurements 模拟真实数据生命周期，不能依靠拖动先改写旧配置。 */
  for (const measurements of [{}, { '0': actual['0'] }, actual, {}]) {
    expect(
      previewWindows(windows, layout, work, measurements).map((item) => [item.x, item.y]),
    ).toEqual(expected);
  }
  expect(windows[3].y).toBe(601);
});

it('实测窗口保持真实位置，尚未运行的窗口仍采用接缝修正后的计划', () => {
  /** measured 模拟用户在系统中移动过的窗口，预览不能把它伪装成计划位置。 */
  const measured = { '0': { ...actual['0'], left: work.left + 100, top: work.top + 900 } };
  const result = previewWindows(windows, layout, work, measured);
  expect(result.map((item) => [item.x, item.y])).toEqual([[100, 900], ...expected.slice(1)]);
});
