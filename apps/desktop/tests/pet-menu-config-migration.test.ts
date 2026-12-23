/** @file 验证桌宠右键菜单老配置（6 项、8 项双多开、独立 gallery+switch）无损迁移与 schema 校验。 */
import { describe, expect, it } from 'vitest';
import {
  defaultPetMenuConfig,
  parsePetMenuConfig,
} from '../src/features/desktop-pet/model/pet-menu-config';
import { validatePetMenuConfigPayload } from '../src/shared/preferences/pet-settings-schema';

describe('桌宠右键菜单老配置无损迁移与 schema 兼容', () => {
  it('6 项老配置合并 gallery+switch 为「形象与模型」并补齐 multiLaunch/multiFront，损坏 JSON 回退默认', () => {
    const legacy6 = parsePetMenuConfig(
      JSON.stringify({
        version: 1,
        items: ['workbench', 'fengmo', 'gallery', 'switch', 'hide', 'quit'].map((id) => ({
          id,
          visible: true,
        })),
      }),
    );
    expect(legacy6.items.map((item) => item.id)).toEqual([
      'workbench',
      'fengmo',
      'switch',
      'multiLaunch',
      'multiFront',
      'hide',
      'quit',
    ]);
    expect(legacy6.items[2]).toEqual({ id: 'switch', label: '形象与模型', visible: true });

    const partial = parsePetMenuConfig(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'quit', label: '退出', visible: false },
          { id: 'quit', label: '重复项', visible: true },
        ],
      }),
    );
    expect(partial.items).toHaveLength(7);
    expect(partial.items.at(-1)).toEqual({ id: 'quit', label: '退出', visible: false });
    expect(parsePetMenuConfig('{invalid')).toEqual(defaultPetMenuConfig());
  });

  it('8 项旧双多开与 gallery+switch 无损合并，保留首次顺序、显隐并集与自定义文案，并自动补齐 multiFront', () => {
    const legacyPayload = {
      version: 1,
      items: [
        { id: 'multiLaunchClose', visible: false },
        { id: 'workbench', visible: true },
        { id: 'multiLaunchStart', visible: true },
        { id: 'fengmo', visible: true },
        { id: 'gallery', label: '模型管理 / 图鉴', visible: false },
        { id: 'switch', label: '切换已下载形象', visible: true },
        { id: 'hide', visible: true },
        { id: 'quit', visible: true },
      ],
    };
    expect(() => validatePetMenuConfigPayload(legacyPayload)).not.toThrow();
    const merged = parsePetMenuConfig(JSON.stringify(legacyPayload));
    expect(merged.items.map((item) => item.id)).toEqual([
      'multiLaunch',
      'multiFront',
      'workbench',
      'fengmo',
      'switch',
      'hide',
      'quit',
    ]);
    expect(merged.items[0]).toEqual({ id: 'multiLaunch', label: '一键启停多开', visible: true });
    expect(merged.items[4]).toEqual({ id: 'switch', label: '形象与模型', visible: true });

    const customLabelMerged = parsePetMenuConfig(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'gallery', label: '模型管理 / 图鉴', visible: false },
          { id: 'switch', label: '我的式神衣橱', visible: false },
          { id: 'multiLaunchStart', visible: false },
          { id: 'multiLaunchClose', visible: false },
        ],
      }),
    );
    expect(customLabelMerged.items.find((i) => i.id === 'switch')).toEqual({
      id: 'switch',
      label: '我的式神衣橱',
      visible: false,
    });
    expect(customLabelMerged.items.find((i) => i.id === 'multiLaunch')?.visible).toBe(false);
    expect(() =>
      validatePetMenuConfigPayload({
        version: 1,
        items: [
          { id: 'multiLaunch', visible: true },
          { id: 'multiLaunchStart', visible: true },
        ],
      }),
    ).toThrow('冲突的多开条目');
  });
});
