/** @file 无头浏览器门禁专用脱敏会话载荷组装器（3 角色完整档案与只读 IPC 响应）。 */
import { createSampleFosterRecords } from './mock-foster-data.ts';
import { createStaticIpcResponses } from './mock-ipc-responses.ts';
import { createMockMultiLaunchData } from './mock-multi-data.ts';
import {
  createSampleHeroes,
  createSampleRealmCards,
  createSampleSouls,
} from './mock-sample-assets.ts';
import type { MockBridgeInitPayload } from './mock-tauri-init.ts';

/** 单个脱敏角色档案入参。 */
interface SnapshotSeed {
  readonly name: string;
  readonly shortId: number;
  readonly signTotal: number;
  readonly gracefulScore: number;
  readonly pvpScore: number;
  readonly capturedAt: string;
  readonly medal: number;
  readonly energy: number;
  readonly jade: number;
  readonly gold: number;
  readonly heroes: readonly Record<string, unknown>[];
  readonly souls: readonly Record<string, unknown>[];
  readonly fullExtras: boolean;
}

/** 构造单个脱敏账号快照，完整包含斗技积分、风姿度、勋章/体力/勾玉与预设字段。 */
function createAccountSnapshot(opts: SnapshotSeed): Record<string, unknown> {
  const samplePlanUids = [
    'audit-s-300030-1',
    'audit-s-300030-2',
    'audit-s-300030-3',
    'audit-s-300030-4',
    'audit-boss-1',
    'audit-boss-2',
  ];
  return {
    name: opts.name,
    avatar_url: '/assets/roles/10.png',
    level: 60,
    server_id: 10017,
    short_id: opts.shortId,
    signTotal: opts.signTotal,
    gracefulScore: opts.gracefulScore,
    pvpScore: opts.pvpScore,
    captured_at: opts.capturedAt,
    heroes: opts.heroes,
    collected_hero_ids: opts.heroes.map((h) => Number(h.heroId)),
    souls: opts.souls,
    hunlings: opts.fullExtras
      ? [
          {
            uid: 'hl-1',
            id: 1,
            name: '火灵契灵',
            lv: 30,
            star: 5,
            shiny: false,
            lock: true,
            marks: [1, 2, 3],
          },
        ]
      : [],
    items: [
      { id: 900016, name: '勋章', amount: opts.medal },
      { id: 900003, name: '体力', amount: opts.energy },
      { id: 900002, name: '勾玉', amount: opts.jade },
      { id: 900001, name: '金币', amount: opts.gold },
    ],
    realm_cards: opts.fullExtras ? createSampleRealmCards() : [],
    team_presets: opts.fullExtras
      ? {
          groups: [{ id: 'grp-1', name: '日常魂土', teamIds: ['team-101'] }],
          teams: [
            {
              id: 'team-101',
              name: '天照速刷',
              heroUids: ['h-amaterasu-1', 'h-asura-1', 'h-susanoo-1', null, null],
              onmyojiUid: null,
              hunlingUid: 'hl-1',
              loadouts: { 'h-amaterasu-1': { source: 'preset', uids: samplePlanUids } },
            },
          ],
          equipmentError: null,
        }
      : { groups: [], teams: [], equipmentError: null },
    soul_plans: opts.fullExtras
      ? [
          { index: 1, name: '天照破荒', uids: samplePlanUids, bindings: [] },
          { index: 2, name: '招财一速', uids: [null, 'audit-head-1'], bindings: [] },
        ]
      : [],
    soul_plan_groups: opts.fullExtras
      ? [{ id: 'daily', name: '门禁示例分组', planIndices: [1, 2] }]
      : [],
    unclaimed_foster_reward: opts.fullExtras ? { jade: 1288, energy: 624 } : { jade: 0, energy: 0 },
    foster_records: createSampleFosterRecords(opts.fullExtras),
    activity_calendar: opts.fullExtras
      ? [
          {
            id: 'audit-act-1',
            title: '契灵之境 · 门禁示例活动',
            category: '版本活动',
            start: '2026-12-01',
            end: '2026-12-15',
            startTime: '08:00',
            endTime: '23:59',
          },
        ]
      : [],
  };
}

/** 构造供会话 IndexedDB 与模拟 Tauri 桥使用的全套丰满脱敏样例载荷。 */
export function buildMockSessionPayload(): MockBridgeInitPayload {
  const heroes = createSampleHeroes();
  const souls = createSampleSouls();
  const multi = createMockMultiLaunchData();

  const specs: ReadonlyArray<{ readonly id: string; readonly seed: SnapshotSeed }> = [
    {
      id: 'arch-audit-1',
      seed: {
        name: '朝月 · 门禁样例主号',
        shortId: 200123456,
        signTotal: 2145,
        gracefulScore: 14890,
        pvpScore: 3250,
        capturedAt: '2026-12-07T08:00:00.000Z',
        medal: 42860,
        energy: 18420,
        jade: 12880,
        gold: 26800000,
        heroes,
        souls,
        fullExtras: true,
      },
    },
    {
      id: 'arch-audit-2',
      seed: {
        name: '晴川 · 门禁样例副号',
        shortId: 200123457,
        signTotal: 1128,
        gracefulScore: 9620,
        pvpScore: 2480,
        capturedAt: '2026-12-07T07:15:00.000Z',
        medal: 19240,
        energy: 9850,
        jade: 6420,
        gold: 11200000,
        heroes: heroes.slice(0, 4),
        souls: souls.slice(0, 24),
        fullExtras: false,
      },
    },
    {
      id: 'arch-audit-3',
      seed: {
        name: '星澜 · 门禁样例三号',
        shortId: 200123458,
        signTotal: 520,
        gracefulScore: 5410,
        pvpScore: 1820,
        capturedAt: '2026-12-07T06:30:00.000Z',
        medal: 8760,
        energy: 4320,
        jade: 3150,
        gold: 5400000,
        heroes: heroes.slice(0, 3),
        souls: souls.slice(0, 12),
        fullExtras: false,
      },
    },
  ];

  return {
    archives: specs.map(({ id, seed }) => ({
      id,
      accountKey: `10017:${seed.shortId}`,
      savedAt: seed.capturedAt,
      snapshot: createAccountSnapshot(seed),
    })),
    multiAccounts: multi.multiAccounts,
    multiConfigJson: multi.multiConfigJson,
    staticResponses: createStaticIpcResponses(),
  };
}
