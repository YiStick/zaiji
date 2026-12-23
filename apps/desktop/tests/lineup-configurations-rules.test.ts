/**
 * @file 阵容配置规则体检、账号练度核验、跨模块桥接与本地仓库持久化单元测试。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamPreset } from '../src/shared/types/team-preset-types';
import { decodeLineupHandoff } from '../src/features/soul-calculator/handoff';
import { createBuiltinLineupDocuments } from '../src/features/lineup-configurations/data/lineup-builtins';
import {
  buildSoulCalculatorHandoff,
  convertPresetToLineupDocument,
  convertRecommendationToLineupDocument,
} from '../src/features/lineup-configurations/model/lineup-bridge';
import { createEmptyLineupDocument } from '../src/features/lineup-configurations/model/lineup-constants';
import {
  computeSpeedOrder,
  evaluateAccountHealth,
  evaluateLineupRules,
} from '../src/features/lineup-configurations/model/lineup-rules';
import {
  LINEUP_LIBRARY_STORAGE_KEY,
  clearSoulCalculatorHandoff,
  deleteLineupDocument,
  duplicateLineupDocument,
  exportLineupLibraryJson,
  importLineupLibraryJson,
  loadLineupLibrary,
  readSoulCalculatorHandoff,
  saveSoulCalculatorHandoff,
  upsertLineupDocument,
} from '../src/features/lineup-configurations/services/lineup-storage';
import { createMemoryStorage, createTestAccountSnapshot } from './helpers/lineup-test-fixtures';

describe('实时规则体检与账号练度核验', () => {
  it('检测缺供火、配速倒挂/重叠、主输出未满暴、4+2不完整与 #TA# 兼容提示', () => {
    const base = createEmptyLineupDocument('rule-test', '规则测试').variants[0];
    const s0 = {
      ...base.slots[0],
      heroId: 591,
      soul: {
        ...base.slots[0].soul,
        mainSetId: '300086',
        subSetId: null,
        bounds: [
          { stat: 'speed' as const, min: 140, max: 150 },
          { stat: 'crit' as const, min: 85, max: 100 },
        ],
      },
    };
    const s1 = {
      ...base.slots[1],
      heroId: 579,
      soul: {
        ...base.slots[1].soul,
        mainSetId: '300083',
        subSetId: '300052',
        bounds: [
          { stat: 'speed' as const, min: 135, max: 145 },
          { stat: 'crit' as const, min: 100, max: 100 },
        ],
      },
    };
    const s2 = {
      ...base.slots[2],
      heroId: 601,
      soul: { ...base.slots[2].soul, bounds: [{ stat: 'speed' as const, min: 160, max: 150 }] },
    };
    const variant = { ...base, slots: [s0, s1, s2, base.slots[3], base.slots[4]] };
    const codes = evaluateLineupRules(variant, { totalVariants: 2 }).issues.map((i) => i.code);
    for (const expected of [
      'MISSING_ORB_PROVIDER',
      'SPEED_BOUND_INVERTED',
      'SPEED_ORDER_OVERLAP',
      'DPS_CRIT_BELOW_100',
      'INCOMPLETE_SOUL_CONFIG',
      'TA_COMPAT_DIFF',
    ]) {
      expect(codes).toContain(expected);
    }
    expect(computeSpeedOrder(variant).some((item) => item.hasConflict)).toBe(true);
  });

  it('账号快照准确识别已达标、缺式神、低星级、低技能与缺契灵', () => {
    const [hunwang] = createBuiltinLineupDocuments();
    const high = {
      ...hunwang.variants[0],
      onmyoji: { ...hunwang.variants[0].onmyoji, hunlingId: 101 },
    };
    const health = evaluateAccountHealth(high, createTestAccountSnapshot());
    expect(health.linked).toBe(true);
    expect([
      health.bySlotId['slot-1'].status,
      health.bySlotId['slot-2'].status,
      health.bySlotId['slot-3'].status,
    ]).toEqual(['ready', 'warning', 'missing']);
    const codes = health.issues.map((item) => item.code);
    for (const expected of [
      'ACCOUNT_STAR_LOW',
      'ACCOUNT_SKILL_LOW',
      'ACCOUNT_HERO_MISSING',
      'ACCOUNT_HUNLING_MISSING',
    ]) {
      expect(codes).toContain(expected);
    }
  });
});

describe('跨模块桥接与本地仓库持久化', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
  });

  it('账号预设、推荐条目转换及 soul-calculator/handoff 整队交接', () => {
    const preset: TeamPreset = {
      id: 'p-1',
      name: '魂王自用',
      onmyojiUid: 'role-10',
      hunlingUid: 'hl-1',
      heroUids: ['h-591', 'h-579', null, null, null],
      loadouts: { 'h-591': { source: 'preset', uids: ['s1', 's2', 's3', 's4', 's5', 's6'] } },
      onmyojiAiSkill: 11,
      heroAiSkills: [11, 2, null, null, null],
    };
    const presetDoc = convertPresetToLineupDocument(
      preset,
      createTestAccountSnapshot(),
      '御魂日常',
    );
    expect(presetDoc.variants[0].onmyoji.hunlingId).toBe(100);
    expect(presetDoc.variants[0].slots[0].soul.pattern).toBe('4+2');
    expect(presetDoc.variants[0].slots[0].soul.mainSetId).toBe('300086');
    expect(presetDoc.variants[0].slots[0].soul.main6).toEqual(['critDamage']);
    expect(presetDoc.variants[0].slots[1].aiSkill).toBe('s2');

    const recDoc = convertRecommendationToLineupDocument({
      id: 'lineup-721aa0f7',
      title: '魂王18-19S',
      categoryId: 'souls',
      difficulty: 4,
      schemeCode: '|TA|1d7e6e0066d320381e65f3a643f0eb68',
      composition: '雪御前+SP紧那罗+不见岳+思金神+SP蝴蝶精',
      notes: '秒不掉优先提思金神',
      originalAuthor: '山风保护协会会长',
      curator: '大肾2023',
    });
    expect(recDoc.variants[0].officialShortCode).toBe('|TA|1d7e6e0066d320381e65f3a643f0eb68');
    expect(recDoc.variants[0].slots.map((s) => s.heroId)).toEqual([591, 579, 379, 601, 594]);

    /** 验证导入已核实完整配装的推荐阵容时，自动带出 SP 别名、御魂 4+2、246 主属性、行动锁、阴阳师与契灵。 */
    const hunwang20Doc = convertRecommendationToLineupDocument({
      id: 'lineup-2883a41c',
      title: '魂王20-21S 无蝴蝶/紧那罗',
      categoryId: 'souls',
      difficulty: 3,
      schemeCode: '|TA|f1d1551703fdcb5d107bba2c634972d7',
      composition: '雪御前+SP玉藻前+SP不见岳+思金神+不见岳',
      notes: '来源 BV1me1TzwE83',
      originalAuthor: 'TheresaTheEterna',
      curator: null,
    });
    const hwVariant = hunwang20Doc.variants[0];
    expect(hwVariant.onmyoji.roleId).toBe(15);
    expect(hwVariant.onmyoji.hunlingId).toBe(104);
    expect(hwVariant.slots.map((s) => s.heroId)).toEqual([591, 339, 586, 601, 379]);
    expect(hwVariant.slots[0].aiSkill).toBe('s3');
    expect(hwVariant.slots[0].soul.mainSetId).toBe('300048');
    expect(hwVariant.slots[0].soul.subSetId).toBe('300077');
    expect(hwVariant.slots[0].soul.main6).toEqual(['critDamage']);
    expect(hwVariant.slots[0].soul.bounds).toEqual([{ stat: 'speed', min: 152, max: null }]);
    expect(hwVariant.slots[4].soul.pattern).toBe('broken');
    expect(hwVariant.slots[4].soul.main2).toEqual(['defenseRate']);

    const [hunwang] = createBuiltinLineupDocuments();
    const handoff = buildSoulCalculatorHandoff(hunwang);
    expect(handoff.mode).toBe('team');
    expect(handoff.members).toHaveLength(5);
    expect(handoff.relations).toHaveLength(2);
    expect(decodeLineupHandoff(JSON.parse(JSON.stringify(handoff)))?.lineupTitle).toBe(
      hunwang.title,
    );
    saveSoulCalculatorHandoff(handoff);
    expect(readSoulCalculatorHandoff()?.members[0].heroId).toBe('591');
    clearSoulCalculatorHandoff();
    expect(readSoulCalculatorHandoff()).toBeNull();
  });

  it('localStorage 本地阵容库支持内置初始化、CRUD、复制与 JSON 导入导出', () => {
    const initial = loadLineupLibrary();
    expect(initial.documents).toHaveLength(2);
    const created = createEmptyLineupDocument('custom-1', '自定义爬塔');
    const afterUpsert = upsertLineupDocument(initial, created);
    expect(afterUpsert.documents).toHaveLength(3);
    expect(localStorage.getItem(LINEUP_LIBRARY_STORAGE_KEY)).toContain('自定义爬塔');
    const { store: afterDup, duplicated } = duplicateLineupDocument(afterUpsert, 'custom-1');
    expect(duplicated?.title).toBe('自定义爬塔（副本）');
    expect(importLineupLibraryJson(exportLineupLibraryJson(afterDup.documents))).toHaveLength(4);
    expect(
      deleteLineupDocument(afterDup, 'custom-1').documents.some((d) => d.id === 'custom-1'),
    ).toBe(false);
  });
});
