/** @file 覆盖结界卡槽位排序、模拟回投分支、御魂方案库解析、单角色目标定位与 LBS 公告解析全分支。 */
import { describe, expect, it } from 'vitest';
import {
  formatTargetRoleDisplay,
  resolveSingleRoleTarget,
} from '../src/features/account-read/model/single-role-target';
import {
  canAddSynthesisTrial,
  nextSimulationMove,
  synthesisSimulationPolicy,
} from '../src/features/realm-card-synthesis/model/simulation-state';
import { CARD_TYPE } from '../src/features/realm-card-synthesis/model/synthesis-card-types';
import type { StarCounts } from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import { DEFAULT_SYNTHESIS_PREFERENCES } from '../src/features/realm-card-synthesis/model/synthesis-preferences';
import { buildSlotCardSummary } from '../src/features/realm-card-synthesis/model/synthesis-step-slots';
import { buildSoulPlanList } from '../src/features/team-presets/model/soul-plan-list';
import { extractLbsEvents } from '../src/features/workbench/model/official-notice-lbs';
import type { AccountSnapshot, GameClient } from '../src/shared/types/account-types';

/** 构造全零星级表，按需覆盖各星级数量。 */
function stars(overrides: Partial<StarCounts> = {}): StarCounts {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, ...overrides };
}

describe('结界卡、方案库、单角色定位与 LBS 公告分支覆盖', () => {
  it('buildSlotCardSummary 覆盖常规/未知卡种混合排序、同数量按编号排序及无库存回退排序', () => {
    const byType = new Map<number, StarCounts>([
      [999, stars({ 6: 3 })],
      [998, stars({ 6: 3 })],
      [CARD_TYPE.taiko, stars({ 6: 2 })],
      [CARD_TYPE.umbrella, stars({ 6: 1 })],
      [CARD_TYPE.fish, stars({ 6: 5 })],
    ]);
    const slot = buildSlotCardSummary(
      1,
      'base',
      6,
      [999, 998, CARD_TYPE.taiko, CARD_TYPE.fish, CARD_TYPE.umbrella, 777],
      byType,
    );
    expect(slot.ownedTypes.map((item) => item.type)).toEqual([
      CARD_TYPE.umbrella,
      CARD_TYPE.fish,
      CARD_TYPE.taiko,
      998,
      999,
    ]);
    expect(slot.ownedTypes.find((item) => item.type === 999)?.name).toBe('卡种 999');

    const fallback = buildSlotCardSummary(2, 'fodder', 1, [999, CARD_TYPE.taiyin, CARD_TYPE.fish]);
    expect(fallback.previewTypes).toEqual([CARD_TYPE.taiyin, CARD_TYPE.fish, 999]);
  });

  it('simulation-state 覆盖试升跳过、多6星零散五星洗卡（变异与太阴）与单/双低星配对', () => {
    const stock = {
      variant: stars({ 1: 3, 2: 1, 5: 1 }),
      taiyin: stars({ 1: 2, 4: 1, 5: 1 }),
    };
    const steps = [
      { stage: 'upgrade' as const, pool: 'taiyin' as const, stars: [4, 4, 4] as const },
    ];
    expect(canAddSynthesisTrial({ ...stock, taiyin: stars({ 4: 4 }) }, steps)).toBe(false);

    const policy = synthesisSimulationPolicy({
      stock,
      tryUpgrade: false,
      plan: {
        preferences: { ...DEFAULT_SYNTHESIS_PREFERENCES, strategy: 'six-star' },
        steps: [
          {
            stage: 'upgrade',
            pool: 'variant',
            stars: [4, 4, 4],
            times: 1,
            maxTimes: 1,
            purpose: '',
            expectation: '',
            slots: [],
          },
        ],
      } as unknown as Parameters<typeof synthesisSimulationPolicy>[0]['plan'],
    });

    /** 试升材料不足时跳过试升，转入多6星零散五星洗卡（variant 先走，taiyin 次之）。 */
    const moveVar = nextSimulationMove({ stock, trialCursor: 0 }, policy);
    expect(moveVar?.recipe.pool).toBe('variant');
    expect(moveVar?.recipe.stage).toBe('variant-reroll');

    const moveTaiyin = nextSimulationMove(
      { stock: { ...stock, variant: stars() }, trialCursor: 0 },
      policy,
    );
    expect(moveTaiyin?.recipe.pool).toBe('taiyin');
    expect(moveTaiyin?.recipe.stage).toBe('taiyin-reroll');
  });

  it('buildSoulPlanList 覆盖非数组御魂、空 uid 过滤、空白方案名、未知绑定与 null bindings', () => {
    const snap = {
      souls: [
        { uid: '', name: '无效' },
        { uid: 's1', name: '破势', suitId: 300010, position: 1, star: 6, strongLevel: 15 },
      ],
      heroes: [{ uid: 'h1', heroId: 999999, name: '自定义式神' }],
      soul_plans: [
        {
          index: 1,
          name: '   ',
          uids: ['s1'],
          bindings: [{ teamId: 't-miss', heroUid: 'h-miss' }],
        },
        { index: 2, name: '有绑方案', uids: ['s1'], bindings: [{ teamId: 't1', heroUid: 'h1' }] },
        { index: 3, name: '无绑方案', uids: ['s1'], bindings: null },
      ],
    } as unknown as AccountSnapshot;
    const list = buildSoulPlanList(snap, {
      teams: [{ id: 't1', name: '魂王队' }],
      groups: [],
    } as unknown as Parameters<typeof buildSoulPlanList>[1]);
    expect(list?.entries[0].name).toBe('方案 1');
    expect(list?.entries[0].bindings).toEqual(['未知队伍 · 未知式神']);
    expect(list?.entries[1].bindings).toEqual(['魂王队 · 自定义式神']);
    expect(list?.entries[2].bindings).toBeNull();

    const noSouls = buildSoulPlanList(
      {
        soul_plans: [{ index: 1, name: '空库', uids: [], bindings: null }],
      } as unknown as AccountSnapshot,
      null,
    );
    expect(noSouls?.inventoryRead).toBe(false);
  });

  it('resolveSingleRoleTarget 与 formatTargetRoleDisplay 覆盖无身份键、重名备注过滤、原区服标题与缺省展示', () => {
    const mkClient = (pid: number, title: string) =>
      ({ pid, window_title: title, process_name: 'onmyoji.exe' }) as GameClient;
    const c1 = mkClient(101, '晴明-春之樱');
    const c2 = mkClient(202, '常用号');
    const cOther = mkClient(103, '其他窗口');
    const snapNoKey = {
      name: '晴明',
      server_id: 10001,
      old_server_id: 10002,
    } as unknown as AccountSnapshot;
    const rTitle = resolveSingleRoleTarget({
      clients: [c1, c2],
      targetSnapshot: snapNoKey,
      activePid: -1,
      snapshots: {},
    });
    expect(rTitle.kind).toBe('matched');

    const roleA = { name: '晴明', short_id: 1001, server_id: 10001 };
    const roleB = { name: '神乐', short_id: 2002, server_id: 10001 };
    const targetSnap = {
      name: '晴明',
      short_id: 1001,
      server_id: 10001,
    } as unknown as AccountSnapshot;
    const rBind = resolveSingleRoleTarget({
      clients: [cOther, c2],
      targetSnapshot: targetSnap,
      activePid: 999,
      snapshots: {},
      managedBindings: [
        { label: '重名备注', role: roleB, running: true },
        { label: '重名备注', role: roleA, running: true },
        { label: '离线号', role: roleA, running: false },
        { label: '常用号', role: roleA, running: true },
      ],
    });
    expect(rBind.kind === 'matched' && rBind.reason).toBe('window-title');

    expect(
      formatTargetRoleDisplay({ name: '   ', server_id: 10001 } as unknown as AccountSnapshot),
    ).toMatchObject({
      name: '未识别角色',
      shortIdText: null,
    });
  });

  it('extractLbsEvents 覆盖非法日历日、单日时间、结束早于开始、续行拼接与空标题', () => {
    const events = extractLbsEvents(
      [
        ['1. 线下LBS漫展活动', '※活动时间：2月30日', '※活动地点：上海世博馆'],
        ['2. LBS鬼王寻宝', '※活动时间：5月10日-5月5日', '※活动地点：广州琶洲'],
        ['3. LBS线下活动', '※活动时间：5月12日', '※活动地点：', '杭州国际博览中心'],
        ['4. 活动开启', '※活动时间：5月15日', '※活动地点：北京国家会议中心', 'LBS鬼王挑战'],
      ],
      '2026-05-01',
    );
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(events.some((e) => e.locations.includes('杭州国际博览中心'))).toBe(true);
  });
});
