// @vitest-environment jsdom
/** @file 验证 v2 三档内置方案、紧凑增量持久化体积控制、平安志 529 条无截断导入、旧版 v1 迁移与 useSoulRulePresets。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSoulRulePresets } from '../src/features/soul-discard/hooks/useSoulRulePresets';
import {
  createBuiltinRulePresets,
  createEmptyRuleGroup,
} from '../src/features/soul-discard/model/rule-preset-builtins';
import {
  exportRulePresetJson,
  parseImportedRulePreset,
} from '../src/features/soul-discard/model/rule-preset-json';
import {
  DEFAULT_RULE_PRESET_ID,
  SOUL_ALL_SET_GROUPS,
  SOUL_RULE_PRESETS_KEY,
} from '../src/features/soul-discard/model/rule-preset-types';
import {
  loadSoulRulePresetsStore,
  saveSoulRulePresetsStore,
  serializeRulePresetsStore,
} from '../src/features/soul-discard/services/rule-presets-storage';
import { catalogRuleGroupCount } from '../src/features/soul-discard/model/soul-set-catalog-rules';
import { validateClientSetting } from '../src/shared/preferences/client-settings-schema';

describe('v2 御魂规则方案：三档练度、紧凑存储、529 条无截断导入与平滑迁移', () => {
  beforeEach(() => localStorage.clear());

  it('覆盖 78 套御魂目录（57/13/8）与高/中/低 3 档，紧凑落盘体积远低于 256KB', async () => {
    expect([
      SOUL_ALL_SET_GROUPS.ordinary.length,
      SOUL_ALL_SET_GROUPS.boss.length,
      SOUL_ALL_SET_GROUPS.assist.length,
    ]).toEqual([57, 13, 8]);
    expect(createBuiltinRulePresets().map((p) => p.id)).toEqual([
      'high-strict',
      'medium-balanced',
      'low-novice',
    ]);

    const store = loadSoulRulePresetsStore();
    expect(store.activeId).toBe(DEFAULT_RULE_PRESET_ID);
    const toggled = {
      ...store,
      presets: store.presets.map((p) =>
        p.id === 'medium-balanced'
          ? { ...p, groups: p.groups.map((g, i) => (i === 0 ? { ...g, enabled: false } : g)) }
          : p,
      ),
    };
    const serialized = JSON.stringify(serializeRulePresetsStore(toggled));
    expect(new TextEncoder().encode(serialized).length).toBeLessThan(15000);
    expect(() => validateClientSetting(SOUL_RULE_PRESETS_KEY, serialized)).not.toThrow();

    await saveSoulRulePresetsStore(toggled);
    const mid = loadSoulRulePresetsStore().presets.find((p) => p.id === 'medium-balanced')!;
    expect(mid.groups.length).toBe(catalogRuleGroupCount());
    expect([mid.groups[0]?.enabled, mid.groups[1]?.enabled]).toEqual([false, true]);
  });

  it('支持崽记 v2 JSON 往返与平安志 529 条完整无截断导入，拒绝非法 JSON', () => {
    const medium = createBuiltinRulePresets()[1]!;
    const preview = parseImportedRulePreset(exportRulePresetJson(medium));
    expect(preview.sourceFormat).toBe('zaiji-soul-rule-preset');
    expect(preview.summary.groupCount).toBe(medium.groups.length);
    expect(preview.preset.builtin).toBe(false);

    const rawPaz = readFileSync(
      join(process.cwd(), 'references/community-soul-guides/2026-11-07/pinganzhi-effective.json'),
      'utf8',
    );
    const pazPreview = parseImportedRulePreset(rawPaz);
    expect(pazPreview.sourceFormat).toBe('yys-rule-preset');
    expect([pazPreview.summary.groupCount, pazPreview.summary.setCount]).toEqual([529, 70]);
    expect(pazPreview.summary.warnings).toEqual([]);

    expect(() => parseImportedRulePreset('{bad')).toThrow('JSON 语法无效');
    expect(() => parseImportedRulePreset(JSON.stringify({ format: 'unknown' }))).toThrow('不支持');
    expect(() =>
      parseImportedRulePreset(JSON.stringify({ format: 'yys-rule-preset', rules: [] })),
    ).toThrow('rules');
  });

  it('平滑迁移旧版 v1 方案库（novice-relaxed→low-novice、保留自定义）与旧评分配置', () => {
    const ext = {
      minSpeed: 15,
      true17Speed: true,
      protectHeadTail: true,
      minSingleAttrUpgrades: 4,
    };
    const tiers = { discardBelow: 6, observeBelow: 7, keepFrom: 7, excellentFrom: 8 };
    const legacyV1 = {
      version: 1,
      activeId: 'novice-relaxed',
      presets: [
        {
          id: 'novice-relaxed',
          name: '新手过渡',
          description: '旧内置',
          builtin: true,
          updatedAt: '2026-11-27T00:00:00.000Z',
          tiers,
          extremeProtection: ext,
          crippledPolicy: {
            legs2RequireFullCore: false,
            legs3MaxWasted: 2,
            legs4MinEffectiveUpgrades: 1,
          },
          groups: [createEmptyRuleGroup('old-g1')],
        },
        {
          id: 'my-custom',
          name: '我的斗技方案',
          description: '自定义',
          builtin: false,
          updatedAt: '2026-11-27T00:00:00.000Z',
          tiers,
          extremeProtection: ext,
          crippledPolicy: {
            legs2RequireFullCore: true,
            legs3MaxWasted: 0,
            legs4MinEffectiveUpgrades: 3,
          },
          groups: [createEmptyRuleGroup('custom-g1')],
        },
      ],
    };
    localStorage.setItem(SOUL_RULE_PRESETS_KEY, JSON.stringify(legacyV1));
    const migrated = loadSoulRulePresetsStore();
    expect([migrated.version, migrated.activeId]).toEqual([2, 'low-novice']);
    expect(migrated.presets.map((p) => p.id)).toEqual([
      'high-strict',
      'medium-balanced',
      'low-novice',
      'my-custom',
    ]);
    expect(migrated.presets.find((p) => p.id === 'my-custom')?.upgradePolicy.allow3Legs).toBe(
      'never',
    );

    localStorage.clear();
    localStorage.setItem(
      'zaiji-soul-scoring-v1',
      JSON.stringify({
        version: 1,
        name: '我的旧配置',
        singleKeep: 5,
        pairKeep: 6,
        multiKeep: 7,
        suggestWasted: true,
        suggestReplaced: true,
        overrides: {},
      }),
    );
    expect(loadSoulRulePresetsStore().presets.some((p) => p.id === 'migrated-legacy-v1')).toBe(
      true,
    );
  });

  it('useSoulRulePresets 支持切换、复制新建、重命名、规则组增删、恢复默认、删除与 JSON 提交', async () => {
    const { result } = renderHook(() => useSoulRulePresets());
    expect(result.current.activeId).toBe('medium-balanced');
    await act(async () => {
      expect(await result.current.selectPreset('high-strict')).toBe(true);
    });
    let customId = '';
    let dupId = '';
    await act(async () => {
      customId = (await result.current.createPreset('斗技专用'))?.id ?? '';
      dupId = (await result.current.duplicatePreset(customId))?.id ?? '';
      expect(await result.current.renamePreset(customId, '斗技一速专用')).toBe(true);
      expect(
        await result.current.upsertGroup(customId, createEmptyRuleGroup('g-extra', ['招财猫'])),
      ).toBe(true);
      expect(
        await result.current.savePreset({ ...result.current.activePreset, description: '已更新' }),
      ).toBe(true);
      expect(await result.current.deleteGroup(customId, 'g-extra')).toBe(true);
      expect(await result.current.resetBuiltinPreset('medium-balanced')).toBe(true);
      expect(await result.current.deletePreset('medium-balanced')).toBe(false);
    });
    const preview = result.current.previewImportJson(result.current.exportPresetJson(customId));
    await act(async () => {
      expect((await result.current.commitImportPreset(preview.preset, false))?.id).toBe(
        preview.preset.id,
      );
      expect(await result.current.deletePreset(customId)).toBe(true);
      expect(await result.current.deletePreset(dupId)).toBe(true);
      result.current.dismissError();
    });
    expect(result.current.presets.some((p) => p.id === customId)).toBe(false);
    localStorage.setItem(SOUL_RULE_PRESETS_KEY, '{corrupted');
    expect(renderHook(() => useSoulRulePresets()).result.current.error).toContain('格式异常');
  });
});
