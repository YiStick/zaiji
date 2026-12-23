// @vitest-environment jsdom
/** @file 验证多开方案持久仓库、旧数据迁移、稳定窗口标识、排序、缩略图预览及设置校验。 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  computePresetMiniPreview,
  presetModeLabel,
  sortedPresets,
  summarizePresetRun,
} from '../src/features/multi-launch/presets';
import {
  createPreset,
  deletePreset,
  duplicatePreset,
  presetsStorageKey,
  readPresetsStore,
  readSharedGameRoot,
  renamePreset,
  selectPreset,
  togglePresetPinned,
  writeSharedGameRoot,
} from '../src/features/multi-launch/services/preset-store';
import { storageKey } from '../src/features/multi-launch/services/window-config';
import { validateClientSetting } from '../src/shared/preferences/client-settings-schema';

beforeEach(() => {
  localStorage.clear();
});

describe('多开方案仓库与旧配置迁移', () => {
  it('无方案记录时从旧版单套配置无损迁移为默认方案', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        root: 'E:\\游戏',
        profiles: [{ id, selected: true, title: '主号', width: 1280, height: 720, x: 0, y: 0 }],
      }),
    );
    localStorage.setItem(
      'pinganchong-multi-layout-v1',
      JSON.stringify({ mode: 'cascade', columns: 3, gap: 12, margin: 16 }),
    );
    localStorage.setItem('pinganchong-layout-monitor', '\\\\.\\DISPLAY2');

    const store = readPresetsStore();
    expect(store.presets).toHaveLength(1);
    expect(store.presets[0]).toMatchObject({
      name: '默认方案',
      pinned: true,
      monitorId: '\\\\.\\DISPLAY2',
      layout: { mode: 'cascade', columns: 3, gap: 12, margin: 16 },
    });
    expect(store.presets[0].profiles[0].id).toBe(id);
    expect(readSharedGameRoot()).toBe('E:\\游戏');
  });

  it('新建、另存为保留稳定窗口标识、重命名、置顶、删除保护与共享根目录', () => {
    const initial = readPresetsStore();
    expect(initial.presets[0].profiles).toHaveLength(2);
    expect(
      initial.presets[0].profiles.every((item) => item.width === 1280 && item.height === 720),
    ).toBe(true);

    writeSharedGameRoot('D:\\Onmyoji');
    const created = createPreset({ name: '魂土三开', description: '双输出+司机', windowCount: 3 });
    expect(created.profiles).toHaveLength(3);
    expect(created.profiles.every((item) => item.width === 1280 && item.height === 720)).toBe(true);
    expect(readPresetsStore().activeId).toBe(created.id);

    const copied = duplicatePreset(created.id, '超鬼王三开', '新场景备注');
    expect(copied).not.toBeNull();
    expect(copied!.description).toBe('新场景备注');
    expect(copied!.profiles.map((item) => item.id)).toEqual(
      created.profiles.map((item) => item.id),
    );
    expect(readSharedGameRoot()).toBe('D:\\Onmyoji');

    renamePreset(copied!.id, '超鬼王冲榜', '三开拉满');
    togglePresetPinned(copied!.id);
    const ordered = sortedPresets(readPresetsStore().presets);
    expect(ordered[0].pinned).toBe(true);
    expect(
      ordered.some((item) => item.name === '超鬼王冲榜' && item.description === '三开拉满'),
    ).toBe(true);

    selectPreset('preset-default');
    expect(deletePreset(copied!.id)).toBe(true);
    expect(deletePreset(created.id)).toBe(true);
    expect(deletePreset('preset-default')).toBe(false);
    expect(readPresetsStore().presets).toHaveLength(1);
  });

  it('计算迷你排列缩略图、离线屏状态与运行汇总', () => {
    const preset = createPreset({ name: '双开预览', windowCount: 2, width: 960, height: 540 });
    const monitor = {
      id: 'screen-1',
      primary: true,
      screen_left: 0,
      screen_top: 0,
      screen_width: 1920,
      screen_height: 1080,
      left: 0,
      top: 0,
      width: 1920,
      height: 1040,
    };
    const preview = computePresetMiniPreview({ ...preset, monitorId: 'screen-1' }, [], [monitor]);
    expect(preview.monitorOffline).toBe(false);
    expect(preview.hasOverflow).toBe(false);
    expect(preview.rects).toHaveLength(2);
    expect(presetModeLabel('grid')).toBe('整齐网格');
    expect(presetModeLabel('cascade')).toBe('错落排列');
    expect(presetModeLabel('custom')).toBe('自定义坐标');

    const offline = computePresetMiniPreview({ ...preset, monitorId: 'missing' }, [], [monitor]);
    expect(offline.monitorOffline).toBe(true);

    const summary = summarizePresetRun(preset, {
      [preset.profiles[0].id]: { pid: 101, running: true },
      [preset.profiles[1].id]: { pid: null, running: false },
    });
    expect(summary).toMatchObject({
      total: 2,
      selected: 2,
      running: 1,
      startable: 1,
      status: 'partial',
    });
  });

  it('新用户无配置时只读获取默认方案不静默写入 zaiji-multi-presets-v1', () => {
    const store = readPresetsStore();
    expect(store.presets).toHaveLength(1);
    expect(localStorage.getItem(presetsStorageKey)).toBeNull();
  });

  it('新设置键与旧排列键校验拦截非法值并放行合法结构', () => {
    const preset = createPreset({ name: '校验样本', windowCount: 1 });
    expect(() =>
      validateClientSetting(presetsStorageKey, localStorage.getItem(presetsStorageKey) ?? ''),
    ).not.toThrow();
    expect(() =>
      validateClientSetting(
        presetsStorageKey,
        JSON.stringify({ version: 1, activeId: 'missing', presets: [preset] }),
      ),
    ).toThrow();
    expect(() => validateClientSetting('zaiji-startup-page-v1', 'workbench')).not.toThrow();
    expect(() => validateClientSetting('zaiji-startup-page-v1', 'invalid-page')).toThrow();
    expect(() =>
      validateClientSetting(
        'pinganchong-multi-layout-v1',
        JSON.stringify({ mode: 'bad', columns: 2, gap: 0, margin: 0 }),
      ),
    ).toThrow();
    expect(() =>
      validateClientSetting(
        'pinganchong-multi-layout-v1',
        JSON.stringify({ mode: 'grid', columns: 2, gap: 0, margin: 501 }),
      ),
    ).toThrow();
  });
});
