/** @file 批次 9 回归单测（四）：御魂整理缓存报告指纹复核、助势未读硬保护、紧凑 v2 规则展开、并发串行写盘与 LRU 内存淘汰。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSoulRulePresets } from '../../src/features/soul-discard/hooks/useSoulRulePresets';
import { createBuiltinRulePresets } from '../../src/features/soul-discard/model/rule-preset-builtins';
import { compactPresetForStorage } from '../../src/features/soul-discard/model/rule-preset-compact';
import {
  analyzeWithRulePreset,
  reviewRuleBatch,
} from '../../src/features/soul-discard/model/rule-preset-engine';
import { parseImportedRulePreset } from '../../src/features/soul-discard/model/rule-preset-json';
import { inflateZlibBytes } from '../../src/features/soul-discard/model/scheme-payload-summary';
import {
  clearDiscardResultCache,
  readDiscardResultCache,
  writeDiscardResultCache,
} from '../../src/features/soul-discard/services/discard-result-cache';
import { validateRuleGroup } from '../../src/shared/preferences/soul-rule-presets-schema';
import type { AccountSnapshot, SoulRecord } from '../../src/shared/types/account-types';

describe('批次 9 御魂整理领域（H-20 / M-11 / M-25 / L-15）回归验证', () => {
  afterEach(() => {
    clearDiscardResultCache();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('H-20 / M-11 / M-25 / L-15: 反序列化缓存复核通过、助势不越过未读保护、紧凑规则完整还原、并发修改零丢失且缓存有界', async () => {
    const basePreset = createBuiltinRulePresets()[1];
    const preset = {
      ...basePreset,
      upgradePolicy: { ...basePreset.upgradePolicy, includeAssist: true },
    };
    const badCandidate = {
      uid: 'cand-1',
      suitId: 300030,
      equipId: 110006,
      strongLevel: 15,
      inPlan: false,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: { defenseAdditionVal: 12, maxHpAdditionVal: 240, attackAdditionVal: 40 },
      randomAttrRolls: [
        ['defenseAdditionVal', 4],
        ['defenseAdditionVal', 4],
        ['defenseAdditionVal', 4],
        ['maxHpAdditionVal', 80],
        ['maxHpAdditionVal', 80],
        ['maxHpAdditionVal', 80],
        ['attackAdditionVal', 20],
        ['attackAdditionVal', 20],
      ],
    } as unknown as SoulRecord;
    const unreadAssist = {
      ...badCandidate,
      uid: 'assist-unread',
      suitId: 300093,
      inPlan: undefined,
    } as unknown as SoulRecord;
    const snapshot: AccountSnapshot = { souls: [badCandidate, unreadAssist] };
    const analyzed = analyzeWithRulePreset(snapshot, preset);
    expect(analyzed.rows.find((r) => r.uid === 'assist-unread')?.status).toBe('needs-data');

    const deserializedRows = JSON.parse(JSON.stringify(analyzed.rows));
    expect(reviewRuleBatch(snapshot, deserializedRows, ['cand-1'], preset).ready).toBe(true);
    const mutatedSnap: AccountSnapshot = {
      souls: [{ ...badCandidate, strongLevel: 12 } as unknown as SoulRecord],
    };
    expect(reviewRuleBatch(mutatedSnap, deserializedRows, ['cand-1'], preset).ready).toBe(false);

    expect(() =>
      validateRuleGroup({
        ...preset.groups[0],
        slotMainPairs: [{ slot: 9, main: 'invalidAttr' }],
      }),
    ).toThrow();
    const compactExport = JSON.stringify({
      format: 'zaiji-soul-rule-preset',
      version: 2,
      exportedAt: '2026-12-26T00:00:00Z',
      preset: compactPresetForStorage(preset),
    });
    expect(parseImportedRulePreset(compactExport).preset.groups.length).toBeGreaterThan(50);

    const { result } = renderHook(() => useSoulRulePresets());
    await act(async () => {
      await Promise.all([
        result.current.createPreset('方案甲'),
        result.current.createPreset('方案乙'),
      ]);
    });
    expect(result.current.presets.some((p) => p.name === '方案甲')).toBe(true);
    expect(result.current.presets.some((p) => p.name === '方案乙')).toBe(true);

    for (let i = 1; i <= 7; i++) {
      writeDiscardResultCache({
        version: 1,
        accountKey: `acc-${i}`,
        capturedAt: 't',
        snapshotSignature: 's',
        presetId: 'p',
        presetName: 'n',
        presetSignature: 'ps',
        analyzedAt: i,
        rows: [],
        summary: analyzed.summary,
        manualKeptIds: [],
        selectedIds: [],
        filters: { search: '', setName: 'ALL', position: 'ALL', severity: 'ALL' } as never,
      });
    }
    expect(readDiscardResultCache('acc-1')).toBeNull();
    expect(readDiscardResultCache('acc-7')).not.toBeNull();
    await expect(inflateZlibBytes(new Uint8Array([0xff, 0x00, 0x11]))).rejects.toThrow();
  });
});
