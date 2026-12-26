/** @file 批次 9 回归单测（一）：#TA# 长码扩展字段 JSON 往返、阵容库深层校验、导出画布取消、异步技能防串改与首领固有暴击反推。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const skillMetaMocks = vi.hoisted(() => ({
  loadHeroSkillMeta: vi.fn<(heroId: number, awake: boolean) => Promise<readonly unknown[]>>(),
}));
vi.mock('../../src/features/lineup-configurations/hooks/useHeroSkillMeta', () => ({
  loadHeroSkillMeta: (heroId: number, awake: boolean) =>
    skillMetaMocks.loadHeroSkillMeta(heroId, awake),
}));

import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { useLineupDialogs } from '../../src/features/lineup-configurations/hooks/useLineupDialogs';
import { deriveSoulRequirementFromEquipped } from '../../src/features/lineup-configurations/model/lineup-bridge-soul';
import {
  decodeTaLongCode,
  encodeTaLongCode,
} from '../../src/features/lineup-configurations/model/ta-long-codec';
import { bytesToBase64 } from '../../src/features/lineup-configurations/model/ta-long-mapping';
import {
  MsgPackExt,
  encodeMsgPack,
  type MsgPackKey,
  type MsgPackValue,
} from '../../src/features/lineup-configurations/model/ta-msgpack';
import {
  decodeTaSoulConfig,
  encodeTaSoulConfig,
} from '../../src/features/lineup-configurations/model/ta-soul-mapping';
import type { ShikigamiSlotConfig } from '../../src/features/lineup-configurations/model/lineup-types';
import { deflateZlib } from '../../src/features/lineup-configurations/model/zlib-deflate';
import {
  LINEUP_LIBRARY_STORAGE_KEY,
  importLineupLibraryJson,
  loadLineupLibrary,
  saveLineupLibrary,
} from '../../src/features/lineup-configurations/services/lineup-storage';
import { renderGuideCardCanvas } from '../../src/features/lineup-configurations/utils/lineup-export-canvas';
import { mapActiveVariant } from '../../src/features/lineup-configurations/utils/lineup-mutations';

describe('批次 9 阵容配置领域（H-19 / H-22 / M-24 / M-26 / M-36 / L-16）回归验证', () => {
  afterEach(() => {
    localStorage.clear();
    skillMetaMocks.loadHeroSkillMeta.mockReset();
    vi.restoreAllMocks();
  });

  it('H-22 & L-16: #TA# 扩展字段经 JSON 往返不崩且兼容存量 {} 自愈，御魂上下限过滤非有限数', () => {
    const customMap = new Map<MsgPackKey, MsgPackValue>([
      [1, 'nested-tag'],
      [2, new Uint8Array([0xde, 0xad])],
    ]);
    const root = new Map<MsgPackKey, MsgPackValue>([
      [1, 5],
      [
        2,
        [
          [10, 2, 60, 0, [[8, 5]], customMap, new MsgPackExt(7, new Uint8Array([1, 2]))],
          [396, 6, 40, 1, [5, 5, 5], null, customMap, null, null, null],
        ],
      ],
      [3, '扩展透传'],
      [4, '往返阵容'],
      [6, 1],
      [8, new MsgPackExt(42, new Uint8Array(12).fill(9))],
      [9, 1],
      [77, customMap],
    ]);
    const code = `#TA#${bytesToBase64(deflateZlib(encodeMsgPack(root)), false)}`;
    const jsonRoundtripped = JSON.parse(JSON.stringify(decodeTaLongCode(code).document));
    const reencoded = encodeTaLongCode(jsonRoundtripped);
    expect(decodeTaLongCode(reencoded.code).preservedMeta.extraTopEntries?.[0]?.[0]).toBe(77);

    jsonRoundtripped.variants[0].taPreservedMeta.extraTopEntries = [[88, { '1': 'legacy' }]];
    expect(() => encodeTaLongCode(jsonRoundtripped)).not.toThrow();

    const nanSoul = decodeTaSoulConfig([
      1,
      1,
      1,
      [
        [3, Number.NaN, Number.POSITIVE_INFINITY],
        [3, 128, 160],
      ],
      [[], null],
      null,
      [[], [], []],
    ]);
    expect(nanSoul.bounds).toEqual([
      { stat: 'speed', min: null, max: null },
      { stat: 'speed', min: 128, max: 160 },
    ]);
    expect(() =>
      encodeTaSoulConfig({ ...nanSoul, targetScore: Number.NaN, highestStat: 'bad' as never }),
    ).not.toThrow();
  });

  it('H-19 / M-24 / M-26 / M-36: 阵容深层校验、取消画布零副作用、迟到技能防串改与首领固有暴击反推', async () => {
    const builtins = createBuiltinLineupDocuments();
    const validDoc = { ...builtins[0], activeVariantId: 'missing-v' };
    const badDoc = {
      ...builtins[1],
      id: 'bad',
      variants: [{ ...builtins[1].variants[0], slots: 'bad' }],
    };
    localStorage.setItem(
      LINEUP_LIBRARY_STORAGE_KEY,
      JSON.stringify({ version: 1, activeDocId: 'bad', documents: [badDoc, validDoc] }),
    );
    const loaded = loadLineupLibrary();
    expect(loaded.documents).toHaveLength(1);
    expect(loaded.documents[0].activeVariantId).toBe(validDoc.variants[0].id);
    expect(mapActiveVariant(validDoc, (v) => ({ ...v, tag: '同步' })).variants[0].tag).toBe('同步');
    expect(() => importLineupLibraryJson(JSON.stringify(badDoc))).toThrow();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('QuotaExceededError');
    });
    expect(saveLineupLibrary(loaded)).toBe(false);

    const canvas = document.createElement('canvas');
    canvas.width = 77;
    const ctrl = new AbortController();
    ctrl.abort();
    expect(
      await renderGuideCardCanvas(
        canvas,
        builtins[0],
        builtins[0].variants[0],
        [],
        '#TA#x',
        'dream',
        { showSpeed: true, showFlow: false, showCodes: false, watermark: 'w', watermarkOpacity: 8 },
        ctrl.signal,
      ),
    ).toBe(false);
    expect(canvas.width).toBe(77);

    let resolveSkill!: (slots: readonly unknown[]) => void;
    skillMetaMocks.loadHeroSkillMeta.mockImplementationOnce(
      () => new Promise((res) => (resolveSkill = res)),
    );
    let slotState: ShikigamiSlotConfig = {
      ...builtins[0].variants[0].slots[0],
      awake: true,
      skills: [1, 1, 1],
    };
    const { result } = renderHook(() =>
      useLineupDialogs({
        activeDocId: builtins[0].id,
        activeVariant: { ...builtins[0].variants[0], slots: [slotState] },
        updateSlot: (_id, fn) => (slotState = fn(slotState)),
        updateDocumentSlot: (_d, _v, _s, fn) => (slotState = fn(slotState)),
        updateOnmyoji: vi.fn(),
        updateActiveVariant: vi.fn(),
        showToast: vi.fn(),
      }),
    );
    act(() => result.current.openHeroPicker(slotState.id, 'mainHero'));
    act(() => result.current.applyPickedAsset('396'));
    slotState = { ...slotState, awake: false };
    await act(async () => {
      resolveSkill([{ maxLevel: 5 }, { maxLevel: 5 }, { maxLevel: 5 }]);
      await Promise.resolve();
    });
    expect(slotState.skills).toEqual([1, 1, 1]);

    const souls = [1, 2, 3, 4, 5, 6].map((pos) => ({
      uid: `s-${pos}`,
      suitId: pos <= 4 ? 300030 : 300052,
      equipId: (10 + pos) * 10000 + 6,
      strongLevel: 15,
      baseAttrs: pos === 6 ? { critRateAdditionVal: 0.55 } : { attackAdditionVal: 100 },
      randomAttrs: pos === 1 ? { critRateAdditionVal: 0.04 } : {},
      singleAttr: pos >= 5 ? 4 : 0,
    }));
    const req = deriveSoulRequirementFromEquipped(souls as never, { heroId: 389 } as never);
    expect(req.bounds.some((b) => b.stat === 'crit' && b.min === 100)).toBe(true);
  });
});
