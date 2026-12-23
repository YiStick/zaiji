// @vitest-environment jsdom
/** @file 回归工作台迷你排列预览对 4K 零留白贴边窗口不误报越界，真实越界仍准确提示。 */
import { beforeEach, describe, expect, it } from 'vitest';
import { computePresetMiniPreview } from '../src/features/multi-launch/presets';

beforeEach(() => {
  localStorage.clear();
});

describe('多开方案迷你缩略图贴边越界判定', () => {
  it('4K 七窗零留白贴边（含负左边框坐标 -2）不误报越界，真实超界仍标红', () => {
    const monitor = {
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
    const coords = [
      [-2, 1323],
      [1278, 1323],
      [2558, 1323],
      [2558, 560],
      [-2, 560],
      [1278, 560],
      [2558, 0],
    ];
    const preset = {
      id: 'preset-4k-7',
      name: '4K 七开',
      pinned: true,
      updatedAt: 1,
      monitorId: monitor.id,
      layout: { mode: 'custom' as const, columns: 3, gap: 0, margin: 0 },
      profiles: coords.map(([x, y], index) => ({
        id: `${index + 1}`.repeat(8) + '-1111-4111-8111-111111111111',
        selected: true,
        title: `窗口 ${index + 1}`,
        width: 1280,
        height: 720,
        x,
        y,
      })),
    };
    /** 无实测边框缓存时贴边 -2 亦不误报越界。 */
    const withoutCache = computePresetMiniPreview(preset, [], [monitor], []);
    expect(withoutCache.hasOverflow).toBe(false);
    expect(withoutCache.rects.every((item) => !item.overflow)).toBe(true);

    /** 存在本机实测边框缓存时自动读取缓存精确判定，同样不误报越界。 */
    localStorage.setItem(
      'pinganchong-window-frames-v1',
      JSON.stringify([
        {
          id: preset.profiles[0].id,
          monitorId: monitor.id,
          extraWidth: 4,
          extraHeight: 47,
          borderLeft: 2,
          borderRight: 2,
          borderTop: 2,
          borderBottom: 2,
        },
      ]),
    );
    const withAutoCache = computePresetMiniPreview(preset, [], [monitor]);
    expect(withAutoCache.hasOverflow).toBe(false);

    /** 真实超界（左越界 -12）仍准确标红。 */
    const realOverflow = computePresetMiniPreview(
      { ...preset, profiles: [{ ...preset.profiles[0], x: -12, y: 0 }] },
      [],
      [monitor],
    );
    expect(realOverflow.hasOverflow).toBe(true);
    expect(realOverflow.rects[0].overflow).toBe(true);
  });
});
