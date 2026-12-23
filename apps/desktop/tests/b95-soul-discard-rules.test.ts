/** @file 覆盖御魂弃置规则库操作、v1/v2 存储迁移、二进制载荷解码与缓存元数据边界。 */
import { describe, expect, it, vi } from 'vitest';
import {
  buildDiscardSnapshotMeta,
  formatDiscardAnalyzedTime,
} from '../src/features/soul-discard/model/discard-cache-meta';
import {
  cloneRulePreset,
  defaultRulePresetsStore,
} from '../src/features/soul-discard/model/rule-preset-builtins';
import {
  deleteGroupFromStore,
  renamePresetInStore,
  resetBuiltinInStore,
  upsertGroupInStore,
} from '../src/features/soul-discard/model/rule-preset-store-ops';
import { SOUL_RULE_PRESETS_KEY } from '../src/features/soul-discard/model/rule-preset-types';
import {
  decodeSchemePayloadSummary,
  parseSchemeBinaryBuffer,
} from '../src/features/soul-discard/model/scheme-payload-summary';
import {
  clearDiscardResultCache,
  readDiscardResultCache,
  writeDiscardResultCache,
} from '../src/features/soul-discard/services/discard-result-cache';
import { loadSoulRulePresetsStore } from '../src/features/soul-discard/services/rule-presets-storage';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';

describe('soul-discard 规则库操作、存储迁移、载荷解析与缓存边界', () => {
  it('rule-preset-store-ops、cloneRulePreset 与 rule-presets-storage v1/v2 迁移边界', () => {
    const store = defaultRulePresetsStore();
    expect(renamePresetInStore(store, 'missing', '新名')).toBeNull();
    expect(renamePresetInStore(store, store.activeId, '   ')).toBeNull();
    expect(resetBuiltinInStore(store, 'not-builtin')).toBeNull();
    expect(upsertGroupInStore(store, 'missing', store.presets[0].groups[0])).toBeNull();
    expect(deleteGroupFromStore(store, 'missing', 'g1')).toBeNull();
    const upserted = upsertGroupInStore(store, store.presets[0].id, {
      ...store.presets[0].groups[0],
      name: '已修改',
    });
    expect(upserted?.presets[0].groups[0].name).toBe('已修改');

    const custom = cloneRulePreset(
      { ...store.presets[0], id: 'custom-src', builtin: false, baseBuiltinId: undefined },
      '   ',
    );
    expect(custom.name).toContain('副本');
    expect(custom.baseBuiltinId).toBeUndefined();

    const origLocal = globalThis.localStorage;
    const kv = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kv.get(k) ?? null,
      setItem: (k: string, v: string) => kv.set(k, v),
      removeItem: (k: string) => kv.delete(k),
    });
    try {
      kv.set(
        SOUL_RULE_PRESETS_KEY,
        JSON.stringify({
          version: 1,
          activeId: 'custom-keep',
          presets: [
            {
              id: 'custom-keep',
              name: '自建',
              description: '',
              builtin: false,
              updatedAt: '2026-01-01T00:00:00Z',
              tiers: { discardBelow: 4, observeBelow: 5, keepFrom: 6, excellentFrom: 7 },
              crippledPolicy: {
                legs2RequireFullCore: true,
                legs3MaxWasted: 1,
                legs4MinEffectiveUpgrades: 3,
              },
              extremeProtection: store.presets[0].extremeProtection,
              groups: [],
            },
          ],
        }),
      );
      expect(loadSoulRulePresetsStore().activeId).toBe('custom-keep');
      kv.set(
        SOUL_RULE_PRESETS_KEY,
        JSON.stringify({
          version: 2,
          activeId: 'custom-only',
          presets: [
            {
              id: 'custom-only',
              name: '仅自定义',
              description: '',
              builtin: false,
              updatedAt: '2026-01-01T00:00:00Z',
              upgradePolicy: store.presets[0].upgradePolicy,
              extremeProtection: store.presets[0].extremeProtection,
              groups: [],
            },
          ],
        }),
      );
      const restored = loadSoulRulePresetsStore();
      expect(restored.presets.length).toBe(4);
      expect(restored.activeId).toBe('custom-only');
    } finally {
      vi.stubGlobal('localStorage', origLocal);
    }
  });

  it('scheme-payload-summary、discard-cache-meta 与 Node 环境 discard-result-cache', async () => {
    const hdr = [0x45, 0x53, 1, ...Array(13).fill(0), 0];
    expect(() => parseSchemeBinaryBuffer(new Uint8Array([...hdr, 1, 0x41]))).toThrow(
      '规则套装段缺失',
    );
    expect(() => parseSchemeBinaryBuffer(new Uint8Array([...hdr, 1, 0x41, 5, 1]))).toThrow(
      '规则套装段长度越界',
    );
    expect(() => parseSchemeBinaryBuffer(new Uint8Array([...hdr, 1, 0x41, 0]))).toThrow(
      '规则属性段缺失',
    );
    expect(() => parseSchemeBinaryBuffer(new Uint8Array([...hdr, 1, 0x41, 0, 5, 1]))).toThrow(
      '规则属性段长度越界',
    );
    const origDS = globalThis.DecompressionStream;
    vi.stubGlobal('DecompressionStream', undefined);
    try {
      await expect(decodeSchemePayloadSummary('eNTestNoStream==')).rejects.toThrow(
        'DecompressionStream',
      );
    } finally {
      vi.stubGlobal('DecompressionStream', origDS);
    }

    expect(buildDiscardSnapshotMeta({} as AccountSnapshot).snapshotSignature).toBe('|no-souls');
    expect(
      buildDiscardSnapshotMeta({
        captured_at: '2026-01-01',
        souls: [{} as SoulRecord],
      } as AccountSnapshot).snapshotSignature,
    ).toContain('2026-01-01|1|');
    expect(formatDiscardAnalyzedTime(Number.NaN)).toBe('');
    expect(readDiscardResultCache('acc-node')).toBeNull();
    writeDiscardResultCache({
      version: 1,
      accountKey: 'acc-node',
      capturedAt: '',
      snapshotSignature: '',
      presetId: 'p',
      presetName: 'p',
      presetSignature: 's',
      analyzedAt: 1,
      rows: [],
      summary: {} as never,
      manualKeptIds: [],
      selectedIds: [],
      filters: { status: 'all', suit: '', slot: null, search: '', sortBy: 'score-asc' } as never,
    });
    clearDiscardResultCache('acc-node');
  });
});
