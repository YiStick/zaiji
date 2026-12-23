/** @file 工作台与跨页面角色切换共用的匿名快照，所有数值均为测试构造。 */
import type { AccountSnapshot } from '../src/shared/types/account-types';

/** 两个稳定身份及不同资产，覆盖非零累计和完整零值。 */
export const workbenchSnapshots: readonly AccountSnapshot[] = [
  {
    name: '回归角色甲',
    server_id: 1,
    short_id: 101,
    signTotal: 10,
    captured_at: '2026-11-10T01:00:00Z',
    heroes: [],
    souls: [],
    items: [],
    realm_cards: [],
    team_presets: { groups: [], teams: [], equipmentError: null },
    unclaimed_foster_reward: { jade: 128, energy: 64 },
    activity_calendar: [],
  },
  {
    name: '回归角色乙',
    server_id: 1,
    short_id: 202,
    signTotal: 20,
    captured_at: '2026-11-10T02:00:00Z',
    heroes: [],
    souls: [],
    items: [],
    realm_cards: [],
    team_presets: { groups: [], teams: [], equipmentError: null },
    unclaimed_foster_reward: { jade: 0, energy: 0 },
    activity_calendar: [],
  },
];
