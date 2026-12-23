/** @file 正式页面联调用匿名快照，资源为人工构造，活动沿用已核实的公开时间样本。 */
import type { AccountSnapshot, SoulRecord } from '../../src/shared/types/account-types';
import type { RealmCard } from '../../src/shared/types/asset-types';
import { versionActivities } from './workbench/version-activities';

/** 虚构的四套分享方案，第二条特意保留太鼓和斗鱼勾选，用于预览保护提示。 */
export const previewGameSynthesisCode =
  'MRYc/h8c/h8E/h8xJhz+Hxz+Hxz+HxURAgICFEQCAgI=|5YWt5pif5aSq6byT5paX6bG8IMK3IOekuuS+iyblha3mmJ/lpIfnlKggwrcg5qOA5p+l55WZ55SoJuS6lOaYn+WkqumYtCDCtyDlj5jlvIIm5Zub5pif5aSq6Zi0IMK3IOWNh+aYnw==';

/** 虚构结界卡库存覆盖低星配对、四星补料、升星与达标留用。 */
const previewCards = createPreviewCards([
  [200001, 31],
  [200002, 26],
  [200003, 4],
  [200004, 48],
  [200005, 5],
  [200006, 1],
  [200011, 5],
  [200012, 6],
  [200013, 4],
  [200014, 6],
  [200015, 9],
  [200016, 2],
  [200024, 2],
  [200025, 5],
  [200026, 1],
  [200034, 2],
  [200035, 2],
  [200036, 1],
]);

/** 匿名御魂模拟六件套装、单件备用及实读和缺失两类强化次数。 */
const previewSouls: SoulRecord[] = [
  {
    uid: 's1',
    equipId: 110006,
    suitId: 300030,
    baseAttrs: { attackAdditionVal: 486 },
    randomAttrs: {
      speedAdditionVal: 10,
      critRateAdditionVal: 0.1,
      attackAdditionRate: 0.03,
      debuffResist: 0.04,
    },
    randomAttrRolls: [
      ['speedAdditionVal', 2.5],
      ['critRateAdditionVal', 0.03],
      ['attackAdditionRate', 0.03],
      ['debuffResist', 0.04],
      ['speedAdditionVal', 2.5],
      ['speedAdditionVal', 2.5],
      ['speedAdditionVal', 2.5],
      ['critRateAdditionVal', 0.035],
      ['critRateAdditionVal', 0.035],
    ],
  },
  { uid: 's2', equipId: 120006, suitId: 300030, baseAttrs: { attackAdditionRate: 0.55 } },
  { uid: 's3', equipId: 130006, suitId: 300030, baseAttrs: { defenseAdditionVal: 104 } },
  { uid: 's4', equipId: 140006, suitId: 300030, baseAttrs: { attackAdditionRate: 0.55 } },
  { uid: 's5', equipId: 150006, suitId: 300052, baseAttrs: { maxHpAdditionVal: 2052 } },
  { uid: 's6', equipId: 160006, suitId: 300052, baseAttrs: { critPowerAdditionVal: 0.89 } },
  { uid: 's7', equipId: 120006, suitId: 300010, baseAttrs: { speedAdditionVal: 57 } },
].map((soul) => ({
  strongLevel: 15,
  randomAttrs: { speedAdditionVal: 10, critRateAdditionVal: 0.1 },
  ...soul,
  inPlan: true,
}));

/** 默认主号与副号用于验证跨页面切换和零值；不导入真实游戏账号文件。 */
export const applicationSamples: readonly AccountSnapshot[] = [
  {
    name: '朝月 · 联调示例主号',
    avatar_url: '/assets/roles/10.png',
    server_id: 10017,
    short_id: 200123456,
    signTotal: 1994,
    gracefulScore: 11490,
    pvpScore: 1000,
    captured_at: '2026-11-10T13:00:00Z',
    heroes: [],
    souls: previewSouls,
    hunlings: [],
    items: [
      { id: 900002, amount: 4306 },
      { id: 900003, amount: 261584 },
    ],
    realm_cards: previewCards,
    team_presets: { groups: [], teams: [], equipmentError: null },
    soul_plans: [
      { index: 1, name: '日常输出', uids: ['s1', 's2', 's3', 's4', 's5', 's6'], bindings: [] },
      { index: 3, name: '高速备用', uids: [null, 's7'], bindings: [] },
      { index: 4, name: '空', uids: [], bindings: [] },
    ],
    soul_plan_groups: [
      { id: 'daily', name: '示例日常', planIndices: [4, 1] },
      { id: 'spare', name: '示例备用', planIndices: [3] },
    ],
    unclaimed_foster_reward: { jade: 1288, energy: 624 },
    foster_records: {
      my_records: [
        {
          uid: 'preview-f1',
          name: '示例亲友甲',
          level: 60,
          timestamp: 1796650000,
          card_item_id: 200036,
          card_name: '太鼓',
          card_star: 6,
          jade: 67,
        },
      ],
      friend_records: [
        {
          uid: 'preview-f2',
          name: '示例亲友乙',
          level: 60,
          timestamp: 1796640000,
          card_item_id: 200026,
          card_name: '斗鱼',
          card_star: 6,
        },
      ],
    },
    activity_calendar: versionActivities.map((activity) => ({ ...activity, category: '活动总览' })),
  },
  {
    name: '晴川 · 联调示例副号',
    server_id: 10017,
    short_id: 200123457,
    signTotal: 328,
    captured_at: '2026-11-10T12:00:00Z',
    heroes: [],
    souls: [],
    hunlings: [],
    items: [],
    realm_cards: [],
    team_presets: { groups: [], teams: [], equipmentError: null },
    soul_plans: [],
    unclaimed_foster_reward: { jade: 0, energy: 0 },
    foster_records: { my_records: [], friend_records: [] },
    activity_calendar: [],
  },
];

/** 创建独立的预览实例。@param groups 游戏卡号及虚构张数。@returns 带唯一实例编号的卡片。 */
function createPreviewCards(groups: readonly (readonly [number, number])[]): RealmCard[] {
  /** itemId 是已核实的卡号，count 和 index 仅用于生成样本张数与唯一编号。 */
  return groups.flatMap(([itemId, count]) =>
    Array.from({ length: count }, (_, index) => ({ itemId, uid: `preview-${itemId}-${index}` })),
  );
}
