// @vitest-environment jsdom
/** @file 验证 v2 规则方案紧凑增量往返（修改/删除/新增组）与 schema 边界拒收。 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createBuiltinRulePresets,
  createEmptyRuleGroup,
} from '../src/features/soul-discard/model/rule-preset-builtins';
import {
  compactPresetForStorage,
  hydrateCompactPreset,
  serializeRulePresetsStore,
} from '../src/features/soul-discard/model/rule-preset-compact';
import { SOUL_RULE_PRESETS_KEY } from '../src/features/soul-discard/model/rule-preset-types';
import {
  loadSoulRulePresetsStore,
  saveSoulRulePresetsStore,
} from '../src/features/soul-discard/services/rule-presets-storage';
import { validateClientSetting } from '../src/shared/preferences/client-settings-schema';

describe('v2 规则方案紧凑增量与 Schema 边界校验', () => {
  beforeEach(() => localStorage.clear());

  it('支持修改/删除/新增规则组的紧凑增量往返及无模板完整方案往返', async () => {
    const store = loadSoulRulePresetsStore();
    const editedStore = {
      ...store,
      presets: store.presets.map((p) =>
        p.id === 'medium-balanced'
          ? {
              ...p,
              groups: [
                { ...p.groups[0]!, name: '自定义改名' },
                ...p.groups.slice(2),
                createEmptyRuleGroup('extra-custom', ['招财猫']),
              ],
            }
          : p,
      ),
    };
    await saveSoulRulePresetsStore(editedStore);
    const reMid = loadSoulRulePresetsStore().presets.find((p) => p.id === 'medium-balanced')!;
    expect(reMid.groups[0]?.name).toBe('自定义改名');
    expect(reMid.groups.some((g) => g.id === 'extra-custom')).toBe(true);
    expect(reMid.groups.length).toBe(store.presets[1]!.groups.length);

    const standalone = {
      ...createBuiltinRulePresets()[1]!,
      id: 'standalone-custom',
      builtin: false,
      baseBuiltinId: undefined,
      groups: [createEmptyRuleGroup('only-1', ['破势'])],
    };
    const round = hydrateCompactPreset(compactPresetForStorage(standalone));
    expect(round.groups.map((g) => g.id)).toEqual(['only-1']);
  });

  it('拒绝非法版本、重复编号、缺失 baseBuiltinId/groups、非法强化线与非法流派/层级', () => {
    const store = loadSoulRulePresetsStore();
    const compact = serializeRulePresetsStore(store);
    const p0 = compact.presets[0]!;
    const badPayloads = [
      { version: 3, activeId: 'a', presets: [] },
      { version: 2, activeId: 'missing', presets: compact.presets },
      { version: 2, activeId: p0.id, presets: [p0, p0] },
      { version: 2, activeId: 'x', presets: [{ ...p0, id: 'x', baseBuiltinId: undefined }] },
      { version: 2, activeId: 'x', presets: [{ ...p0, id: 'x', baseBuiltinId: 'bad-base' }] },
      {
        version: 2,
        activeId: 'x',
        presets: [
          {
            ...p0,
            id: 'x',
            upgradePolicy: { ...p0.upgradePolicy, minKeepUpgrades: 5, excellentUpgrades: 2 },
          },
        ],
      },
      {
        version: 2,
        activeId: 'x',
        presets: [
          {
            ...p0,
            id: 'x',
            overrideGroups: [{ ...createEmptyRuleGroup('bad-a'), archetype: 'A99' }],
          },
        ],
      },
      {
        version: 2,
        activeId: 'x',
        presets: [
          {
            ...p0,
            id: 'x',
            overrideGroups: [{ ...createEmptyRuleGroup('bad-t'), ruleTier: 'L9' }],
          },
        ],
      },
      { version: 2, activeId: 'x', presets: [{ ...p0, id: 'x', disabledGroupIds: [123] }] },
      { version: 2, activeId: 'x', presets: [{ ...p0, id: 'x', deletedGroupIds: [123] }] },
    ];
    for (const payload of badPayloads) {
      expect(() => validateClientSetting(SOUL_RULE_PRESETS_KEY, JSON.stringify(payload))).toThrow();
    }
  });
});
