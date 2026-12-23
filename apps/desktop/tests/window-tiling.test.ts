/** @file 使用前后端共用案例验证边框、标题栏、屏幕外沿和自定义重叠位置。 */
import { expect, it } from 'vitest';
import type { LayoutSettings } from '../src/features/multi-launch/model/layout-types';
import { snapWindow } from '../src/features/multi-launch/model/snap-window';
import { previewWindows } from '../src/features/multi-launch/model/window-preview';
import { startupPlacements } from '../src/features/multi-launch/services/startup-placements';
import { loadWindowConfig, storageKey } from '../src/features/multi-launch/services/window-config';
import cases from './fixtures/window-tiling.json';

it.each(cases)('$name', (sample) => {
  /** windows 中宽高为已测量的完整窗口，四边框不包含标题栏。 */
  const windows = sample.windows.map(
    ([width, height, x, y, borderLeft, borderTop, borderRight, borderBottom], index) => ({
      id: String(index),
      selected: true,
      title: '',
      width,
      height,
      x,
      y,
      borderLeft,
      borderTop,
      borderRight,
      borderBottom,
    }),
  );
  const result = previewWindows(
    windows,
    {
      mode: sample.mode as LayoutSettings['mode'],
      columns: sample.columns,
      gap: sample.gap,
      margin: sample.margin ?? 0,
    },
    { width: sample.work[2], height: sample.work[3] },
  );
  expect(result.map((item) => [item.x, item.y])).toEqual(sample.expected);
  expect(result.some((item) => item.conflict)).toBe(false);
  /** 空实测表是默认实际视图在启动前、全部关闭后的输入，也必须采用同一计划。 */
  expect(
    previewWindows(
      windows,
      {
        mode: sample.mode as LayoutSettings['mode'],
        columns: sample.columns,
        gap: sample.gap,
        margin: sample.margin ?? 0,
      },
      { width: sample.work[2], height: sample.work[3] },
      {},
    ),
  ).toEqual(result);
});

it('上下吸附包含标题栏，仅共享 1 层透明细边框保护下方标题栏顶边', () => {
  /** 游戏画面为720高，完整窗口767高，标题区域45高。 */
  const upper = {
    x: 0,
    y: 0,
    width: 1284,
    height: 767,
    borderLeft: 2,
    borderRight: 2,
    borderTop: 2,
    borderBottom: 2,
  };
  expect(snapWindow({ ...upper, y: 764 }, [upper], { width: 3840, height: 2088 }, 10, 10)).toEqual({
    x: -2,
    y: 765,
  });
  expect(
    snapWindow({ ...upper, x: 2559, y: 1322 }, [], { width: 3840, height: 2088 }, 10, 10),
  ).toEqual({ x: 2558, y: 1323 });
});

it('屏幕左边优先隐藏细边框，保存后仍保留负坐标', () => {
  /** x=0 的相邻窗口不能把目标重新吸回有边框的位置。 */
  const rect = { x: 0, y: 100, width: 1284, height: 767, borderLeft: 2, borderRight: 2 };
  expect(snapWindow(rect, [{ ...rect, y: 1000 }], { width: 3840, height: 2088 }, 10, 10).x).toBe(
    -2,
  );
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      root: 'E:\\游戏',
      profiles: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          selected: true,
          title: '',
          width: 1280,
          height: 720,
          x: -2,
          y: 100,
        },
      ],
    }),
  );
  expect(loadWindowConfig().profiles[0].x).toBe(-2);
  localStorage.removeItem(storageKey);
});

it('自定义重叠不因工作区无法平铺而标记冲突', () => {
  /** 两窗可在工作区内重叠，画面总高度超过屏幕不影响保存位置。 */
  const windows = [0, 1].map((index) => ({
    id: String(index),
    selected: true,
    title: '',
    width: 640,
    height: 400,
    x: 0,
    y: index * 320,
  }));
  const result = previewWindows(
    windows,
    { mode: 'custom', columns: 1, gap: 0, margin: 0 },
    { width: 640, height: 720 },
  );
  expect(result.map(({ x, y }) => [x, y])).toEqual([
    [0, 0],
    [0, 320],
  ]);
  expect(result.some((item) => item.conflict)).toBe(false);
});

it('七窗重叠布局仍生成全部提前定位，不回退游戏默认居中位置', () => {
  /** 仅复用不含账号信息的尺寸、坐标与边框案例。 */
  const sample = cases.find((item) => item.name === '七窗口自定义重叠布局保持保存位置');
  if (!sample) throw new Error('缺少七窗重叠案例');
  const profiles = sample.windows.map(([, , x, y], index) => ({
    id: String(index),
    selected: true,
    title: '',
    width: 1280,
    height: 720,
    x,
    y,
  }));
  /** 同屏装饰缓存与本次实测一致，允许所有窗口在尺寸确认期间定位。 */
  const frames = profiles.map(({ id }) => ({
    id,
    monitorId: 'target',
    extraWidth: 4,
    extraHeight: 47,
    borderLeft: 2,
    borderTop: 2,
    borderRight: 2,
    borderBottom: 2,
  }));
  const placements = startupPlacements(
    profiles,
    { mode: 'custom', columns: 2, gap: 0, margin: 0 },
    {
      id: 'target',
      primary: true,
      left: 0,
      top: 0,
      width: 3840,
      height: 2088,
      screen_left: 0,
      screen_top: 0,
      screen_width: 3840,
      screen_height: 2160,
    },
    frames,
  );
  expect(Object.values(placements).map(({ x, y }) => [x, y])).toEqual(sample.expected);
});
