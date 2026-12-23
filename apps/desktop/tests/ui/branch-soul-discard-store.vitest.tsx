/** @file 补齐御魂规则方案库迁移、持久化容错与 useSoulRulePresets Hook 分支覆盖。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSoulRulePresets } from '../../src/features/soul-discard/hooks/useSoulRulePresets';
import { createBuiltinRulePresets } from '../../src/features/soul-discard/model/rule-preset-builtins';
import { SOUL_RULE_PRESETS_KEY } from '../../src/features/soul-discard/model/rule-preset-types';
import { defaultSoulScoringConfig } from '../../src/features/soul-discard/model/scoring-config';
import { loadSoulRulePresetsStore } from '../../src/features/soul-discard/services/rule-presets-storage';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rule-presets-storage 与 useSoulRulePresets 分支覆盖', () => {
  it('覆盖旧 scoring 未改动/损坏 JSON、v1 方案库平滑迁移与 Hook 全回退分支', async () => {
    localStorage.setItem('zaiji-soul-scoring-v1', JSON.stringify(defaultSoulScoringConfig()));
    expect(loadSoulRulePresetsStore().presets).toHaveLength(3);
    localStorage.setItem('zaiji-soul-scoring-v1', '{broken');
    expect(loadSoulRulePresetsStore().presets).toHaveLength(3);

    const def = createBuiltinRulePresets()[0];
    const v1Tiers = { discardBelow: 3, observeBelow: 4, keepFrom: 5, excellentFrom: 7 };
    const v1Crippled = {
      legs2RequireFullCore: true,
      legs3MaxWasted: 1,
      legs4MinEffectiveUpgrades: 3,
    };
    localStorage.setItem(
      SOUL_RULE_PRESETS_KEY,
      JSON.stringify({
        version: 1,
        activeId: 'shu-70-baseline',
        presets: [
          {
            id: 'shu-70-baseline',
            name: '旧内置',
            description: '',
            builtin: true,
            updatedAt: '2026-12-01T00:00:00Z',
            extremeProtection: def.extremeProtection,
            groups: [],
            tiers: v1Tiers,
            crippledPolicy: v1Crippled,
          },
          {
            id: 'cust-v1',
            name: '旧自定义',
            description: '',
            builtin: false,
            updatedAt: '2026-12-01T00:00:00Z',
            extremeProtection: def.extremeProtection,
            groups: [],
            tiers: v1Tiers,
            crippledPolicy: v1Crippled,
          },
        ],
      }),
    );
    const migrated = loadSoulRulePresetsStore();
    expect(migrated.presets.some((p) => p.id === 'cust-v1')).toBe(true);

    const { result } = renderHook(() => useSoulRulePresets());
    await act(async () => {
      expect(await result.current.selectPreset('no-such-id')).toBe(false);
    });
    await act(async () => {
      const created = await result.current.createPreset('   ', 'no-such-base');
      expect(created?.name).toBe('自定义档位');
    });
    expect(result.current.exportPresetJson('no-such-id')).toContain('zaiji-soul-rule-preset');
    await act(async () => {
      const dup = await result.current.commitImportPreset({ ...result.current.activePreset });
      expect(dup?.id).toContain('-copy');
    });

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    await act(async () => {
      expect(await result.current.createPreset('失败测试')).toBeNull();
    });
    expect(result.current.error).toContain('保存御魂规则方案失败');
  });
});
