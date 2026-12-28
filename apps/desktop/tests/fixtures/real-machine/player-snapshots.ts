/** @file 实机金样本库（角色快照与诚实四态）：严格对齐 `domain_readers.py`、`workbench_data.rs` 与前端 `AccountSnapshot` 真实协议。 */

const BASE_PROFILE = {
  pid: 24680,
  name: '晴明实机号',
  level: 60,
  server_id: 10001,
  old_server_id: 10002,
  short_id: 8899001,
  collected_hero_ids: [200, 254, 349, 375],
} as const;

/**
 * 实机完整角色快照金样本：
 * - `heroes[].rarity` 为原生整数 `1..6`（SSR=5, SP=6, N=1），`skills` 为 `{ skill_id, level }` 对象数组（含 `> 8` 技能多姿态式神）；
 * - `team_presets` 包含真实扩展 AI 技能目标字典与负整数标识；
 * - `unclaimed_foster_reward`、`foster_records`、`activity_calendar`、`soul_plan_groups` 100% 对齐线上协议。
 */
export const REAL_MACHINE_FULL_SNAPSHOT_FIXTURE = {
  ...BASE_PROFILE,
  avatar_url: 'http://avatar.localhost/cache/10001.png',
  avatar_frame_id: 7021,
  avatar_frame_item_id: 902101,
  signTotal: 2500,
  gracefulScore: 18650,
  pvpScore: 3000,
  captured_at: '2026-12-27T12:00:00.000Z',
  heroes: [
    {
      uid: 'hero-sp-inaba',
      heroUid: 'hero-sp-inaba',
      heroId: 375,
      name: '因幡辉夜姬',
      rarity: 6,
      level: 40,
      star: 6,
      awake: 0,
      lock: true,
      skills: [3751, 3752, 3753].map((skill_id) => ({ skill_id, level: 5 })),
    },
    {
      uid: 'hero-ssr-kinnara',
      heroUid: 'hero-ssr-kinnara',
      heroId: 349,
      name: '紧那罗',
      nickName: '奏律',
      rarity: 5,
      level: 40,
      star: 6,
      awake: 1,
      lock: true,
      selectedSkillIds: [3491, 3492, 3493],
      skills: [5, 5, 5, 1, 1, 1, 1, 1, 1].map((level, idx) => ({ skill_id: 3491 + idx, level })),
    },
    {
      uid: 'hero-n-lantern',
      heroUid: 'hero-n-lantern',
      heroId: 401,
      name: '提灯小僧',
      rarity: 1,
      level: 20,
      star: 2,
      awake: 0,
      lock: false,
      skills: [4011, 4012].map((skill_id) => ({ skill_id, level: 1 })),
    },
  ],
  souls: [
    {
      uid: 'soul-1',
      equipId: 63000101,
      itemId: 300010,
      suitId: 300010,
      name: '破势',
      strongLevel: 15,
      lock: true,
      inHero: true,
      love: false,
      garbage: false,
      inPlan: true,
      singleAttr: null,
      baseAttrs: { attackAdditionVal: 486 },
      randomAttrs: { speedAdditionVal: 16.4, critPowerAdditionVal: 11.2 },
      randomAttrRolls: [
        ['speedAdditionVal', 16.4],
        ['critPowerAdditionVal', 11.2],
      ],
    },
  ],
  hunlings: [
    {
      uid: 'hl-1',
      id: 101,
      name: '镇墓兽',
      lv: 15,
      star: 5,
      shiny: false,
      lock: true,
      mark_gid: null,
      marks: [],
    },
  ],
  team_presets: {
    groups: [{ id: 'g-1', name: '日常速刷', teamIds: ['preset-ai-dict'] }],
    teams: [
      {
        id: 'preset-ai-dict',
        name: '魂土因岳',
        onmyojiUid: 'yys-seimei',
        hunlingUid: 'hl-1',
        heroUids: ['hero-sp-inaba', 'hero-ssr-kinnara'],
        loadouts: {
          'hero-sp-inaba': { source: 'preset', uids: ['soul-1'] },
          'hero-ssr-kinnara': { source: 'none', uids: [] },
        },
        onmyojiAiSkill: { 技能目标: '锁定主怪', 技能编号: 101 },
        heroAiSkills: [{ 技能目标: '锁定二号位' }, -1],
      },
    ],
    equipmentError: null,
  },
  soul_plans: [{ index: 1, name: '散件一速', uids: ['soul-1'], bindings: [] }],
  soul_plan_groups: [{ id: 'group-0', name: '默认分组', planIndices: [1] }],
  items: [{ id: 900001, name: '勾玉', amount: 12800 }],
  realm_cards: [{ uid: 'rc-1', itemId: 920001, duration: 21600 }],
  unclaimed_foster_reward: { jade: 0, energy: 0 },
  foster_records: {
    my_records: [
      {
        uid: 'foster-my-1',
        name: '寮友甲',
        level: 60,
        timestamp: 1735280000,
        card_item_id: 920001,
        card_name: '太阴符咒',
        card_star: 6,
        jade: 67,
      },
    ],
    friend_records: [
      {
        uid: 'foster-fr-1',
        name: '寮友乙',
        level: 60,
        timestamp: 1735283600,
        card_item_id: 920002,
        card_name: '斗鱼',
        card_star: 6,
        energy: 59,
      },
    ],
  },
  activity_calendar: [
    {
      id: 'act-fengmo',
      title: '逢魔之时',
      category: '精彩活动',
      start: '2026-12-01',
      end: '2026-12-31',
      startTime: '17:00',
      endTime: '22:00',
    },
  ],
  achievements: [{ id: 5001, name: '初入平安京', finished: true, claimed: true, rewards: [] }],
  badges: [{ id: 8001, name: '名士之证', category: '斗技' }],
  errors: {},
} as const;

/** 历史非标导出快照兼容边界样本：`activity_calendar[].id` 为数值标量（供 PR-03 读时自愈校验对拍）。 */
export const REAL_MACHINE_LEGACY_NUMERIC_CALENDAR_ID_SAMPLE = [
  { id: 101, title: '历史数字编号活动', start: '2026-12-01', end: '2026-12-07' },
] as const;

/** 实机卸下头像框后仅勾选 `profile` 域局部重读的增量快照（`skip_serializing_if` 省略 3 个头像/框键）。 */
export const REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA = {
  ...BASE_PROFILE,
  signTotal: 2501,
  gracefulScore: 18650,
  pvpScore: 3020,
  captured_at: '2026-12-27T13:00:00.000Z',
  errors: {},
} as const;

/** 诚实四态对照样本：严格区分真实 `0`（空数组/零收益）、`未读取`（null）与 `读取失败`（errors 非空）。 */
export const REAL_MACHINE_HONEST_FOUR_STATE_SNAPSHOTS = {
  genuineZero: {
    ...REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA,
    souls: [],
    items: [],
    unclaimed_foster_reward: { jade: 0, energy: 0 },
  },
  unreadNull: {
    ...REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA,
    souls: null,
    items: null,
    unclaimed_foster_reward: null,
  },
  readFailed: {
    ...REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA,
    souls: null,
    items: null,
    errors: { souls: "RuntimeError('equip bag unavailable')", items: "KeyError('inventory')" },
  },
} as const;
