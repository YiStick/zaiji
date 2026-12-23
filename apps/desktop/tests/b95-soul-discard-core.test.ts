/** @file 覆盖御魂弃置 scoring-config、preset-protection、discard-input 与 creator-publication 全边界。 */
import { describe, expect, it } from 'vitest';
import { publishCreatorCollections } from '../src/features/soul-discard/model/creator-publication';
import { prepareDiscardRows } from '../src/features/soul-discard/model/discard-input';
import { presetProtection, soulUid } from '../src/features/soul-discard/model/preset-protection';
import {
  defaultSoulScoringConfig,
  parseSoulScoringConfig,
  shuKeepFrom,
} from '../src/features/soul-discard/model/scoring-config';
import { shuUseRules } from '../src/features/soul-discard/model/shu-rules';
import type { AccountSnapshot, SoulRecord } from '../src/shared/types/account-types';

/** 构造合法的六星满级普通御魂。 */
function fullSoul(uid: unknown, extra: Partial<SoulRecord> = {}): SoulRecord {
  return {
    uid: uid as string,
    equipId: 110006,
    suitId: 300030,
    strongLevel: 15,
    inPlan: false,
    baseAttrs: { attackAdditionVal: 486 },
    randomAttrs: { critRateAdditionVal: 0.12, speedAdditionVal: 6 },
    singleAttr: 0,
    ...extra,
  } as SoulRecord;
}

describe('soul-discard scoring-config、preset-protection、discard-input 与 creator-publication', () => {
  it('scoring-config 覆盖非法配置格式、非法 override、合法 override 与 shuKeepFrom 单双多属性分支', () => {
    const base = defaultSoulScoringConfig();
    const rule = shuUseRules[0];
    expect(() => parseSoulScoringConfig(null)).toThrow('评分配置格式无效');
    expect(() => parseSoulScoringConfig({ ...base, version: 2 })).toThrow('评分配置格式无效');
    expect(() => parseSoulScoringConfig({ ...base, name: '   ' })).toThrow('评分配置格式无效');
    expect(() => parseSoulScoringConfig({ ...base, singleKeep: 9 })).toThrow('评分配置格式无效');
    expect(() => parseSoulScoringConfig({ ...base, overrides: { badId: {} } })).toThrow(
      '保留分数无效',
    );
    expect(() =>
      parseSoulScoringConfig({
        ...base,
        overrides: {
          [rule.id]: { enabled: true, requireAll: false, keys: ['badKey'], keepFrom: null },
        },
      }),
    ).toThrow('保留分数无效');
    expect(() =>
      parseSoulScoringConfig({
        ...base,
        overrides: {
          [rule.id]: {
            enabled: true,
            requireAll: false,
            keys: ['speedAdditionVal', 'speedAdditionVal'],
            keepFrom: null,
          },
        },
      }),
    ).toThrow('保留分数无效');

    const mk = (keys: string[], keepFrom: number | null) =>
      parseSoulScoringConfig({
        ...base,
        overrides: { [rule.id]: { enabled: true, requireAll: false, keys, keepFrom } },
      });
    expect(shuKeepFrom(rule, mk(['speedAdditionVal'], null))).toBe(base.singleKeep);
    expect(shuKeepFrom(rule, mk(['speedAdditionVal', 'critRateAdditionVal'], null))).toBe(
      base.pairKeep,
    );
    expect(
      shuKeepFrom(rule, mk(['speedAdditionVal', 'critRateAdditionVal', 'critPowerAdditionVal'], 8)),
    ).toBe(8);
  });

  it('preset-protection 与 discard-input 覆盖数值/缺失 uid、预设绑定异常、非首领固有属性及重复 uid', () => {
    expect(soulUid(42)).toBe('42');
    expect(soulUid(1.5)).toBeNull();
    expect(soulUid('')).toBeNull();

    const snap = {
      souls: [
        fullSoul('u1'),
        fullSoul('u2', { singleAttr: 0.08 }),
        fullSoul('u3'),
        fullSoul('u3'),
        fullSoul(null, { inPlan: undefined as unknown as boolean }),
      ],
      team_presets: {
        version: 1,
        groups: [],
        teams: [
          {
            id: 't1',
            name: '异常队',
            onmyojiUid: null,
            heroUids: [null, 'h-unknown', 'h-none', 'h-bad', 'h-miss'],
            loadouts: {
              'h-unknown': { source: 'unknown', uids: null },
              'h-none': { source: 'none', uids: null },
              'h-bad': { source: 'preset', uids: ['u1', null, 'missing-uid'] },
              'h-miss': { source: 'preset', uids: ['u1', 'u1', 'u1', 'u1', 'u1', 'not-in-inv'] },
            },
          },
        ],
        equipmentError: null,
      },
    } as unknown as AccountSnapshot;
    const prot = presetProtection(snap);
    expect(prot.used.has('u1')).toBe(true);
    expect(prot.reasons.some((r) => r.includes('未知绑定'))).toBe(true);
    expect(prot.reasons.some((r) => r.includes('六件绑定不完整'))).toBe(true);
    expect(prot.reasons.some((r) => r.includes('不在本次库存'))).toBe(true);

    const rows = prepareDiscardRows(snap);
    expect(rows.some((r) => r.reasons.includes('固有属性与普通御魂资料不符'))).toBe(true);
    expect(rows.some((r) => r.reasons.includes('库存实例编号缺失或重复，阻断清理'))).toBe(true);
    expect(rows.some((r) => r.reasons.includes('预设用途覆盖不足'))).toBe(true);
    expect(
      prepareDiscardRows({
        souls: undefined,
        team_presets: { bad: true },
      } as unknown as AccountSnapshot),
    ).toEqual([]);
  });

  it('creator-publication 覆盖无效日期、非法对象、captureSource/platform 校验与年份数字重载', () => {
    const validEntry = {
      id: 'c1',
      author: '作者A',
      version: '1.0',
      recommendation: '推荐',
      scope: '全御魂',
      note: '说明',
      source: 'https://example.com/p/1',
      sourceImage: 'https://example.com/img.png',
      image: '/assets/soul-schemes/test-a.png',
      payload: 'eNTestPayload123',
      sourceImageSha256: 'a'.repeat(64),
      kind: 'discard',
      tier: '新手',
      published: '2026-10-01',
      checked: '2026-10-02',
    };
    const res = publishCreatorCollections(
      [
        {
          author: '作者A',
          tiers: ['新手'],
          entries: [
            null,
            { ...validEntry, published: '2026/10/01' },
            { ...validEntry, published: 123 },
            { ...validEntry, captureSource: 'bad-src' },
            { ...validEntry, platform: 'bad-plat' },
          ],
        },
        {
          author: '作者A',
          tiers: ['新手'],
          entries: [
            validEntry,
            {
              ...validEntry,
              id: 'c2',
              kind: 'enhance',
              captureSource: 'image',
              platform: 'bilibili',
            },
          ],
        },
      ],
      2026,
    );
    expect(res).toHaveLength(2);
    expect(
      publishCreatorCollections(
        [{ author: '作者A', tiers: ['新手'], entries: [{ ...validEntry, tier: '高练度' }] }],
        { nowDate: '2026-11-27' },
      ),
    ).toEqual([]);
  });
});
