/** @file 覆盖多开方案持久化、跨窗口设置只读解析与方案仓库中未命中的分支。 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  layoutStorageKey,
  monitorStorageKey,
  parseStoredPresets,
  presetsStorageKey,
  sanitizeLayout,
  syncLegacyMirror,
} from '../../src/features/multi-launch/services/preset-persistence';
import { parsePresetSettingsValues } from '../../src/features/multi-launch/services/preset-settings-reader';
import {
  commitPresetsStore,
  createPreset,
  duplicatePreset,
  readPresetsStore,
  renamePreset,
  updatePreset,
  writeSharedGameRoot,
} from '../../src/features/multi-launch/services/preset-store';
import {
  defaultHeight,
  defaultWidth,
  storageKey,
} from '../../src/features/multi-launch/services/window-config';

const uidA = '11111111-1111-4111-8111-111111111111';
const uidB = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  localStorage.clear();
});

describe('preset-persistence 分支覆盖', () => {
  it('覆盖 sanitizeLayout 与窗口字段全量异常回退、非法方案过滤与 activeId 兜底', () => {
    expect(sanitizeLayout({ mode: 'bad', columns: 1.5, gap: 'x', margin: Number.NaN })).toEqual({
      mode: 'grid',
      columns: 2,
      gap: 0,
      margin: 0,
    });

    localStorage.setItem(
      presetsStorageKey,
      JSON.stringify({
        version: 1,
        activeId: 'missing-id',
        presets: [
          null,
          { id: '   ', name: '空标识', profiles: [] },
          {
            id: 'p1',
            name: '魂土方案',
            description: '  备注信息  ',
            updatedAt: -5,
            monitorId: 123,
            layout: { mode: 'invalid', columns: null, gap: null, margin: null },
            profiles: [
              {
                id: uidA,
                title: 99,
                accountId: uidB,
                width: 10,
                height: 10,
                x: -99,
                y: -5,
              },
              {
                id: uidB,
                title: '正常窗',
                accountId: null,
                width: 960,
                height: 540,
                x: 10,
                y: 20,
              },
            ],
          },
        ],
      }),
    );

    const parsed = parseStoredPresets();
    expect(parsed.activeId).toBe('p1');
    expect(parsed.presets[0].description).toBe('备注信息');
    expect(parsed.presets[0].updatedAt).toBe(0);
    expect(parsed.presets[0].monitorId).toBe('');
    expect(parsed.presets[0].profiles[0]).toMatchObject({
      id: uidA,
      title: '',
      accountId: uidB,
      width: defaultWidth,
      height: defaultHeight,
      x: 0,
      y: 0,
    });
    expect(parsed.presets[0].profiles[1].accountId).toBeUndefined();

    syncLegacyMirror({ version: 1, activeId: 'nonexistent', presets: parsed.presets }, 'D:\\YYS');
    expect(localStorage.getItem(storageKey)).toContain('D:\\\\YYS');
  });
});

describe('preset-settings-reader 分支覆盖', () => {
  it('覆盖旧键损坏/缺省、monitorId 缺省、方案表非法版本/数组/空合法项与 accountId 字段', () => {
    const emptyLegacy = parsePresetSettingsValues({
      [storageKey]: '',
      [layoutStorageKey]: '',
      [monitorStorageKey]: 'MON-1',
    });
    expect(emptyLegacy.root).toBe('');
    expect(emptyLegacy.presets[0].monitorId).toBe('MON-1');

    const arrayLegacy = parsePresetSettingsValues({
      [storageKey]: '[]',
      [presetsStorageKey]: '[]',
    });
    expect(arrayLegacy.root).toBe('');
    expect(arrayLegacy.presets[0].id).toBe('preset-default');

    const badRootProfiles = parsePresetSettingsValues({
      [storageKey]: JSON.stringify({ root: 42, profiles: 'bad' }),
      [presetsStorageKey]: JSON.stringify({ version: 2, presets: [] }),
    });
    expect(badRootProfiles.root).toBe('');
    expect(badRootProfiles.presets[0].profiles).toEqual([]);

    const allDropped = parsePresetSettingsValues({
      [presetsStorageKey]: JSON.stringify({
        version: 1,
        presets: [{ id: '   ', name: 'x', profiles: [] }],
      }),
    });
    expect(allDropped.presets[0].id).toBe('preset-default');

    const validWithAccount = parsePresetSettingsValues({
      [presetsStorageKey]: JSON.stringify({
        version: 1,
        activeId: 'p2',
        presets: [
          {
            id: 'p2',
            name: '测试',
            monitorId: 999,
            profiles: [{ id: uidA, accountId: uidB, width: 960, height: 540, x: 0, y: 0 }],
          },
        ],
      }),
    });
    expect(validWithAccount.presets[0].monitorId).toBe('');
    expect(validWithAccount.presets[0].profiles[0].accountId).toBe(uidB);
  });
});

describe('preset-store 分支覆盖', () => {
  it('覆盖不存在方案更新空操作、20 套上限、副本默认名/备注与重命名保留备注分支', () => {
    const initial = readPresetsStore();
    updatePreset('not-found-id', (preset) => ({ ...preset, name: '无效' }));
    expect(readPresetsStore().presets[0].name).toBe(initial.presets[0].name);

    commitPresetsStore(initial);
    writeSharedGameRoot('E:\\Game');
    const created = createPreset({ name: '带备注', description: '原备注' });
    const copyDefault = duplicatePreset(created.id, '   ');
    expect(copyDefault?.name).toBe('带备注 副本');
    expect(copyDefault?.description).toBe('原备注');

    const copyCleared = duplicatePreset(created.id, '清空备注', '  ');
    expect(copyCleared?.description).toBeUndefined();

    renamePreset(created.id, '保留原备注');
    expect(readPresetsStore().presets.find((item) => item.id === created.id)?.description).toBe(
      '原备注',
    );

    while (readPresetsStore().presets.length < 20) {
      createPreset({ name: `方案-${readPresetsStore().presets.length + 1}` });
    }
    expect(() => createPreset({ name: '超限' })).toThrow('最多可保存 20 套多开方案。');
    expect(() => duplicatePreset(created.id)).toThrow('最多可保存 20 套多开方案。');
  });
});
