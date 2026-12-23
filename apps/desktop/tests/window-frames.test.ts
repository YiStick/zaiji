/** @file 回归混合运行窗口的完整占位、关闭后恢复、尺寸修改和跨屏装饰隔离。 */
import { beforeEach, expect, it } from 'vitest';
import type { Geometry } from '../src/features/multi-launch/model/layout-types';
import { summarizeSizeDrift } from '../src/features/multi-launch/model/layout-view';
import {
  framedProfiles,
  isWindowGeometry,
  rememberWindowFrames,
  windowFrameHints,
} from '../src/features/multi-launch/model/window-frames';
import { previewWindows } from '../src/features/multi-launch/model/window-preview';
import type { WindowProfile } from '../src/features/multi-launch/model/window-types';
import {
  loadWindowFrames,
  saveWindowFrames,
} from '../src/features/multi-launch/services/window-frame-cache';

/** 复现截图的三列两排配置，客户区相同但部分窗口尚未运行。 */
const profiles: WindowProfile[] = Array.from({ length: 6 }, (_, index) => ({
  id: `window-${index}`,
  title: `窗口 ${index}`,
  selected: true,
  width: 1280,
  height: 720,
  x: (index % 3) * 1280 - 2,
  y: 500 + Math.floor(index / 3) * 763,
}));
/** 同机 150% 缩放的完整外框样本，顶部保留完整标题栏。 */
const measured: Geometry = {
  id: 'window-2',
  monitor_id: 'screen',
  left: 2558,
  top: 500,
  width: 1284,
  height: 767,
  client_width: 1280,
  client_height: 720,
  border_left: 2,
  border_right: 2,
  border_top: 2,
  border_bottom: 2,
};
/** 目标工作区与三列网格；零间距只共享细边框。 */
const work = { id: 'screen', width: 3840, height: 2088 };
const layout = { mode: 'grid' as const, columns: 3, gap: 0, margin: 0 };

beforeEach(() => localStorage.clear());

it('新加未运行窗口和运行窗口均使用完整外框，仍显示1280×720设定', () => {
  /** frames 是仅从第三窗测量的缓存；hints 补齐其余窗口；preview 是最终布局。 */
  const frames = rememberWindowFrames([], [measured]);
  const hints = windowFrameHints(profiles, frames, work.id);
  const preview = previewWindows(
    framedProfiles(profiles, hints, { [measured.id]: measured }),
    layout,
    work,
  );
  expect(preview.map((item) => [item.width, item.height])).toEqual(Array(6).fill([1284, 767]));
  expect(preview.map((item) => item.y)).toEqual([0, 0, 0, 765, 765, 765]);
  expect(preview[0]).toMatchObject({ clientWidth: 1280, clientHeight: 720 });
});

it('全部关闭及重新载入后保留外框，自定义右列接缝不因回退到内容区而产生空白', () => {
  saveWindowFrames(rememberWindowFrames([], [measured]));
  /** frames 模拟客户端重开后的恢复；preview 保留原自定义坐标和完整占位。 */
  const frames = loadWindowFrames();
  const preview = previewWindows(
    framedProfiles(profiles, windowFrameHints(profiles, frames, work.id), {}),
    { ...layout, mode: 'custom' },
    work,
  );
  expect(preview[2].height).toBe(767);
  expect(preview[5].y - (preview[2].y + preview[2].height)).toBe(-4);
  expect(frames[0]).not.toHaveProperty('left');
});

it('修改客户区只叠加装饰增量，运行窗口仍按当前实测大小显示', () => {
  /** changed 包含改过设定的窗口和仍在运行的窗口；hints 与 preview 分别为估算装饰和展示结果。 */
  const changed = [{ ...profiles[0], width: 960, height: 540 }, profiles[2]];
  const hints = windowFrameHints(changed, rememberWindowFrames([], [measured]), work.id);
  const preview = framedProfiles(changed, hints, { [measured.id]: { ...measured, height: 800 } });
  expect(preview[0]).toMatchObject({
    width: 964,
    height: 587,
    clientWidth: 960,
    clientHeight: 540,
  });
  expect(preview[1].height).toBe(800);
  expect(changed[0].height).toBe(540);
});

it('不同显示器的装饰不能跨屏套用，损坏测量不进入缓存', () => {
  /** frames 只应保留有效测量，不接受混入的非数值尺寸。 */
  const frames = rememberWindowFrames([], [measured, { ...measured, height: Number.NaN }]);
  expect(windowFrameHints(profiles, frames, 'other-screen')).toEqual({});
  expect(isWindowGeometry({ ...measured, width: '1284' })).toBe(false);
  expect(isWindowGeometry({ ...measured, client_width: 2000 })).toBe(false);
  expect(isWindowGeometry({ ...measured, border_left: undefined })).toBe(false);
  localStorage.setItem(
    'pinganchong-window-frames-v1',
    JSON.stringify([{ ...frames[0], extraWidth: -4 }]),
  );
  expect(loadWindowFrames()).toEqual([]);
  localStorage.setItem('pinganchong-window-frames-v1', '{');
  expect(loadWindowFrames()).toEqual([]);
});

it('最大化窗口不污染常规边框缓存、不撑爆计划预览且不误报尺寸偏差，实际视图仍如实展示', () => {
  /** zoomed 模拟 2560×1440 最大化态贴合工作区的零细边框实测。 */
  const zoomed: Geometry = {
    id: 'window-2',
    monitor_id: 'screen',
    left: 0,
    top: 0,
    width: 2560,
    height: 1390,
    client_width: 2560,
    client_height: 1352,
    border_left: 0,
    border_right: 0,
    border_top: 0,
    border_bottom: 0,
    maximized: true,
  };
  expect(isWindowGeometry(zoomed)).toBe(true);
  expect(isWindowGeometry({ ...zoomed, maximized: 'yes' })).toBe(false);

  /** 先记录常规外框，再混入最大化测量，原有装饰缓存必须保持不变。 */
  const normalFrames = rememberWindowFrames([], [measured]);
  const afterZoom = rememberWindowFrames(normalFrames, [zoomed]);
  expect(afterZoom).toEqual(normalFrames);

  /** 计划预览忽略最大化实测尺寸，使用设定尺寸与常规装饰；实际位置视图仍按实测矩形绘制。 */
  const hints = windowFrameHints(profiles, afterZoom, work.id);
  const plannedProfiles = framedProfiles(profiles, hints, { [zoomed.id]: zoomed });
  expect(plannedProfiles[2]).toMatchObject({ width: 1284, height: 767, borderLeft: 2 });
  const actualView = previewWindows(plannedProfiles, layout, work, { [zoomed.id]: zoomed });
  expect(actualView[2]).toMatchObject({ x: 0, y: 0, width: 2560, height: 1390, conflict: false });

  /** 最大化窗口不计入尺寸偏差提示，常规窗口的 1px 偏差仍正常提示。 */
  expect(summarizeSizeDrift([profiles[2]], { [zoomed.id]: zoomed })).toEqual({
    differenceCount: 0,
    correctableDrift: false,
  });
  expect(
    summarizeSizeDrift([profiles[2]], {
      [measured.id]: { ...measured, client_width: 1281, maximized: false },
    }),
  ).toEqual({ differenceCount: 1, correctableDrift: true });
});
