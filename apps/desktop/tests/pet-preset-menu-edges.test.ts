/** @file 验证 client-settings 多开方案解析与自适应单入口补充边界分支。 */
import { describe, expect, it } from 'vitest';
import {
  buildPetPresetMenuEntry,
  parsePresetSettingsFromClientSettings,
  parsePresetSettingsValues,
  type MultiPreset,
  type PetPresetMenuEntry,
} from '../src/features/multi-launch/presets';

const id1 = '11111111-1111-4111-8111-111111111111';
const id2 = '22222222-2222-4222-8222-222222222222';
const id3 = '33333333-3333-4333-8333-333333333333';

/** 提取子菜单文案数组。@param entry 菜单项。@returns 文案列表。 */
const subLabels = (entry: PetPresetMenuEntry): string[] =>
  entry.kind === 'submenu'
    ? entry.items.map((item) => (item.kind === 'divider' ? '---' : item.label))
    : [];

/** 构造方案样本。@param overrides 覆盖字段。@returns 方案对象。 */
function makePreset(overrides: Partial<MultiPreset> = {}): MultiPreset {
  return {
    id: 'preset-huntu',
    name: '魂土',
    pinned: true,
    updatedAt: 100,
    monitorId: '',
    layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
    profiles: [
      { id: id1, selected: true, title: '大号', width: 960, height: 540, x: 0, y: 0 },
      { id: id2, selected: true, title: '小号', width: 960, height: 540, x: 0, y: 0 },
    ],
    ...overrides,
  };
}

describe('桌宠多开自适应单入口补充边界与设置解析', () => {
  it('覆盖无目录且全未知、无勾选但其他方案运行、无目录且其他方案运行分支', () => {
    const featured = makePreset();
    const other = makePreset({
      id: 'preset-b',
      name: '斗技',
      pinned: false,
      profiles: [{ id: id3, selected: true, title: '甲', width: 960, height: 540, x: 0, y: 0 }],
    });

    const noRootUnknown = buildPetPresetMenuEntry({
      presets: [featured],
      states: {},
      rootConfigured: false,
      loading: false,
      isLaunchBusy: false,
      pendingAction: '',
    });
    expect(noRootUnknown).toMatchObject({ kind: 'submenu', label: '多开 · 魂土 (状态未知)' });
    expect(subLabels(noRootUnknown)).toEqual(['前往配置目录', '---', '尝试关闭运行中']);

    const noRootRunning = buildPetPresetMenuEntry({
      presets: [featured],
      states: { [id1]: { pid: 1, running: true }, [id2]: { pid: null, running: false } },
      rootConfigured: false,
      loading: false,
      isLaunchBusy: false,
      pendingAction: '',
    });
    expect(subLabels(noRootRunning)).toEqual(['前往配置目录', '---', '一键关闭运行中 (1个)']);

    const unknownRunning = buildPetPresetMenuEntry({
      presets: [featured],
      states: { [id1]: { pid: 1, running: true } },
      rootConfigured: true,
      loading: false,
      isLaunchBusy: false,
      pendingAction: '',
    });
    expect(unknownRunning).toMatchObject({ kind: 'submenu', label: '多开 · 魂土 (1/2 · 1未知)' });
    expect(subLabels(unknownRunning)).toEqual(['尝试补启未运行', '---', '尝试关闭运行中 (1个)']);

    const noRootOther = buildPetPresetMenuEntry({
      presets: [featured, other],
      states: {
        [id1]: { pid: null, running: false },
        [id2]: { pid: null, running: false },
        [id3]: { pid: 9, running: true },
      },
      rootConfigured: false,
      loading: false,
      isLaunchBusy: false,
      pendingAction: '',
    });
    expect(subLabels(noRootOther)).toEqual(['前往配置目录', '---', '一键关闭「斗技」(1个)']);

    const emptyFeatured = makePreset({
      profiles: featured.profiles.map((p) => ({ ...p, selected: false })),
    });
    const emptyWithOther = buildPetPresetMenuEntry({
      presets: [emptyFeatured, other],
      states: { [id3]: { pid: 9, running: true } },
      rootConfigured: true,
      loading: false,
      isLaunchBusy: false,
      pendingAction: '',
    });
    expect(subLabels(emptyWithOther)).toEqual(['前往勾选窗口', '---', '一键关闭「斗技」(1个)']);
  });

  it('解析新版多开方案与共享游戏根目录，并在旧版缺失方案键时自动兼容迁移', () => {
    const preset = makePreset();
    const parsed = parsePresetSettingsFromClientSettings({
      version: 1,
      values: {
        'pinganchong-multi-v1': JSON.stringify({ root: 'D:\\Onmyoji', profiles: preset.profiles }),
        'zaiji-multi-presets-v1': JSON.stringify({
          version: 1,
          activeId: 'preset-huntu',
          presets: [preset],
        }),
      },
    });
    expect(parsed).toMatchObject({ root: 'D:\\Onmyoji', activeId: 'preset-huntu' });

    const migrated = parsePresetSettingsValues({
      'pinganchong-multi-v1': JSON.stringify({ root: 'E:\\Game', profiles: preset.profiles }),
      'pinganchong-multi-layout-v1': JSON.stringify({
        mode: 'cascade',
        columns: 2,
        gap: 10,
        margin: 8,
      }),
    });
    expect(migrated.presets[0]).toMatchObject({ name: '默认方案' });
    expect(migrated.presets[0]?.layout.mode).toBe('cascade');
  });
});
